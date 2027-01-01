import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, AlertTriangle, FileText, Landmark, Ban, Wand2, Undo2, ChevronsUpDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  parseDelimitedStatement,
  parseOfx,
  parseTextStatement,
  detectOpeningBalance,
  buildRows,
  detectDuplicate,
  matchLedger,
  isOpeningBalanceLine,
  type LedgerBankMove,
  suggestAccount,
  accountAfterMemberRemoval,
  suggestMember,
  bankReceiptDescription,
  isLightsOnlyReceipt,
  bankContraPosting,
  summarise,
  ruleKey,
  type ParsedBankRow,
  type ColumnMapping,
  type ParsedStatement,
  type DuplicateFlag,
} from "@/lib/finance/bank-statement";
import { useClubBankRules, matchRule, ruleAccountValue } from "@/hooks/use-club-bank-rules";
import { extractPdfText, isPdfFile } from "@/lib/finance/pdf-statement";
import { useClubGLAccounts } from "@/hooks/use-club-gl-accounts";
import { bankAllocationOptions, resolveBankAllocation } from "@/lib/finance/bank-allocation-accounts";
import { buildGatewayBundles, gatewayOfBankLine, proposePayout, type GatewayBundle, type GatewayJournal, type GatewayProvider, type PayoutProposal } from "@/lib/finance/gateway-payouts";


interface AccountMeta {
  label: string;
  type: "BS" | "IS";
  category: "Asset" | "Liability" | "Income" | "Expense";
  normal: "Dr" | "Cr";
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  clubId: string;
  accounts: Record<string, AccountMeta>;
}

type Draft = ParsedBankRow & {
  include: boolean;
  duplicate: DuplicateFlag;
  /** why this line looks already recorded (Stitch / ledger match) */
  dupReason: string | null;
  /** a gateway deposit not saved before: kept as a payout to confirm, never posted again */
  gateway?: GatewayProvider | null;
  account: string;
  memberId: string | null;
  /** member named in the description only — nothing goes on the member's account */
  nameOnly?: boolean;
  key: string;
  discarded: boolean;
  fromRule: boolean;
  touched: boolean;
  /** account already allocated this session (by hand or by an earlier choice) — later choices must not overwrite it */
  accountLocked?: boolean;
};

const BANK_ACCOUNT = "bank_current";

type AccountOption = { code: string; label: string; category: string };

/** Searchable account picker — plain selects can't be typed into. */
function AccountCombobox({ value, options, onChange }: { value: string; options: AccountOption[]; onChange: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.code === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="h-7 w-full justify-between gap-1 px-2 text-xs font-normal">
          <span className="truncate">{selected?.label ?? value}</span>
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search accounts…" />
          <CommandList>
            <CommandEmpty>No account found.</CommandEmpty>
            <CommandGroup>
              {options.map((a) => (
                <CommandItem
                  key={a.code}
                  value={a.label}
                  onSelect={() => { onChange(a.code); setOpen(false); }}
                >
                  <Check className={cn("mr-1 h-3 w-3 shrink-0", a.code === value ? "opacity-100" : "opacity-0")} />
                  {a.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}




export function BankStatementImportDialog({ open, onOpenChange, clubId, accounts }: Props) {
  const qc = useQueryClient();
  const { data: customAccounts = [] } = useClubGLAccounts(clubId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [format_, setFormat] = useState<"csv" | "ofx" | "pdf">("csv");
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [openingBalance, setOpeningBalance] = useState("");
  const [postToLedger, setPostToLedger] = useState(true);
  const [busy, setBusy] = useState(false);

  /* existing imported transactions — duplicate detection */
  const { data: existing = [] } = useQuery({
    queryKey: ["club-bank-txns-existing", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_bank_transactions")
        .select("fingerprint, txn_date, amount, description")
        .eq("club_id", clubId)
        .order("txn_date", { ascending: false })
        .limit(3000);
      if (error) throw error;
      return (data || []) as Array<{ fingerprint: string; txn_date: string; amount: number; description: string }>;
    },
    enabled: open && !!clubId,
  });

  /* bank movements the app already recorded (Stitch, Yoco, bar card, EFTs) */
  const { data: ledgerInfo = { moves: [] as LedgerBankMove[], stitchSince: null as string | null } } = useQuery({
    queryKey: ["club-bank-ledger-moves", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_journal_entries")
        .select("journal_ref, account, debit, credit, description, created_at")
        .eq("club_id", clubId)
        .in("account", ["bank_current", "gateway_fees"])
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      const byRef = new Map<string, LedgerBankMove & { has: boolean }>();
      let stitchSince: string | null = null;
      for (const e of (data || []) as any[]) {
        const date = String(e.created_at).slice(0, 10);
        const cur = byRef.get(e.journal_ref) ?? { date, amount: 0, gross: 0, description: "", has: false };
        if (e.account === "bank_current") {
          cur.amount += Number(e.debit) - Number(e.credit);
          if (Number(e.debit) > 0) { cur.gross = (cur.gross ?? 0) + Number(e.debit); cur.description = e.description; }
          if (!cur.description) cur.description = e.description;
          cur.has = true;
          if (/\[stitch\]|stitch/i.test(e.description) && (!stitchSince || date < stitchSince)) stitchSince = date;
        }
        byRef.set(e.journal_ref, cur);
      }
      const moves = [...byRef.values()].filter((m) => m.has && Math.abs(m.amount) > 0.004)
        .map(({ has, ...m }) => ({ ...m, amount: Number(m.amount.toFixed(2)) }));
      return { moves, stitchSince };
    },
    enabled: open && !!clubId,
  });

  const { data: statements = [] } = useQuery({
    queryKey: ["club-bank-statements", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_bank_statements")
        .select("id, file_name, period_start, period_end, row_count, created_at")
        .eq("club_id", clubId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: open && !!clubId,
  });

  const { data: members = [] } = useQuery({
    queryKey: ["club-members-lite", clubId],
    queryFn: async () => {
      const members: any[] = [];
      for (;;) {
        const { data, error } = await fromExt("club_members")
          .select("id, name, club_member_number")
          .eq("club_id", clubId)
          .order("id")
          .range(members.length, members.length + 499);
        if (error) throw error;
        if (!data?.length) break;
        members.push(...data);
      }
      return members.map((m: any) => ({ id: m.id, name: m.name || "", member_number: m.club_member_number }));
    },
    enabled: open && !!clubId,
  });

  const isFirstStatement = statements.length === 0;

  const { rules, saveRule } = useClubBankRules(clubId, open);

  const rebuild = (p: ParsedStatement, map: ColumnMapping) => {
    const rows = buildRows(p, map);
    setDrafts(hydrate(rows));
  };

  const hydrate = (all: ParsedBankRow[]): Draft[] => {
    // "Beginsaldo"/opening-balance rows seed the opening balance, never a transaction.
    const opener = all.find((r) => isOpeningBalanceLine(r.description));
    if (opener && isFirstStatement && opener.balance != null) {
      setOpeningBalance((cur) => (cur.trim() ? cur : String(opener.balance)));
    }
    const rows = all.filter((r) => !isOpeningBalanceLine(r.description));
    return rows.map((r) => {
      const fp = detectDuplicate(r, existing);
      const lm = fp === "exact" ? null : matchLedger(r, ledgerInfo.moves, ledgerInfo.stitchSince);
      const dup: DuplicateFlag = fp !== "none" ? fp : lm ? (lm.kind === "stitch" ? "exact" : "likely") : "none";
      const dupReason = fp === "exact" ? "Already imported from an earlier statement" : lm?.reason ?? (fp === "likely" ? "Similar line imported within 7 days" : null);
      const key = ruleKey(r.description, r.reference);
      const rule = matchRule(rules, key, r.amount > 0 ? "in" : "out");
      const memberId = rule?.member_id ?? suggestMember(r, members);
      const ruleAccount = rule ? ruleAccountValue(rule) : null;
      const discarded = !!rule?.discard;
      return {
        ...r,
        key,
        gateway: fp !== "exact" && lm?.kind === "stitch" ? gatewayOfBankLine(r) : null,
        duplicate: dup,
        dupReason,
        discarded,
        fromRule: !!rule,
        touched: false,
        include: dup === "none" && !discarded,
        account: ruleAccount || suggestAccount(r, { memberMatched: !!memberId }).account,
        memberId,
      };
    });
  };

  /** Flag lines already in the books when the ledger loads after a file was already parsed. */
  useEffect(() => {
    if (!ledgerInfo.moves.length && !ledgerInfo.stitchSince) return;
    setDrafts((prev) => {
      let changed = false;
      const next = prev.map((d) => {
        if (d.touched || d.duplicate !== "none") return d;
        const lm = matchLedger(d, ledgerInfo.moves, ledgerInfo.stitchSince);
        if (!lm) return d;
        changed = true;
        return {
          ...d,
          duplicate: (lm.kind === "stitch" ? "exact" : "likely") as DuplicateFlag,
          dupReason: lm.reason,
          gateway: lm.kind === "stitch" ? gatewayOfBankLine(d) : null,
          include: false,
        };
      });
      return changed ? next : prev;
    });
  }, [ledgerInfo]);

  /** Re-apply learned rules when they load after a file was already parsed. */
  const rulesSig = rules.map((r) => `${r.match_key}|${r.direction}|${r.account}|${r.custom_account_id}|${r.member_id}|${r.discard}`).join(";");
  const appliedSig = useRef("");
  useEffect(() => {
    if (!drafts.length || rulesSig === appliedSig.current) return;
    appliedSig.current = rulesSig;
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.touched || d.accountLocked) return d;
        const rule = matchRule(rules, d.key, d.amount > 0 ? "in" : "out");
        if (!rule) return d;
        const acc = ruleAccountValue(rule);
        return {
          ...d,
          fromRule: true,
          account: acc || d.account,
          memberId: rule.member_id ?? d.memberId,
          discarded: rule.discard,
          include: d.duplicate === "none" && !rule.discard,
        };
      }),
    );
  }, [rulesSig, drafts.length]);

  /** Change a row's account and apply the same decision to every untouched matching row. */
  const changeAccount = (index: number, value: string) => {
    const target = drafts[index];
    if (!target) return;
    const dir: "in" | "out" = target.amount > 0 ? "in" : "out";
    let applied = 0;
    setDrafts((prev) =>
      prev.map((p, idx) => {
        if (idx === index) return { ...p, account: value, touched: true, accountLocked: true };
        if (p.touched || p.accountLocked || p.key !== target.key || (p.amount > 0 ? "in" : "out") !== dir) return p;
        applied += 1;
        return { ...p, account: value, fromRule: true, accountLocked: true };
      }),
    );
    if (target.key) {
      saveRule({ match_key: target.key, direction: dir, accountValue: value, discard: false })
        .then(() => {
          appliedSig.current = "";
          toast.success(
            applied > 0
              ? `Applied to ${applied} other matching line${applied === 1 ? "" : "s"} — remembered for future imports`
              : "Remembered for future imports",
          );
        })
        .catch(() => {/* rule persistence is best-effort */});
    }
  };

  const changeMember = (index: number, memberId: string | null) => {
    const target = drafts[index];
    if (!target) return;
    const dir: "in" | "out" = target.amount > 0 ? "in" : "out";
    // Linking a member to money coming IN defaults the line to membership fees —
    // member EFTs are almost always subs. Only applied while the line still sits
    // on the generic fallback (fee_income) so explicit choices/rules are kept.
    const toMembership = (p: Draft) =>
      !memberId
        ? { ...p, account: accountAfterMemberRemoval(p, p.account, !!p.accountLocked || !!p.fromRule) }
        :
      memberId && p.amount > 0 && p.account === "fee_income"
        ? { ...p, account: "membership_income" }
        : p;
    setDrafts((prev) =>
      prev.map((p, idx) => {
        if (idx === index) return { ...toMembership(p), memberId, nameOnly: memberId ? p.nameOnly : false, touched: true };
        if (p.touched || p.key !== target.key) return p;
        return { ...toMembership(p), memberId };
      }),
    );
    if (target.key) {
      saveRule({ match_key: target.key, direction: dir, member_id: memberId, discard: false })
        .then(() => { appliedSig.current = ""; })
        .catch(() => {});
    }
  };

  /** Name the member in the description only: Accounts Receivable, nothing on the member's account. */
  const setNameOnly = (indexes: number[], on: boolean) => {
    const set = new Set(indexes);
    setDrafts((prev) =>
      prev.map((p, idx) =>
        set.has(idx) && p.memberId && p.amount > 0
          ? { ...p, nameOnly: on, account: on ? "debtors" : p.account, touched: true, accountLocked: true }
          : p,
      ),
    );
  };
  const lightsLines = drafts
    .map((d, i) => (d.memberId && !d.nameOnly && !d.discarded && isLightsOnlyReceipt(d) ? i : -1))
    .filter((i) => i >= 0);

  /** Discard a line and remember that this narrative should be discarded in future. */
  const toggleDiscard = (index: number) => {
    const target = drafts[index];
    if (!target) return;
    const dir: "in" | "out" = target.amount > 0 ? "in" : "out";
    const next = !target.discarded;
    setDrafts((prev) =>
      prev.map((p, idx) => {
        if (idx === index) return { ...p, discarded: next, include: next ? false : p.duplicate === "none", touched: true };
        if (p.touched || p.key !== target.key || (p.amount > 0 ? "in" : "out") !== dir) return p;
        return { ...p, discarded: next, include: next ? false : p.duplicate === "none" };
      }),
    );
    if (target.key) {
      saveRule({ match_key: target.key, direction: dir, discard: next })
        .then(() => {
          appliedSig.current = "";
          toast.success(next ? "Discarded — future imports will skip this kind of line" : "No longer discarded");
        })
        .catch(() => {});
    }
  };


  const handleFile = async (file: File) => {
    setFileName(file.name);

    // ---- PDF: text layer first, OCR fallback for scanned statements ----
    if (isPdfFile(file)) {
      setParsed(null);
      setMapping(null);
      setFormat("pdf");
      setPdfBusy("Reading PDF…");
      try {
        const res = await extractPdfText(file, (pct, stage) =>
          setPdfBusy(stage === "ocr"
            ? `Scanned PDF — running OCR… ${Math.round(pct * 100)}%`
            : `Reading PDF… ${Math.round(pct * 100)}%`),
        );
        const rows = parseTextStatement(res.text);
        const detectedOpening = detectOpeningBalance(res.text);
        if (detectedOpening !== null && isFirstStatement) setOpeningBalance(String(detectedOpening));
        if (!rows.length) {
          return toast.error(
            res.source === "ocr"
              ? "Could not read any transactions from that scanned PDF. Try a clearer scan or a CSV export."
              : "No transactions found in that PDF.",
          );
        }
        setDrafts(hydrate(rows));
        toast.success(
          `${rows.length} transactions read from PDF${res.source === "ocr" ? " (OCR)" : ""} — please review before posting`,
        );
      } catch (e: any) {
        toast.error(e?.message || "Failed to read that PDF");
      } finally {
        setPdfBusy(null);
      }
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch (e: any) {
      return toast.error(e?.message || "Could not read that file. Please choose it again.");
    }
    if (!text.trim()) return toast.error("That file is empty.");
    if (text.startsWith("PK")) {
      return toast.error("That looks like an Excel file. Please export the statement as CSV and upload it again.");
    }
    if (text.startsWith("%PDF")) {
      return toast.error("That file is a PDF — please re-upload it so it can be read as a PDF.");
    }
    const isOfx = /\.(ofx|qfx|qif)$/i.test(file.name) || /<STMTTRN>/i.test(text);
    if (isOfx) {
      setFormat("ofx");
      setParsed(null);
      setMapping(null);
      const rows = parseOfx(text);
      if (!rows.length) return toast.error("No transactions found in that file");
      setDrafts(hydrate(rows));
    } else {
      setFormat("csv");
      try {
        const p = parseDelimitedStatement(text);
        if (!p.rows.length) return toast.error("No data rows found in that file");
        setParsed(p);
        setMapping(p.mapping);
        const rows = buildRows(p, p.mapping);
        setDrafts(hydrate(rows));
        if (!rows.length) {
          toast.error("No transactions could be read. Check which columns hold the Date and Amount below.");
        } else {
          toast.success(`${rows.length} transactions read — please review before posting`);
        }
      } catch (e: any) {
        toast.error(e?.message || "Could not read that statement file");
      }
    }
  };


  const stats = useMemo(() => summarise(drafts.filter((d) => d.include)), [drafts]);

  /* Gateway deposits: which recorded payments each one contains (confirmed after import). */
  const hasGateway = drafts.some((d) => d.gateway);
  const { data: gatewayInfo = { bundles: [] as GatewayBundle[], fee: 0 } } = useQuery({
    queryKey: ["club-journal-entries", clubId, "gateway-import-preview"],
    queryFn: async () => {
      const journals: GatewayJournal[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await rpcExt("gateway_payout_candidates", { _club_id: clubId, _since: null }).range(from, from + 999);
        if (error) throw error;
        journals.push(...((data || []) as GatewayJournal[]).map((j) => ({ ...j, net_bank: Number(j.net_bank) })));
        if (!data || data.length < 1000) break;
      }
      const { data: fees } = await fromExt("club_gateway_payout_settings").select("provider,fee_per_payout").eq("club_id", clubId);
      const fee = Number((fees || []).find((f: any) => f.provider === "stitch")?.fee_per_payout ?? 0);
      return { bundles: buildGatewayBundles(journals), fee };
    },
    enabled: open && !!clubId && hasGateway,
  });
  const gatewayProposals = useMemo(() => {
    const out = new Map<string, PayoutProposal & { lines: GatewayBundle[] }>();
    let free = gatewayInfo.bundles;
    for (const d of drafts.filter((x) => x.gateway).sort((a, b) => a.txn_date.localeCompare(b.txn_date))) {
      const p = proposePayout({ depositDate: d.txn_date, depositAmount: d.amount, provider: d.gateway!, bundles: free, feePerPayout: gatewayInfo.fee });
      const used = new Set(p.keys);
      out.set(d.fingerprint, { ...p, lines: free.filter((b) => used.has(b.key)) });
      if (p.exact) free = free.filter((b) => !used.has(b.key));
    }
    return out;
  }, [drafts, gatewayInfo]);
  const [gatewayOpen, setGatewayOpen] = useState<string | null>(null);
  const gatewayToSave = drafts.filter((d) => d.gateway && !d.include && !d.discarded);
  const dupCount = drafts.filter((d) => d.duplicate !== "none").length;

  const setMap = (key: keyof ColumnMapping, value: string) => {
    if (!parsed || !mapping) return;
    const next = { ...mapping, [key]: value === "none" ? null : Number(value) } as ColumnMapping;
    setMapping(next);
    rebuild(parsed, next);
  };

  const reset = () => {
    setParsed(null);
    setMapping(null);
    setDrafts([]);
    setFileName("");
    setOpeningBalance("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const money = (n: number) => `R ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleImport = async () => {
    const selected = drafts.filter((d) => d.include);
    if (!selected.length && !gatewayToSave.length) return toast.error("Nothing selected to import");
    setBusy(true);
    try {
      // Resolve before creating a statement so a stale/archived choice writes nothing.
      const allocations = selected.map((d) => resolveBankAllocation(d.account, customAccounts));
      const { data: auth } = await supabase.auth.getUser();
      const summary = summarise(selected.length ? selected : gatewayToSave);
      const opening = openingBalance.trim() !== "" ? Number(openingBalance) : summary.opening_balance;

      const { data: stmt, error: stmtErr } = await fromExt("club_bank_statements")
        .insert({
          club_id: clubId,
          file_name: fileName || "statement",
          source_format: format_,
          account: BANK_ACCOUNT,
          period_start: summary.period_start,
          period_end: summary.period_end,
          opening_balance: opening ?? null,
          closing_balance: summary.closing_balance,
          is_first_statement: isFirstStatement,
          row_count: selected.length + gatewayToSave.length,
          imported_by: auth?.user?.id ?? null,
        })
        .select("id")
        .single();
      if (stmtErr) throw stmtErr;

      const journalRows: any[] = [];
      const txnRows = selected.map((d, index) => {
        const allocation = allocations[index];
        const journal_ref = postToLedger ? crypto.randomUUID() : null;
        const desc = bankReceiptDescription(d, members, d.memberId, d.nameOnly);
        if (journal_ref) {
          const created_at = new Date(`${d.txn_date}T12:00:00`).toISOString();
          const amt = Math.abs(d.amount);
          const contra = bankContraPosting({ amount: d.amount, memberId: d.memberId, nameOnly: d.nameOnly, allocation });
          const bankLine = {
            club_id: clubId,
            journal_ref,
            created_at,
            account: BANK_ACCOUNT,
            debit: d.amount > 0 ? amt : 0,
            credit: d.amount < 0 ? amt : 0,
            description: desc,
            club_member_id: contra.club_member_id,
          };
          // Money received from a chosen member settles THEIR account (the fee
          // was already recognised as income when it was raised), so it must
          // credit debtors to appear on the member's statement.
          const contraLine = {
            club_id: clubId,
            journal_ref,
            created_at,
            account: contra.account,
            custom_account_id: contra.custom_account_id,
            debit: d.amount < 0 ? amt : 0,
            credit: d.amount > 0 ? amt : 0,
            description: desc,
            club_member_id: contra.club_member_id,
          };
          journalRows.push(bankLine, contraLine);
        }
        return {
          club_id: clubId,
          statement_id: stmt.id,
          txn_date: d.txn_date,
          description: desc,
          reference: d.reference,
          amount: d.amount,
          balance: d.balance,
          fingerprint: d.fingerprint,
          status: postToLedger ? "posted" : "unmatched",
          matched_account: allocation.account,
          matched_custom_account_id: allocation.custom_account_id,
          matched_member_id: d.nameOnly ? null : d.memberId,
          journal_ref,
        };
      });

      // Gateway deposits are already in the books payment by payment: keep the bank line,
      // post nothing, and let the Treasurer confirm its payments as one payout.
      const gatewayRows = gatewayToSave.map((d) => ({
        club_id: clubId,
        statement_id: stmt.id,
        txn_date: d.txn_date,
        description: d.description,
        reference: d.reference,
        amount: d.amount,
        balance: d.balance,
        fingerprint: d.fingerprint,
        status: "ignored",
        notes: "Gateway payout: confirm its payments under Current Account",
      }));
      const { error: txErr } = await fromExt("club_bank_transactions").insert([...txnRows, ...gatewayRows]);
      if (txErr) throw txErr;

      if (journalRows.length) {
        const { error: jErr } = await fromExt("club_journal_entries").insert(journalRows);
        if (jErr) throw jErr;
      }

      // First statement → seed the bank opening balance against Opening Balance Equity
      if (isFirstStatement && opening != null && Number(opening) !== 0 && summary.period_start) {
        const ref = crypto.randomUUID();
        const created_at = new Date(`${summary.period_start}T00:00:00`).toISOString();
        const v = Number(opening);
        const { error: obErr } = await fromExt("club_journal_entries").insert([
          {
            club_id: clubId, journal_ref: ref, created_at, account: BANK_ACCOUNT,
            debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0,
            description: "Opening balance: Current Account (bank statement import)",
          },
          {
            club_id: clubId, journal_ref: ref, created_at, account: "opening_balance_equity",
            debit: v < 0 ? -v : 0, credit: v > 0 ? v : 0,
            description: "Opening balances – balancing entry",
          },
        ]);
        if (obErr) throw obErr;
      }

      toast.success(
        `Imported ${txnRows.length} transaction${txnRows.length === 1 ? "" : "s"}${postToLedger ? " and posted to the ledger" : ""}`
          + (gatewayRows.length ? `. ${gatewayRows.length} gateway payout${gatewayRows.length === 1 ? "" : "s"} saved: confirm under Transactions by Account, Current Account` : ""),
      );
      qc.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });
      qc.invalidateQueries({ queryKey: ["club-bank-txns-existing", clubId] });
      qc.invalidateQueries({ queryKey: ["club-bank-statements", clubId] });
      reset();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const accountOptions = useMemo(
    () => bankAllocationOptions(accounts, customAccounts),
    [accounts, customAccounts],
  );

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-primary" /> Import Bank Statement
          </DialogTitle>
          <DialogDescription>
            Upload a PDF, CSV, OFX or QIF statement. PDFs are read directly, and scanned/image-only PDFs are
            processed with OCR. "Beginsaldo" becomes the opening balance. Lines already imported, Stitch payments
            and amounts already in the books (e.g. Yoco card sales) are flagged and left unticked, and each
            transaction can be allocated to an account and member before
            posting to the ledger.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.csv,.txt,.tsv,.ofx,.qfx,.qif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) handleFile(f).catch((err: any) => toast.error(err?.message || "Could not read that file"));
              }}
            />
            <Button size="sm" variant="outline" className="gap-1.5 h-8" disabled={!!pdfBusy} onClick={() => fileRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" /> Choose statement file
            </Button>
            {fileName && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" /> {fileName}
              </span>
            )}
            {pdfBusy && (
              <span className="text-xs text-primary flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                {pdfBusy}
              </span>
            )}
            {format_ === "pdf" && !pdfBusy && drafts.length > 0 && (
              <Badge variant="outline" className="text-[10px]">Read from PDF — check dates and amounts</Badge>
            )}
            {isFirstStatement && (
              <Badge variant="outline" className="text-[10px]">First statement — opening balance will be seeded</Badge>
            )}
          </div>

          {parsed && mapping && (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2 rounded border p-2 bg-muted/30">
              {([
                ["date", "Date"],
                ["description", "Description"],
                ["reference", "Reference"],
                ["amount", "Amount"],
                ["debit", "Debit"],
                ["credit", "Credit"],
                ["balance", "Balance"],
              ] as Array<[keyof ColumnMapping, string]>).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label className="text-[10px] uppercase text-muted-foreground">{label}</Label>
                  <Select
                    value={mapping[key] === null || mapping[key] === undefined ? "none" : String(mapping[key])}
                    onValueChange={(v) => setMap(key, v)}
                  >
                    <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— none —</SelectItem>
                      {parsed.headers.map((h, i) => (
                        <SelectItem key={i} value={String(i)}>{h || `Column ${i + 1}`}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          )}

          {parsed && mapping && drafts.length === 0 && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
              No transactions could be read from this file yet. Choose which columns hold the Date and the Amount
              (or Debit/Credit) above, and the lines will appear here.
            </div>
          )}
          {drafts.length > 0 && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-2 text-xs bg-muted/50 px-3 py-2 rounded">
                <div className="flex gap-4 flex-wrap">
                  <span>{stats.count} selected of {drafts.length}</span>
                  <span>In: <strong className="tabular-nums text-emerald-600">{money(stats.money_in)}</strong></span>
                  <span>Out: <strong className="tabular-nums text-destructive">{money(Math.abs(stats.money_out))}</strong></span>
                  {stats.period_start && <span>{stats.period_start} → {stats.period_end}</span>}
                  {dupCount > 0 && (
                    <span className="flex items-center gap-1 text-amber-600">
                      <AlertTriangle className="w-3.5 h-3.5" /> {dupCount} possible duplicate{dupCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {isFirstStatement && (
                    <div className="flex items-center gap-1.5">
                      <Label className="text-[10px] whitespace-nowrap">Opening balance</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder={stats.opening_balance != null ? stats.opening_balance.toFixed(2) : "0.00"}
                        value={openingBalance}
                        onChange={(e) => setOpeningBalance(e.target.value)}
                        className="h-7 w-28 text-xs text-right tabular-nums"
                      />
                    </div>
                  )}
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <Checkbox checked={postToLedger} onCheckedChange={(v) => setPostToLedger(!!v)} />
                    <span>Post to ledger</span>
                  </label>
                </div>
              </div>

              {lightsLines.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                  <span>
                    {lightsLines.length} lights payment{lightsLines.length === 1 ? "" : "s"} from members. If these lights were loaded outside SquashHub (e.g. GoBook), record the name only so the member is not credited again.
                  </span>
                  <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => setNameOnly(lightsLines, true)}>
                    Name only for all {lightsLines.length}
                  </Button>
                </div>
              )}

              <ScrollArea className="h-[380px] rounded border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-background border-b">
                    <tr className="text-left text-[10px] uppercase text-muted-foreground">
                      <th className="p-2 w-8"></th>
                      <th className="p-2 w-24">Date</th>
                      <th className="p-2">Description</th>
                      <th className="p-2 w-28 text-right">Amount</th>
                      <th className="p-2 w-44">Allocate to</th>
                      <th className="p-2 w-44">Member</th>
                      <th className="p-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {drafts.map((d, i) => (
                      <tr key={`${d.fingerprint}-${i}`} className={cn(d.duplicate !== "none" && "bg-amber-500/5", d.discarded && "bg-destructive/5", !d.include && !d.gateway && "opacity-50")}>
                        <td className="p-2 align-middle">
                          <Checkbox
                            checked={d.include}
                            disabled={d.discarded}
                            onCheckedChange={(v) => setDrafts((prev) => prev.map((p, idx) => (idx === i ? { ...p, include: !!v, touched: true } : p)))}
                          />
                        </td>
                        <td className="p-2 tabular-nums whitespace-nowrap">{d.txn_date}</td>
                        <td className="p-2">
                          <span className={cn("line-clamp-1", d.discarded && "line-through")}>{bankReceiptDescription(d, members, d.memberId, d.nameOnly)}</span>
                          <div className="flex gap-1 mt-0.5 flex-wrap">
                            {d.gateway && !d.include && (() => {
                              const p = gatewayProposals.get(d.fingerprint);
                              if (!p) return <Badge variant="outline" className="text-[9px]">Stitch payout</Badge>;
                              return (
                                <button type="button" onClick={() => setGatewayOpen((cur) => (cur === d.fingerprint ? null : d.fingerprint))} title="Show the payments in this payout">
                                  <Badge variant="outline" className={cn("text-[9px]", p.exact ? "border-emerald-500/50 text-emerald-600" : "border-destructive/50 text-destructive")}>
                                    {p.exact
                                      ? `Stitch payout: ${p.lines.length} payments ${money(p.total)} − payout fee ${money(p.fee)} = ${money(d.amount)} · Balances`
                                      : p.lines.length
                                        ? `Stitch payout: closest ${p.lines.length} payments are ${money(Math.abs(p.difference))} out · tick the payments after import`
                                        : "Stitch payout: no matching run of payments · tick the payments after import"}
                                  </Badge>
                                </button>
                              );
                            })()}
                            {d.duplicate !== "none" && !(d.gateway && !d.include) && (
                              <Badge variant="outline" title={d.dupReason ?? undefined} className="text-[9px] border-amber-500/50 text-amber-600 max-w-[260px] truncate">
                                {d.dupReason ?? (d.duplicate === "exact" ? "Already imported" : "Possible duplicate")}
                              </Badge>
                            )}
                            {d.discarded && (
                              <Badge variant="outline" className="text-[9px] border-destructive/50 text-destructive">Discarded</Badge>
                            )}
                            {d.fromRule && !d.discarded && (
                              <Badge variant="outline" className="text-[9px] gap-1">
                                <Wand2 className="w-2.5 h-2.5" /> Learned
                              </Badge>
                            )}
                          </div>
                          {d.gateway && !d.include && gatewayOpen === d.fingerprint && (
                            <div className="mt-1 border-l pl-2 max-h-40 overflow-y-auto text-[10px] space-y-0.5" data-testid="import-payout-lines">
                              {(gatewayProposals.get(d.fingerprint)?.lines || []).map((b) => (
                                <div key={b.key} className="flex gap-2">
                                  <span className="text-muted-foreground shrink-0">{b.at.slice(0, 10)}</span>
                                  <span className="truncate flex-1">{b.label}{b.member ? ` · ${b.member}` : ""}</span>
                                  <span className="tabular-nums">{money(b.net)}</span>
                                </div>
                              ))}
                              <p className="text-muted-foreground">Saved with this import; you confirm or change the ticks afterwards under Current Account.</p>
                            </div>
                          )}
                        </td>
                        <td className={cn("p-2 text-right tabular-nums whitespace-nowrap", d.amount < 0 ? "text-destructive" : "text-emerald-600")}>
                          {money(d.amount)}
                        </td>
                        <td className="p-2">
                          <AccountCombobox
                            value={d.account}
                            options={accountOptions}
                            onChange={(v) => changeAccount(i, v)}
                          />
                        </td>
                        <td className="p-2">
                          <Select
                            value={d.memberId ?? "none"}
                            onValueChange={(v) => changeMember(i, v === "none" ? null : v)}
                          >
                            <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="—" /></SelectTrigger>
                            <SelectContent className="max-h-64">
                              <SelectItem value="none">—</SelectItem>
                              {members.map((m: any) => (
                                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {d.memberId && d.amount > 0 && (
                            <label
                              className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground"
                              title="Puts the member's name in the description and posts to Accounts Receivable. Nothing goes on the member's account."
                            >
                              <Checkbox checked={!!d.nameOnly} onCheckedChange={(v) => setNameOnly([i], !!v)} />
                              Name only, not on member account
                            </label>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            title={d.discarded ? "Undo discard" : "Discard this line and remember it"}
                            onClick={() => toggleDiscard(i)}
                          >
                            {d.discarded ? <Undo2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5 text-muted-foreground" />}
                          </Button>
                        </td>
                      </tr>
                    ))}

                  </tbody>
                </table>
              </ScrollArea>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }} disabled={busy}>Cancel</Button>
          <Button onClick={handleImport} disabled={busy || (!drafts.some((d) => d.include) && !gatewayToSave.length)}>
            {busy ? "Importing…" : `Import ${(drafts.filter((d) => d.include).length + gatewayToSave.length) || ""} transactions`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
