import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  buildGatewayBundles, gatewayOfBankLine, heldByGateway, payoutTotals, proposePayout, withdrawalForDeposit, payoutIsReconciled, payoutInView,
  type GatewayBundle, type GatewayJournal, type GatewayProvider,
} from "@/lib/finance/gateway-payouts";
import { GatewayReportSection, useGatewayReport, type AccountGroup } from "./GatewayReportSection";

const money = (n: number) => `R ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PROVIDER_NAME: Record<string, string> = { stitch: "Stitch", payfast: "PayFast", yoco: "Yoco" };
const DIFFERENCE_ACCOUNTS = [
  ["gateway_fees", "Payment gateway fees"],
  ["bank_charges", "Bank charges"],
  ["general_expense", "General expenses"],
] as const;
const localDay = (iso: string) => format(new Date(iso), "yyyy-MM-dd");

type Payout = {
  id: string; provider: string; bank_transaction_id: string; deposit_date: string; deposit_amount: number;
  bank_reference: string | null; payments_total: number; payout_fee: number; difference: number;
  difference_account: string | null; adjust_journal_ref: string | null; note: string | null; status: string;
  actor_name: string | null; confirmed_at: string;
};
type PayoutLine = { payout_id: string; journal_ref: string; amount: number };
type Deposit = { id: string; txn_date: string; description: string; amount: number };

/** Read every page; the data API returns at most 1,000 rows per request. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/** Confirmed payouts and the ledger entries folded under them. Shares its cache with the ledger. */
export function useGatewayPayouts(clubId: string) {
  const { data = { payouts: [] as Payout[], lines: [] as PayoutLine[] } } = useQuery({
    queryKey: ["club-journal-entries", clubId, "gateway-payouts"],
    queryFn: async () => {
      const payouts = await readAll<Payout>((from, to) =>
        fromExt("club_gateway_payouts").select("*").eq("club_id", clubId).order("deposit_date", { ascending: false }).order("id").range(from, to));
      const lines = await readAll<PayoutLine>((from, to) =>
        fromExt("club_gateway_payout_lines").select("payout_id, journal_ref, amount").eq("club_id", clubId).order("id").range(from, to));
      return { payouts, lines };
    },
    enabled: !!clubId,
  });
  const foldedRefs = useMemo(() => {
    const confirmed = new Set(data.payouts.filter((p) => p.status === "confirmed").map((p) => p.id));
    const refs = new Set<string>();
    for (const l of data.lines) if (confirmed.has(l.payout_id)) refs.add(String(l.journal_ref));
    for (const p of data.payouts) if (p.status === "confirmed" && p.adjust_journal_ref) refs.add(String(p.adjust_journal_ref));
    return refs;
  }, [data]);
  return { payouts: data.payouts, lines: data.lines, foldedRefs };
}

type Props = {
  clubId: string;
  canChange: boolean;
  reconciledRefs: Set<string>;
  showReconciled: boolean;
  from?: string;
  to?: string;
  /** Opens the Treasurer's review before anything is marked. */
  onReconcile: (journalRefs: string[], reconciled: boolean) => void;
  /** Ledger accounts the Treasurer may allocate an unrecorded gateway payment to. */
  accountGroups: AccountGroup[];
};

export function GatewayPayoutsPanel({ clubId, canChange, reconciledRefs, showReconciled, from, to, onReconcile, accountGroups }: Props) {
  const { payouts, lines } = useGatewayPayouts(clubId);
  const report = useGatewayReport(clubId);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [grouping, setGrouping] = useState<Deposit | null>(null);
  const [showHeld, setShowHeld] = useState(false);

  const { data: deposits = [] } = useQuery({
    queryKey: ["club-journal-entries", clubId, "gateway-deposits"],
    queryFn: async () => {
      const rows = await readAll<Deposit>((from, to) =>
        fromExt("club_bank_transactions").select("id, txn_date, description, amount")
          .eq("club_id", clubId).eq("status", "ignored").gt("amount", 0).ilike("description", "%stitch%")
          .order("txn_date", { ascending: false }).order("id").range(from, to));
      return rows.filter((r) => gatewayOfBankLine(r));
    },
    enabled: !!clubId,
  });
  const { data: journals = [] } = useQuery({
    queryKey: ["club-journal-entries", clubId, "gateway-candidates"],
    queryFn: () => readAll<GatewayJournal>((from, to) => rpcExt("gateway_payout_candidates", { _club_id: clubId, _since: null }).range(from, to)),
    enabled: !!clubId,
  });
  const { data: fees = [] } = useQuery({
    queryKey: ["club-gateway-payouts", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_gateway_payout_settings").select("provider,payouts_per_month,fee_per_payout").eq("club_id", clubId);
      if (error) throw error;
      return (data || []) as { provider: string; fee_per_payout: number }[];
    },
    enabled: !!clubId,
  });

  const bundles = useMemo(() => buildGatewayBundles(journals.map((j) => ({ ...j, net_bank: Number(j.net_bank) }))), [journals]);
  const payoutByTxn = useMemo(() => new Map(payouts.map((p) => [p.bank_transaction_id, p])), [payouts]);
  const journalByRef = useMemo(() => new Map(journals.map((j) => [String(j.journal_ref), j])), [journals]);
  const held = useMemo(() => heldByGateway(bundles, "stitch"), [bundles]);

  const usesStitch = !!report.sync || bundles.some((b) => b.provider === "stitch");
  if (!deposits.length && !payouts.length && !usesStitch) return null;
  // The gateway's real payout fee and payout time for the deposit being grouped, when its report was fetched.
  const withdrawal = grouping ? withdrawalForDeposit(grouping.txn_date, report.items) : null;

  const refsOf = (p: Payout) => [
    ...lines.filter((l) => l.payout_id === p.id).map((l) => String(l.journal_ref)),
    ...(p.adjust_journal_ref ? [String(p.adjust_journal_ref)] : []),
  ];
  const visibleDeposits = deposits.filter((d) => {
    const p = payoutByTxn.get(d.id);
    return payoutInView(d.txn_date, p?.status === "confirmed" ? refsOf(p) : [], { reconciledRefs, showReconciled, from, to });
  });

  return (
    <Card className="p-3 space-y-2" data-testid="gateway-payouts">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="text-xs font-semibold">Gateway payouts</h4>
        <p className="text-[10px] text-muted-foreground">Each deposit from the gateway, with the payments it contains.</p>
      </div>
      {usesStitch && <GatewayReportSection clubId={clubId} canChange={canChange} journals={journals} accountGroups={accountGroups} />}
      {deposits.length === 0 && <p className="text-[10px] text-muted-foreground">No Stitch deposits from a bank statement yet. Import the statement and each deposit shows here.</p>}
      {deposits.length > 0 && visibleDeposits.length === 0 && <p className="text-[10px] text-muted-foreground">No {showReconciled ? "reconciled" : "unchecked"} Stitch payouts in this period.</p>}
      <div className={cn("divide-y border rounded-md", visibleDeposits.length === 0 && "hidden")}>
        {visibleDeposits.map((d) => {
          const p = payoutByTxn.get(d.id);
          const confirmed = p?.status === "confirmed" ? p : null;
          const refs = confirmed ? refsOf(confirmed) : [];
          const allChecked = payoutIsReconciled(refs, reconciledRefs);
          const count = confirmed ? lines.filter((l) => l.payout_id === confirmed.id).length : 0;
          return (
            <div key={d.id} className="px-2 py-1.5 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                {confirmed ? (
                  <Checkbox
                    checked={allChecked}
                    disabled={!canChange}
                    onCheckedChange={(v) => onReconcile(refs, v === true)}
                    aria-label={`Reconciled: payout ${d.description}`}
                    title={canChange ? (allChecked ? "Remove reconciliation for the whole payout" : "Mark the whole payout as reconciled") : "Financial access is view-only"}
                  />
                ) : <span className="w-4" />}
                <button
                  type="button"
                  className="flex items-center gap-1 min-w-0 flex-1 text-left bg-transparent disabled:opacity-100"
                  disabled={!confirmed}
                  onClick={() => setOpen((o) => ({ ...o, [d.id]: !o[d.id] }))}
                >
                  {confirmed ? (open[d.id] ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />) : null}
                  <span className="truncate font-medium">{format(new Date(`${d.txn_date}T12:00:00`), "dd MMM yyyy")} · {d.description}</span>
                </button>
                <span className="tabular-nums font-medium text-green-600">{money(Number(d.amount))}</span>
                {confirmed ? (
                  <Badge variant="outline" className={cn("text-[9px]", Number(confirmed.difference) === 0 ? "border-emerald-500/50 text-emerald-600" : "border-amber-500/50 text-amber-600")}>
                    {count} entries · fee {money(Number(confirmed.payout_fee))} · {Number(confirmed.difference) === 0 ? "Balances" : `Difference ${money(Number(confirmed.difference))} allocated`}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[9px] border-amber-500/50 text-amber-600">Not grouped yet</Badge>
                )}
                {canChange && (
                  <Button type="button" size="sm" variant="outline" className="h-6 text-[11px] gap-1" onClick={() => setGrouping(d)}>
                    {confirmed ? <><Pencil className="w-3 h-3" /> Edit</> : "Group payments"}
                  </Button>
                )}
              </div>
              {confirmed && open[d.id] && (
                <div className="mt-1 ml-6 border-l pl-2 space-y-0.5">
                  {refs.map((r) => {
                    const j = journalByRef.get(r);
                    const own = r === String(confirmed.adjust_journal_ref);
                    const amount = own ? -(Number(confirmed.payout_fee) + Number(confirmed.difference)) : Number(j?.net_bank ?? lines.find((l) => String(l.journal_ref) === r)?.amount ?? 0);
                    return (
                      <div key={r} className="flex items-center gap-2 text-[11px]">
                        <span className="text-muted-foreground w-[74px] shrink-0">{own ? "" : j ? format(new Date(j.created_at), "dd MMM HH:mm") : ""}</span>
                        <span className="truncate flex-1">{own ? `Payout fee${Number(confirmed.difference) !== 0 ? " and difference" : ""}` : j?.description ?? "Entry"}{j?.member_name ? ` · ${j.member_name}` : ""}</span>
                        <span className={cn("tabular-nums", amount < 0 && "text-destructive")}>{money(amount)}</span>
                      </div>
                    );
                  })}
                  <p className="text-[10px] text-muted-foreground">Confirmed by {confirmed.actor_name || "—"} on {format(new Date(confirmed.confirmed_at), "dd MMM yyyy")}{confirmed.note ? ` · ${confirmed.note}` : ""}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!showReconciled && (held ? (
        <div className="text-xs">
          <button type="button" className="flex items-center gap-1" onClick={() => setShowHeld((v) => !v)}>
            {showHeld ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            <span>Still held by the gateway: <strong className="tabular-nums">{money(held.heldTotal)}</strong> ({held.held.length} {held.held.length === 1 ? "entry" : "entries"})</span>
            {held.older.length > 0 && <span className="text-amber-600">· {held.older.length} older payments not in any payout ({money(held.olderTotal)})</span>}
          </button>
          {showHeld && (
            <div className="mt-1 ml-5 space-y-0.5 max-h-48 overflow-y-auto">
              {[...held.older, ...held.held].map((b) => (
                <div key={b.key} className="flex items-center gap-2 text-[11px]">
                  <span className="text-muted-foreground w-[74px] shrink-0">{format(new Date(b.at), "dd MMM HH:mm")}</span>
                  <span className="truncate flex-1 min-w-0">{b.label}{b.member ? ` · ${b.member}` : ""}</span>
                  <span className="tabular-nums">{money(b.net)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-[10px] text-muted-foreground">The amount still held by the gateway shows here once the first payout is confirmed.</p>
      ))}
      {grouping && (
        <GroupPayoutDialog
          clubId={clubId}
          deposit={grouping}
          payout={payoutByTxn.get(grouping.id)?.status === "confirmed" ? payoutByTxn.get(grouping.id)! : null}
          bundles={bundles}
          feePerPayout={withdrawal ? withdrawal.toPost : report.sync ? 0 : Number(fees.find((f) => f.provider === "stitch")?.fee_per_payout ?? 0)}
          cutoffAt={withdrawal?.at ?? null}
          actualFee={withdrawal?.amount ?? null}
          onClose={() => setGrouping(null)}
        />
      )}
    </Card>
  );
}

function GroupPayoutDialog({ clubId, deposit, payout, bundles, feePerPayout, cutoffAt, actualFee, onClose }: {
  clubId: string; deposit: Deposit; payout: Payout | null; bundles: GatewayBundle[]; feePerPayout: number;
  cutoffAt: string | null; actualFee: number | null; onClose: () => void;
}) {
  const qc = useQueryClient();
  const provider: GatewayProvider = "stitch";
  const amount = Number(deposit.amount);
  const usable = useMemo(
    () => bundles.filter((b) => (!b.payoutId || b.payoutId === payout?.id) && localDay(b.at) <= deposit.txn_date),
    [bundles, payout, deposit.txn_date],
  );
  const mine = useMemo(() => usable.filter((b) => b.provider === provider), [usable]);
  const others = useMemo(() => usable.filter((b) => b.provider === null && !b.payoutId), [usable]);
  const proposal = useMemo(
    () => proposePayout({ depositDate: deposit.txn_date, depositAmount: amount, provider, bundles, feePerPayout, cutoffAt }),
    [bundles, deposit.txn_date, amount, feePerPayout, cutoffAt],
  );
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [fee, setFee] = useState("0");
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const [busy, setBusy] = useState(false);

  const useSuggestion = () => { setPicked(new Set(proposal.keys)); setFee(String(proposal.fee)); };
  useEffect(() => {
    if (payout) {
      setPicked(new Set(usable.filter((b) => b.payoutId === payout.id).map((b) => b.key)));
      setFee(String(Number(payout.payout_fee)));
      setAccount(payout.difference_account || "");
      setNote(payout.note || "");
    } else useSuggestion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deposit.id]);

  const selected = usable.filter((b) => picked.has(b.key));
  const feeNumber = Number(fee) || 0;
  const totals = payoutTotals(selected, feeNumber, amount);
  const balances = totals.difference === 0;
  const canConfirm = selected.length > 0 && feeNumber >= 0 && feeNumber <= 1000 && (balances || (!!account && note.trim().length > 0));
  const toggle = (key: string, on: boolean) => setPicked((prev) => { const next = new Set(prev); if (on) next.add(key); else next.delete(key); return next; });
  const refresh = () => qc.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });

  const confirm = async () => {
    setBusy(true);
    try {
      const { error } = await rpcExt("admin_confirm_gateway_payout", {
        _club_id: clubId,
        _bank_transaction_id: deposit.id,
        _provider: provider,
        _journal_refs: selected.flatMap((b) => b.refs),
        _payout_fee: feeNumber,
        _difference_account: balances ? null : account,
        _note: note.trim() || null,
        _request_id: crypto.randomUUID(),
      });
      if (error) throw error;
      // Let the gateway's reported payout fee find the fee this payout just booked.
      if (actualFee != null) await rpcExt("gateway_report_rematch", { _club_id: clubId });
      toast.success("Payout confirmed");
      refresh();
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Could not confirm the payout");
    } finally {
      setBusy(false);
    }
  };
  const reopen = async () => {
    if (!payout) return;
    setBusy(true);
    try {
      const { error } = await rpcExt("admin_reopen_gateway_payout", { _payout_id: payout.id, _note: note.trim() || null });
      if (error) throw error;
      toast.success("Payout reopened; its payments are free again");
      refresh();
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Could not reopen the payout");
    } finally {
      setBusy(false);
    }
  };

  const Row = ({ b }: { b: GatewayBundle }) => (
    <label className="flex items-center gap-2 px-2 py-1 text-[11px] cursor-pointer hover:bg-muted/40 min-w-0">
      <Checkbox checked={picked.has(b.key)} onCheckedChange={(v) => toggle(b.key, v === true)} aria-label={`Include ${b.label}`} />
      <span className="text-muted-foreground w-[74px] shrink-0">{format(new Date(b.at), "dd MMM HH:mm")}</span>
      <span className="truncate flex-1 min-w-0">{b.label}{b.member ? ` · ${b.member}` : ""}</span>
      <span className={cn("tabular-nums", b.net < 0 && "text-destructive")}>{money(b.net)}</span>
    </label>
  );

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-2xl w-[calc(100vw-1rem)] max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader className="min-w-0">
          <DialogTitle className="text-base">{PROVIDER_NAME[provider]} payout · {format(new Date(`${deposit.txn_date}T12:00:00`), "dd MMM yyyy")} · {money(amount)}</DialogTitle>
          <DialogDescription>
            Tick the payments this deposit contains, newest first. Amounts are after the gateway's percentage fee. Nothing changes on any member account.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap text-[11px]">
            {!payout && (
              <span className={proposal.exact ? "text-emerald-600" : "text-amber-600"}>
                {proposal.exact ? "Suggested payments balance exactly." : "No run of payments matches exactly; the closest is ticked."}
              </span>
            )}
            <Button type="button" size="sm" variant="outline" className="h-6 text-[11px]" onClick={useSuggestion}>Use suggestion</Button>
            <Button type="button" size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => setPicked(new Set())}>Clear ticks</Button>
          </div>
          <div className="border rounded-md max-h-[34vh] overflow-y-auto divide-y" data-testid="payout-payments">
            {mine.length === 0 && <p className="p-2 text-xs text-muted-foreground">No free {PROVIDER_NAME[provider]} payments on or before this date.</p>}
            {[...mine].reverse().map((b) => <Row key={b.key} b={b} />)}
            {others.length > 0 && (
              <button type="button" className="w-full text-left px-2 py-1 text-[11px] text-muted-foreground" onClick={() => setShowOthers((v) => !v)}>
                {showOthers ? "Hide" : "Show"} {others.length} card payments with no gateway name
              </button>
            )}
            {showOthers && others.map((b) => <Row key={b.key} b={b} />)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div><p className="text-[10px] text-muted-foreground">Payments ({selected.length})</p><p className="font-semibold tabular-nums">{money(totals.total)}</p></div>
            <div>
              <Label htmlFor="payout-fee" className="text-[10px] text-muted-foreground">Payout fee</Label>
              <Input id="payout-fee" type="number" step="0.01" min="0" className="h-7 text-xs" value={fee} onChange={(e) => setFee(e.target.value)} />
              {actualFee != null && (
                <p className="text-[10px] text-muted-foreground" data-testid="payout-actual-fee">
                  Stitch charged R {actualFee.toFixed(2)}{feePerPayout === 0 ? "; already in the books" : ""}.
                </p>
              )}
            </div>
            <div><p className="text-[10px] text-muted-foreground">Bank deposit</p><p className="font-semibold tabular-nums">{money(amount)}</p></div>
            <div>
              <p className="text-[10px] text-muted-foreground">Difference</p>
              <p className={cn("font-semibold tabular-nums", balances ? "text-emerald-600" : "text-destructive")} data-testid="payout-difference">
                {balances ? "Balances" : money(totals.difference)}
              </p>
            </div>
          </div>
          {!balances && (
            <div className="grid sm:grid-cols-2 gap-2">
              <div>
                <Label className="text-[10px] text-muted-foreground">Put the difference to</Label>
                <Select value={account} onValueChange={setAccount}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Choose an account" /></SelectTrigger>
                  <SelectContent>{DIFFERENCE_ACCOUNTS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="payout-note" className="text-[10px] text-muted-foreground">Note (required)</Label>
                <Input id="payout-note" className="h-7 text-xs" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why it differs" />
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          {payout && <Button type="button" variant="outline" disabled={busy} onClick={reopen}>Reopen payout</Button>}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={busy || !canConfirm} onClick={confirm}>{busy ? "Saving…" : payout ? "Save changes" : "Confirm payout"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
