import { useFinancialAccess } from "@/hooks/use-financial-access";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { MemberBarPurchases } from "./MemberBarPurchases";
import { directBarStatementLines } from "@/lib/finance/direct-bar-lines";
import { Club, useClubMembers } from "@/hooks/use-club";
import { SetupSteps, SetupStepNav, type SetupStep } from "@/components/club-admin/setup/SetupSteps";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { supabase as sbClient } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { postJournal } from "@/lib/post-journal";
import { postMemberCorrection, CORRECTION_UP_KEY, CORRECTION_DOWN_KEY } from "@/lib/finance/member-outstanding";
import { findPossibleDuplicates } from "@/lib/finance/duplicate-transaction";
import { CheckCircle2, XCircle, Clock, Wallet, BookOpen, Plus, ListTree, Send, AlertTriangle, Trash2, Undo2, Receipt, MoreHorizontal, Search, ArrowLeft, CalendarDays, FileText, Layers, BarChart3, ChevronRight, Building2, Banknote, Landmark, Download, Pencil } from "lucide-react";
import { format } from "date-fns";
import { useClubCurrency } from "@/hooks/use-currency";
import { RecurringPendingPanel } from "./RecurringPendingPanel";
import { nextDueDate, FREQUENCY_LABEL, type RecurringFrequency } from "@/lib/finance/recurring";
import { useState, useRef, useEffect, useMemo, type ReactNode, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

import { AssociationPayablesPanel } from "./AssociationPayablesPanel";
import { RenewalInvoicesTab } from "./RenewalInvoicesTab";
import { LedgerReconciliationDialog } from "./LedgerReconciliationDialog";
import { IncomeStatementTab } from "./IncomeStatementTab";
import { BalanceSheetTab } from "./BalanceSheetTab";
import { thisFinancialYear, previousFinancialYear } from "@/lib/finance/financial-year";
import { incomeExpenseTotals } from "@/lib/finance/income-expense-totals";
import { OpeningBalancesDialog } from "./OpeningBalancesDialog";
import { BankStatementImportDialog } from "./BankStatementImportDialog";
import { BankingPanel } from "./BankingPanel";
import DebitOrdersPanel from "./DebitOrdersPanel";
import { ChartOfAccountsPanel } from "./ChartOfAccountsPanel";
import { MemberCreditControl } from "./MemberCreditControl";
import { useClubGLAccounts, STANDALONE_FALLBACK_ACCOUNT } from "@/hooks/use-club-gl-accounts";
import { transactionAccountGroups } from "@/lib/finance/transaction-accounts";
import { SearchableAccountPicker } from "./finance/SearchableAccountPicker";
import { compareLabel } from "@/lib/finance/sort-label";
import { trialBalanceReport } from "@/lib/finance/report-export";
import { AnnualFinancialStatements } from "./finance/afs/AnnualFinancialStatements";
import { ReportDownloadMenu } from "./finance/ReportDownloadMenu";
import { JournalEntryDialog } from "./finance/JournalEntryDialog";
import { LedgerReportDialog, type LedgerReportRequest } from "./finance/LedgerReportDialog";
import { PeriodPicker, ALL_DATES, type Period } from "./finance/PeriodPicker";
import { GatewayPayoutsPanel, useGatewayPayouts } from "./finance/GatewayPayoutsPanel";
import { buildContraAccountKeys, CUSTOM_PREFIX, type LedgerAccountMeta } from "@/lib/finance/ledger-report";
import { MONEY_ACCOUNTS, isMoneyAccount as moneyAccountOf, filterAccountTransactions, reconciliationRefs } from "@/lib/finance/account-transactions";
import { CreditTransfersPanel } from "./finance/CreditTransfersPanel";
import { YearEndBalanceNote, YearEndBalanceDialog, useYearEndBalances } from "./finance/YearEndBalance";
import { carriedBalance, type YearEndAccount } from "@/lib/finance/year-end-balances";
import { mergeLedgerAudit, applyAuditView, AUDIT_VIEWS, countable, isDeleted, auditLabel, type AuditView, type AuditedEntry, type LedgerAuditRow } from "@/lib/finance/ledger-audit";


/* ─── Chart of Accounts definition ─── */

type GLAccount =
  | "debtors" | "creditors" | "bank_current" | "cash" | "bar_stock_on_hand" | "other_assets"
  | "opening_balance_equity" | "member_credits" | "association_payable"
  | "fee_income" | "shop_income" | "bar_income" | "membership_income" | "league_fees_income" | "national_body_income" | "tournament_income" | "light_fees_income" | "wifi_income" | "visitor_income" | "bar_stock_gain"
  | "shop_expense" | "bar_expense" | "bar_cost_of_sales" | "shop_cost_of_sales" | "league_fees_expense" | "national_body_expense" | "bar_stock_loss" | "club_stock_expense" | "free_court_lights" | "early_payment_bonus"
  | "maintenance" | "electricity" | "rent" | "bank_charges" | "gateway_fees" | "cleaning_services" | "security" | "squashhub_subscription" | "internet_software" | "salary_wages" | "general_expense";

interface AccountMeta {
  label: string;
  type: "BS" | "IS";
  category: "Asset" | "Liability" | "Income" | "Expense";
  normal: "Dr" | "Cr"; // normal balance side
}

const CHART_OF_ACCOUNTS: Record<GLAccount, AccountMeta> = {
  // Balance Sheet – Assets
  bank_current:      { label: "Current Account",     type: "BS", category: "Asset",     normal: "Dr" },
  cash:              { label: "Cash",                type: "BS", category: "Asset",     normal: "Dr" },
  debtors:           { label: "Accounts Receivable", type: "BS", category: "Asset",     normal: "Dr" },
  bar_stock_on_hand: { label: "Bar Stock Adjustments", type: "BS", category: "Asset",   normal: "Dr" },
  // Carrier for club-made asset accounts (loans etc.) — never a money account.
  other_assets:      { label: "Other Assets",        type: "BS", category: "Asset",     normal: "Dr" },
  // Balance Sheet – Liabilities / Equity
  creditors:         { label: "Accounts Payable",     type: "BS", category: "Liability", normal: "Cr" },
  member_credits:    { label: "Member Credits",       type: "BS", category: "Liability", normal: "Cr" },
  association_payable: { label: "Association Payable", type: "BS", category: "Liability", normal: "Cr" },
  opening_balance_equity: { label: "Opening Balance Equity", type: "BS", category: "Liability", normal: "Cr" },
  // Income
  fee_income:        { label: "Fee Income — General",     type: "IS", category: "Income",    normal: "Cr" },
  membership_income: { label: "Fee Income — Membership",  type: "IS", category: "Income",    normal: "Cr" },
  shop_income: { label: "Shop Sales", type: "IS", category: "Income", normal: "Cr" },
  bar_income:        { label: "Bar Sales Income",         type: "IS", category: "Income",    normal: "Cr" },
  bar_stock_gain:    { label: "Bar Profits (stock take)", type: "IS", category: "Income",    normal: "Cr" },
  league_fees_income:      { label: "Fee Income — League",        type: "IS", category: "Income",  normal: "Cr" },
  national_body_income:    { label: "Fee Income — National Body", type: "IS", category: "Income", normal: "Cr" },
  tournament_income:       { label: "Fee Income — Tournament",    type: "IS", category: "Income", normal: "Cr" },
  light_fees_income:       { label: "Fee Income — Lights",        type: "IS", category: "Income", normal: "Cr" },
  wifi_income:             { label: "Fee Income — Wi-Fi",         type: "IS", category: "Income", normal: "Cr" },
  visitor_income:          { label: "Fee Income — Visitors",      type: "IS", category: "Income", normal: "Cr" },
  // Expenses
  shop_expense: { label: "Shop Purchases", type: "IS", category: "Expense", normal: "Dr" },
  bar_cost_of_sales: { label: "Cost of sales — Bar", type: "IS", category: "Expense", normal: "Dr" },
  shop_cost_of_sales: { label: "Cost of sales — Shop", type: "IS", category: "Expense", normal: "Dr" },
  bar_expense:             { label: "Bar Stock Purchases",       type: "IS", category: "Expense", normal: "Dr" },
  bar_stock_loss:          { label: "Bar Losses (stock take)",   type: "IS", category: "Expense", normal: "Dr" },
  club_stock_expense:      { label: "Stock club expense",        type: "IS", category: "Expense", normal: "Dr" },
  free_court_lights:       { label: "Free court lights (club sponsored)", type: "IS", category: "Expense", normal: "Dr" },
  early_payment_bonus:     { label: "Early payment bonus (club sponsored)", type: "IS", category: "Expense", normal: "Dr" },
  league_fees_expense:     { label: "League Fees Payouts",       type: "IS", category: "Expense", normal: "Dr" },
  national_body_expense:   { label: "National Body Fees Paid",   type: "IS", category: "Expense", normal: "Dr" },
  maintenance:             { label: "Maintenance",               type: "IS", category: "Expense", normal: "Dr" },
  electricity:             { label: "Electricity",               type: "IS", category: "Expense", normal: "Dr" },
  rent:                    { label: "Rent",                      type: "IS", category: "Expense", normal: "Dr" },
  bank_charges:            { label: "Bank Charges",              type: "IS", category: "Expense", normal: "Dr" },
  gateway_fees:            { label: "Payment Gateway Fees",      type: "IS", category: "Expense", normal: "Dr" },
  cleaning_services:       { label: "Cleaning Services",         type: "IS", category: "Expense", normal: "Dr" },
  squashhub_subscription:  { label: "SquashHub Subscription",    type: "IS", category: "Expense", normal: "Dr" },
  internet_software:       { label: "Internet & Software",       type: "IS", category: "Expense", normal: "Dr" },
  salary_wages:            { label: "Salary & Wages",            type: "IS", category: "Expense", normal: "Dr" },
  security:                { label: "Security",                  type: "IS", category: "Expense", normal: "Dr" },
  general_expense:         { label: "General Expenses",          type: "IS", category: "Expense", normal: "Dr" },
};

const ALL_ACCOUNTS = Object.keys(CHART_OF_ACCOUNTS) as GLAccount[];

// Default gateway fee percentages by provider, VAT-inclusive (list rate x 1.15).
// Overridable per club in Banking settings.
const DEFAULT_GATEWAY_FEE_PCT: Record<string, number> = { yoco: 2.64, stitch: 3.105, payfast: 3.70 }; // Stitch: 2.7% + 15% VAT
const FALLBACK_GATEWAY_FEE_PCT = 3.70;
export type CardMethod = "card_local" | "card_intl" | "wallet" | "capitec";
export const CARD_METHOD_LABELS: Record<CardMethod, string> = {
  card_local: "Card — local",
  card_intl: "Card — international",
  wallet: "Apple Pay / Google Pay",
  capitec: "Capitec Pay",
};
const CARD_METHOD_COLUMN: Record<CardMethod, string> = {
  card_local: "gateway_fee_pct_card_local",
  card_intl: "gateway_fee_pct_card_intl",
  wallet: "gateway_fee_pct_wallet",
  capitec: "gateway_fee_pct_capitec",
};
export const gatewayFeePercent = (club: any, method?: CardMethod | null): number => {
  if (method) {
    const perMethod = Number(club?.[CARD_METHOD_COLUMN[method]]);
    if (Number.isFinite(perMethod) && perMethod >= 0) return perMethod;
  }
  const explicit = Number(club?.payment_gateway_fee_percent);
  if (Number.isFinite(explicit) && explicit >= 0) return explicit;
  const g = String(club?.payment_gateway || "").toLowerCase();
  return DEFAULT_GATEWAY_FEE_PCT[g] ?? FALLBACK_GATEWAY_FEE_PCT;
};

// Fee options in the "Bill a Member" dialog are loaded from the actual
// Fees tables (member_fee_categories, league_associations, national_body_fees)
// so admins pick a real fee — the amount is pre-filled but editable.
// Honesty bar charges are handled in the Bar module, not here.
type BillFeeOption = {
  key: string;
  group: "Membership" | "League" | "National body";
  label: string;
  amount: number;
  income: GLAccount;
};

const getLabel = (account: string) => CHART_OF_ACCOUNTS[account as GLAccount]?.label || account;
const getMeta = (account: string) => CHART_OF_ACCOUNTS[account as GLAccount];

export function FinanceTab({ club, clubId, party = "member", statementOnly }: { club: Club; clubId: string; party?: "member" | "club"; statementOnly?: { memberId: string; onClose: () => void } }) {
  const { canChange, isChairman } = useFinancialAccess(clubId);
  // Finer finance permissions: a whole "Finance" grant includes every part.
  const permEnter = useHasPermission("finance.enter");
  const permApprove = useHasPermission("finance.approve");
  const permReverse = useHasPermission("finance.reverse");
  const permBank = useHasPermission("finance.bank");
  const permBill = useHasPermission("finance.billing");
  const canEnter = canChange && permEnter;
  const canApprove = canChange && permApprove;
  const canReverse = canChange && permReverse;
  const canBank = canChange && permBank;
  const canBill = canChange && permBill;
  const Party = party === "club" ? "Club" : "Member";
  const partyLower = party === "club" ? "club" : "member";
  const partyPlural = party === "club" ? "clubs" : "members";
  const { format: money, symbol: currencySymbol, code: currencyCode } = useClubCurrency();
  const queryClient = useQueryClient();
  const { data: members } = useClubMembers(clubId);
  const [accountFilter, setAccountFilter] = useState<string>("all");
  // By-account view: period filter, Treasurer check tab, and the re-allocation dialog.
  const [acctPeriod, setAcctPeriod] = useState<Period>(ALL_DATES);
  const [reconTab, setReconTab] = useState<"not_reconciled" | "reconciled">("not_reconciled");
  const [reclassEntry, setReclassEntry] = useState<any | null>(null);
  const [reclassAccount, setReclassAccount] = useState("");
  const [reclassNote, setReclassNote] = useState("");
  const [reclassBusy, setReclassBusy] = useState(false);
  const [reconcileSelection, setReconcileSelection] = useState<{ entries: any[]; reconciled: boolean } | null>(null);
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [txCardMethod, setTxCardMethod] = useState<CardMethod>("card_local");
  const gatewayPct = gatewayFeePercent(club, txCardMethod);
  const GATEWAY_FEE_RATE = gatewayPct / 100;
  const gatewayPctLabel = `${gatewayPct}%`;
  const [journalSearch, setJournalSearch] = useState("");
  const [txOpen, setTxOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);

  // Manual transaction form state
  const [txDate, setTxDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [txDescription, setTxDescription] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDirection, setTxDirection] = useState<"income" | "expense">("expense");
  const [txAccount, setTxAccount] = useState<string>("");
  const [txMethod, setTxMethod] = useState<"bank" | "cash" | "card">("bank");
  const [txMemberId, setTxMemberId] = useState<string>("");
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txRecurring, setTxRecurring] = useState(false);
  const [txProof, setTxProof] = useState<File | null>(null);
  // Possible duplicate shown before recording; `sig` ties the warning to the exact entry.
  const [txDup, setTxDup] = useState<{ sig: string; lines: { description: string }[] } | null>(null);
  const openJournalProof = async (ref: string) => {
    const { data, error } = await (sbClient as any).from("club_journal_attachments")
      .select("storage_path").eq("club_id", clubId).eq("journal_ref", ref).order("created_at", { ascending: false }).limit(1);
    if (error) return toast.error(error.message);
    if (!data?.length) return toast.info("No proof document attached to this entry");
    const { data: signed, error: sErr } = await sbClient.storage.from("finance-proofs").createSignedUrl(data[0].storage_path, 300);
    if (sErr || !signed) return toast.error(sErr?.message || "Could not open document");
    window.open(signed.signedUrl, "_blank", "noopener");
  };
  const [txFrequency, setTxFrequency] = useState<RecurringFrequency>("monthly");
  const [ledgerReconOpen, setLedgerReconOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [openingBalancesOpen, setOpeningBalancesOpen] = useState(false);
  const [bankImportOpen, setBankImportOpen] = useState(false);
  const [statementMemberId, setStatementMemberId] = useState<string>(statementOnly?.memberId ?? "");
  const [statementOpen, setStatementOpen] = useState(!!statementOnly);
  const [statementSearch, setStatementSearch] = useState("");
  // Card / cash / online bar purchases for the selected member — the same lines
  // the member sees on My Account, so both statements always agree.
  const { data: statementDirectBar } = useQuery({
    queryKey: ["statement-direct-bar", clubId, statementMemberId],
    enabled: statementOpen && !!clubId && !!statementMemberId,
    queryFn: async () => {
      const { data, error } = await (sbClient as any).rpc("my_bar_purchases", {
        _club_id: clubId,
        _club_member_id: statementMemberId,
      });
      if (error) throw error;
      return directBarStatementLines((data as any[]) ?? []);
    },
  });
  const [financeParams, setFinanceParams] = useSearchParams();
  const statementFromLinkRef = useRef(!!statementOnly);
  useEffect(() => {
    if (statementOnly) return;
    const id = financeParams.get("statement");
    if (!id) return;
    setStatementMemberId(id);
    setStatementOpen(true);
    setMemberDropdownOpen(false);
    statementFromLinkRef.current = true;
    const next = new URLSearchParams(financeParams);
    next.delete("statement");
    setFinanceParams(next, { replace: true });
  }, [financeParams, setFinanceParams, statementOnly]);
  const [balancesOpen, setBalancesOpen] = useState(false);
  const [balancesFilter, setBalancesFilter] = useState<"outstanding" | "credit" | "all">("outstanding");
  const [balancesSearch, setBalancesSearch] = useState("");
  // Point-in-time report: empty = today (all entries). Entry created_at is the
  // effective transaction date (noon Johannesburg), so compare its SA date.
  const [balancesAsAt, setBalancesAsAt] = useState("");

  // Member searchable dropdowns (shared pattern for statement, tx, bill)
  const [memberDropdownOpen, setMemberDropdownOpen] = useState(false);
  const memberSearchRef = useRef<HTMLDivElement>(null);

  const [txMemberSearch, setTxMemberSearch] = useState("");
  const [txMemberDropdownOpen, setTxMemberDropdownOpen] = useState(false);
  const txMemberSearchRef = useRef<HTMLDivElement>(null);

  const [billMemberSearch, setBillMemberSearch] = useState("");
  const [billMemberDropdownOpen, setBillMemberDropdownOpen] = useState(false);
  const billMemberSearchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (memberSearchRef.current && !memberSearchRef.current.contains(target)) {
        setMemberDropdownOpen(false);
      }
      if (txMemberSearchRef.current && !txMemberSearchRef.current.contains(target)) {
        setTxMemberDropdownOpen(false);
      }
      if (billMemberSearchRef.current && !billMemberSearchRef.current.contains(target)) {
        setBillMemberDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Bill Member dialog
  const [billOpen, setBillOpen] = useState(false);
  const [billMemberId, setBillMemberId] = useState<string>("");
  const [billAmount, setBillAmount] = useState("");
  const [billLabel, setBillLabel] = useState("");
  const [billIncome, setBillIncome] = useState<string>("membership_income");
  const [billFeeTypeKey, setBillFeeTypeKey] = useState<string>("");
  const [billDate, setBillDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [billSubmitting, setBillSubmitting] = useState(false);
  const billOutstanding = billFeeTypeKey === CORRECTION_UP_KEY || billFeeTypeKey === CORRECTION_DOWN_KEY;
  const correctionDown = billFeeTypeKey === CORRECTION_DOWN_KEY;
  const billRequestRef = useRef<{ signature: string; id: string } | null>(null);
  const billBusyRef = useRef(false);

  // Row-action confirm dialog (delete/reverse)
  const [rowAction, setRowAction] = useState<null | { ref: string; mode: "delete" | "reverse"; summary: string }>(null);
  const [rowActionBusy, setRowActionBusy] = useState(false);

  /* ─── Fee options for the Bill Member dialog (from Fees tables) ─── */
  const { data: billFeeOptions = [] } = useQuery({
    queryKey: ["bill-fee-options", clubId],
    queryFn: async (): Promise<BillFeeOption[]> => {
      const [cats, leagues, nationals] = await Promise.all([
        fromExt("member_fee_categories")
          .select("id,name,annual_fee,active")
          .eq("club_id", clubId).eq("active", true).order("sort_order"),
        fromExt("league_associations")
          .select("id,name,abbreviation,fee_annual,active")
          .eq("club_id", clubId).eq("active", true).order("name"),
        fromExt("national_body_fees")
          .select("id,body_name,abbreviation,fee_annual,active")
          .eq("club_id", clubId).eq("active", true).order("body_name"),
      ]);
      const opts: BillFeeOption[] = [];
      (cats.data || []).forEach((c: any) => opts.push({
        key: `cat:${c.id}`, group: "Membership",
        label: c.name, amount: Number(c.annual_fee) || 0,
        income: "membership_income" as GLAccount,
      }));
      (leagues.data || []).forEach((l: any) => opts.push({
        key: `lea:${l.id}`, group: "League",
        label: l.abbreviation ? `${l.name} (${l.abbreviation})` : l.name,
        amount: Number(l.fee_annual) || 0,
        income: "league_fees_income" as GLAccount,
      }));
      (nationals.data || []).forEach((n: any) => opts.push({
        key: `nat:${n.id}`, group: "National body",
        label: n.abbreviation ? `${n.body_name} (${n.abbreviation})` : n.body_name,
        amount: Number(n.fee_annual) || 0,
        income: "national_body_income" as GLAccount,
      }));
      return opts;
    },
    enabled: !!clubId,
  });



  // Fetch journal entries
  const { data: journalEntries, isLoading } = useQuery({
    queryKey: ["club-journal-entries", clubId],
    queryFn: async () => {
      // Page through every entry — the backend returns at most 1000 rows per request.
      const PAGE = 1000;
      const all: any[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await fromExt("club_journal_entries")
          .select("*")
          .eq("club_id", clubId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        all.push(...(data || []));
        if (!data || data.length < PAGE) break;
      }
      return all;
    },
    enabled: !!clubId,
  });

  // Audit trail: deleted, edited and reversed lines (admins, chairman and Finance only — never members).
  // Key sits under "club-journal-entries" so every existing invalidation refreshes it too.
  const { data: auditRows = [] } = useQuery({
    queryKey: ["club-journal-entries", clubId, "audit-trail"],
    queryFn: async (): Promise<LedgerAuditRow[]> => {
      const { data, error } = await rpcExt("club_ledger_audit_trail", { p_club_id: clubId });
      if (error) { console.warn("Audit trail unavailable", error.message); return []; }
      return (data || []) as LedgerAuditRow[];
    },
    enabled: !!clubId,
  });
  // Who has checked each bank entry (Treasurer reconciliation). Finance readers only.
  const { data: reconciliations = [] } = useQuery({
    queryKey: ["club-journal-entries", clubId, "reconciliations"],
    queryFn: async () => {
      const { data, error } = await fromExt("club_journal_reconciliations")
        .select("journal_ref, reconciled_at, actor_name, note")
        .eq("club_id", clubId);
      if (error) { console.warn("Reconciliation status unavailable", error.message); return []; }
      return (data || []) as Array<{ journal_ref: string; reconciled_at: string; actor_name: string | null; note: string | null }>;
    },
    enabled: !!clubId,
  });
  const reconByRef = useMemo(
    () => new Map(reconciliations.map((r) => [String(r.journal_ref), r])),
    [reconciliations],
  );

  // Display preference only (never affects totals); remembered on this device.
  const [auditView, setAuditViewState] = useState<AuditView>(() => {
    try {
      const v = localStorage.getItem("sh.finance.auditView") as AuditView | null;
      return v && AUDIT_VIEWS.includes(v) ? v : "with_changes";
    } catch { return "with_changes"; }
  });
  const setAuditView = (v: AuditView) => {
    setAuditViewState(v);
    try { localStorage.setItem("sh.finance.auditView", v); } catch { /* ignore */ }
  };
  const ledgerRows: AuditedEntry[] = mergeLedgerAudit(journalEntries || [], auditRows)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || String(a.id).localeCompare(String(b.id)));
  const auditWhen = (iso: string) => format(new Date(iso), "dd MMM yyyy HH:mm");

  // Fetch pending EFT payments
  const { data: pendingTransactions, isLoading: pendingLoading } = useQuery({
    queryKey: ["pending-member-transactions", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("member_credit_transactions")
        .select("*")
        .eq("club_id", clubId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!clubId,
  });

  const getMemberName = (memberId: string) => {
    const member = (members || []).find(m => m.id === memberId);
    return member?.name || member?.profiles?.name || "Unknown";
  };

  type BalEntry = { debit: number; credit: number };
  type TrialBal = Record<string, BalEntry>;

  // Trial balance: every entry up to the chosen date, or only the chosen period's movement
  const [tbPeriod, setTbPeriod] = useState<Period>(ALL_DATES);
  const [ledgerReportRequest, setLedgerReportRequest] = useState<LedgerReportRequest | null>(null);
  const tbEntries = !tbPeriod.from && !tbPeriod.to ? (journalEntries || []) : (journalEntries || []).filter((e: any) => {
    const d = format(new Date(e.created_at), "yyyy-MM-dd");
    return (!tbPeriod.from || d >= tbPeriod.from) && (!tbPeriod.to || d <= tbPeriod.to);
  });
  const periodBalance: TrialBal = tbEntries.reduce(
    (acc: TrialBal, entry: any) => {
      const account = entry.account as string;
      if (!acc[account]) acc[account] = { debit: 0, credit: 0 };
      acc[account].debit += Number(entry.debit);
      acc[account].credit += Number(entry.credit);
      return acc;
    },
    {}
  );
  // Balances used across Finance always cover ALL journal entries
  const trialBalance: TrialBal = (journalEntries || []).reduce(
    (acc: TrialBal, entry: any) => {
      const account = entry.account as string;
      if (!acc[account]) acc[account] = { debit: 0, credit: 0 };
      acc[account].debit += Number(entry.debit);
      acc[account].credit += Number(entry.credit);
      return acc;
    },
    {}
  );

  // Convenience helpers
  const getBalance = (account: string) => {
    const b = trialBalance[account] || { debit: 0, credit: 0 };
    const meta = getMeta(account);
    if (!meta) return b.debit - b.credit;
    return meta.normal === "Dr" ? b.debit - b.credit : b.credit - b.debit;
  };

  /* ─── Club-defined GL accounts ─── */
  const { data: customAccounts = [] } = useClubGLAccounts(clubId);
  const customBalances: Record<string, BalEntry> = (journalEntries || []).reduce(
    (acc: Record<string, BalEntry>, entry: any) => {
      const id = entry.custom_account_id as string | null;
      if (!id) return acc;
      if (!acc[id]) acc[id] = { debit: 0, credit: 0 };
      acc[id].debit += Number(entry.debit);
      acc[id].credit += Number(entry.credit);
      return acc;
    },
    {}
  );
  const getCustomBalance = (id: string) => {
    const b = customBalances[id] || { debit: 0, credit: 0 };
    const acc = customAccounts.find((a) => a.id === id);
    const normalDr = !acc || acc.category === "Asset" || acc.category === "Expense";
    return normalDr ? b.debit - b.credit : b.credit - b.debit;
  };
  const txAccountGroups = transactionAccountGroups(txDirection, CHART_OF_ACCOUNTS, customAccounts.filter((a) => a.is_active));
  const ledgerAccounts: LedgerAccountMeta[] = [
    ...ALL_ACCOUNTS.map(a => ({ key: a as string, label: CHART_OF_ACCOUNTS[a].label, category: CHART_OF_ACCOUNTS[a].category as string, normal: CHART_OF_ACCOUNTS[a].normal })),
    ...customAccounts.map((a: any) => ({ key: CUSTOM_PREFIX + a.id, label: a.name as string, category: a.category as string, normal: (a.category === "Asset" || a.category === "Expense" ? "Dr" : "Cr") as "Dr" | "Cr" })),
  ];
  const getAccountLabel = (value: string) => {
    if (value?.startsWith("custom:")) {
      return customAccounts.find((a) => a.id === value.slice(7))?.name || "Club account";
    }
    return getLabel(value);
  };


  const fyEndMonth = Number((club as any)?.financial_year_end_month || 2);
  const [glPreset, setGlPreset] = useState<string>("all");
  const [glFrom, setGlFrom] = useState<string>("");
  const [glTo, setGlTo] = useState<string>("");
  const applyGlPreset = (p: string) => {
    setGlPreset(p);
    const now = new Date();
    const f = (d: Date) => format(d, "yyyy-MM-dd");
    if (p === "all") { setGlFrom(""); setGlTo(""); }
    else if (p === "this_fy") { const r = thisFinancialYear(fyEndMonth, now); setGlFrom(r.from); setGlTo(r.to); }
    else if (p === "prev_fy") { const r = previousFinancialYear(fyEndMonth, now); setGlFrom(r.from); setGlTo(r.to); }
    else if (p === "this_month") { setGlFrom(f(new Date(now.getFullYear(), now.getMonth(), 1))); setGlTo(f(new Date(now.getFullYear(), now.getMonth() + 1, 0))); }
    else if (p === "last_month") { setGlFrom(f(new Date(now.getFullYear(), now.getMonth() - 1, 1))); setGlTo(f(new Date(now.getFullYear(), now.getMonth(), 0))); }
  };
  const glShown: any[] = applyAuditView(ledgerRows, auditView).filter((e: any) => {
    const d = format(new Date(e.created_at), "yyyy-MM-dd");
    if (glFrom && d < glFrom) return false;
    if (glTo && d > glTo) return false;
    const q = journalSearch.trim().toLowerCase();
    if (!q) return true;
    const memberName = e.club_member_id ? getMemberName(e.club_member_id) : "";
    const parts = [e.description, getAccountLabel(e.custom_account_id ? `custom:${e.custom_account_id}` : e.account), e.account, memberName,
      format(new Date(e.created_at), "dd MMM yyyy HH:mm"), auditLabel(e.audit, auditWhen),
      Number(e.debit || 0) > 0 ? Number(e.debit).toFixed(2) : "", Number(e.credit || 0) > 0 ? Number(e.credit).toFixed(2) : ""];
    return parts.some(p => String(p || "").toLowerCase().includes(q));
  });
  const exportGl = (kind: "csv" | "print") => {
    const rows = glShown.map((e: any) => [
      format(new Date(e.created_at), "yyyy-MM-dd HH:mm"),
      String(e.description || ""),
      getAccountLabel(e.custom_account_id ? `custom:${e.custom_account_id}` : e.account),
      e.club_member_id ? getMemberName(e.club_member_id) : "",
      Number(e.debit || 0).toFixed(2), Number(e.credit || 0).toFixed(2),
      auditLabel(e.audit, auditWhen),
    ]);
    // Deleted lines are listed for the audit trail but never counted.
    const totD = countable(glShown).reduce((s, e: any) => s + Number(e.debit || 0), 0);
    const totC = countable(glShown).reduce((s, e: any) => s + Number(e.credit || 0), 0);
    const period = glFrom || glTo ? `${glFrom || "start"} to ${glTo || "today"}` : "All dates";
    const head = ["Date", "Description", "Account", "Member", "Debit", "Credit", "Audit"];
    if (kind === "csv") {
      const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      const csv = [head, ...rows, ["", "Total (excl. deleted)", "", "", totD.toFixed(2), totC.toFixed(2), ""]].map(r => r.map(esc).join(",")).join("\n");
      const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = `gl-entries-${glFrom || "all"}-${glTo || "today"}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      return;
    }
    const h = (v: string) => v.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<html><head><title>General Ledger</title><style>body{font-family:Arial,sans-serif;font-size:11px;color:#000}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ccc;padding:4px;text-align:left}td.n,th.n{text-align:right}tfoot td{font-weight:bold;border-top:2px solid #000}tr.del td{text-decoration:line-through;color:#900}tr.del td:last-child{text-decoration:none}@page{size:A4 landscape;margin:12mm}</style></head><body><h2>${h(club?.name || "")} — General Ledger</h2><p>${h(period)} · ${rows.length} entries</p><table><thead><tr>${head.map((x, i) => `<th class="${i > 3 && i < 6 ? "n" : ""}">${x}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr class="${r[6].startsWith("Deleted") ? "del" : ""}">${r.map((x, i) => `<td class="${i > 3 && i < 6 ? "n" : ""}">${h(x)}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr><td></td><td>Total (excl. deleted)</td><td></td><td></td><td class="n">${totD.toFixed(2)}</td><td class="n">${totC.toFixed(2)}</td><td></td></tr></tfoot></table><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  const summaryCurrentFy = thisFinancialYear(fyEndMonth);
  const summaryPreviousFy = previousFinancialYear(fyEndMonth);
  const currentIncomeExpenses = incomeExpenseTotals(journalEntries || [], CHART_OF_ACCOUNTS, summaryCurrentFy);
  const previousIncomeExpenses = incomeExpenseTotals(journalEntries || [], CHART_OF_ACCOUNTS, summaryPreviousFy);
  /* Bank and Cash start from the real balance the Treasurer entered for the last
   * financial year-end, when there is one; every ledger report keeps the ledger figure. */
  const yearEndBalances = useYearEndBalances(clubId);
  const [yearEndEdit, setYearEndEdit] = useState<{ account: YearEndAccount; yearEnd: string } | null>(null);
  const moneyBalance = (account: string) =>
    account === "bank_current" || account === "cash"
      ? carriedBalance(journalEntries || [], account, yearEndBalances).balance
      : getBalance(account);
  const bankBalance = moneyBalance("bank_current");
  const cashBalance = moneyBalance("cash");

  /* By-account view: the chosen account inside the chosen period. For a bank or cash
   * account the Treasurer's check also splits the list into Not reconciled and
   * Reconciled, so nothing is counted as verified before somebody has looked at it. */
  const isMoneyAccount = moneyAccountOf(accountFilter);
  const filteredEntries = filterAccountTransactions(journalEntries || [], {
    account: accountFilter,
    from: acctPeriod.from,
    to: acctPeriod.to,
    reconciledRefs: isMoneyAccount ? new Set(reconByRef.keys()) : undefined,
    showReconciled: reconTab === "reconciled",
  });
  /* Bank list: payments inside a confirmed gateway payout are folded under that payout. */
  const { foldedRefs: payoutFoldedRefs } = useGatewayPayouts(clubId);
  const showPayouts = accountFilter === "bank_current";
  const listEntries = showPayouts
    ? filteredEntries.filter((e: any) => !payoutFoldedRefs.has(String(e.journal_ref || "")))
    : filteredEntries;
  const foldedCount = filteredEntries.length - listEntries.length;
  const reviewPayoutReconciliation = (refs: string[], reconciled: boolean) => {
    const wanted = new Set(refs);
    const entries = (journalEntries || []).filter((e: any) => e.account === "bank_current" && wanted.has(String(e.journal_ref || "")));
    if (!entries.length) return toast.error("This payout's entries are not loaded yet");
    setReconcileSelection({ entries, reconciled });
  };
  const contraAccountKeysByEntry = useMemo(
    () => buildContraAccountKeys(journalEntries || []),
    [journalEntries],
  );

  const linkedTxId = (() => { try { return new URLSearchParams(window.location.search).get("tx"); } catch { return null; } })();

  /* ─── Confirm / reject EFT payment ───
   * One server call (finance_decide_member_transaction) checks the club-scoped
   * Club Finance permission, locks the row and only acts while it is still
   * pending — a second tap or second device can never post it twice. */
  const decidePayment = async (txId: string, approve: boolean) => {
    if (!canChange) return toast.error("Financial access is view-only");
    try {
      const { data, error } = await (sbClient as any).rpc("finance_decide_member_transaction", {
        _tx_id: txId, _approve: approve,
      });
      if (error) throw error;
      if (data?.ok === false) {
        toast.info(`This payment was already ${data.already === "confirmed" ? "approved" : data.already}.`);
      } else {
        toast.success(approve ? "Payment confirmed & recorded as income" : "Payment rejected");
      }
      queryClient.invalidateQueries({ queryKey: ["pending-member-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["pending-eft-approval-count"] });
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    } catch (err: any) {
      toast.error(err.message || (approve ? "Failed to confirm" : "Failed to reject"));
    }
  };
  const handleConfirmPayment = (txId: string) => decidePayment(txId, true);
  const handleRejectPayment = (txId: string) => decidePayment(txId, false);

  /* ─── Manual transaction entry ─── */
  const handleRecordTransaction = async () => {
    if (!canChange) return toast.error("Financial access is view-only");
    const amount = parseFloat(txAmount);
    if (!amount || amount <= 0) { toast.error("Enter a valid amount"); return; }
    const memberLinked = !!(txMemberId && txMemberId !== "__none__");
    // When a member is linked on an income transaction, force Accounts Receivable
    // (debtors) so the payment settles their outstanding bill instead of double-
    // counting income.
    const selectedTxAccount = (txDirection === "income" && memberLinked) ? "debtors" : txAccount;
    if (!selectedTxAccount) { toast.error("Select an account"); return; }
    if (!txDescription.trim()) { toast.error("Enter a description"); return; }

    // Club-defined accounts post to their standard roll-up account and carry
    // the custom account id so they report separately in the chart of accounts.
    const customId = selectedTxAccount.startsWith("custom:") ? selectedTxAccount.slice(7) : null;
    const customMeta = customId ? customAccounts.find((a) => a.id === customId) : null;
    if (customId && !customMeta) { toast.error("Select an account"); return; }
    const effectiveTxAccount = customMeta
      ? (customMeta.base_account ?? STANDALONE_FALLBACK_ACCOUNT[customMeta.category])
      : selectedTxAccount;

    // Determine the money account based on payment method
    const moneyAccount = txMethod === "cash" ? "cash" : "bank_current";

    // Same amount, same day, same bank/cash account already in the books? Warn once;
    // a second click on the unchanged entry records it anyway.
    const dupSig = `${txDirection}|${moneyAccount}|${amount.toFixed(2)}|${txDate}`;
    if (txDup?.sig !== dupSig) {
      const hits = findPossibleDuplicates(journalEntries || [], { moneyAccount, direction: txDirection, amount, date: txDate });
      if (hits.length) {
        setTxDup({ sig: dupSig, lines: hits.slice(0, 3).map((h) => ({ description: String(h.description || "No description") })) });
        return;
      }
    }

    // Income: Debit money account, Credit the selected income account
    // Expense: Debit the selected expense account, Credit money account
    const debitAccount = txDirection === "income" ? moneyAccount : effectiveTxAccount;
    const creditAccount = txDirection === "income" ? effectiveTxAccount : moneyAccount;

    setTxSubmitting(true);
    try {
      const memberId = (txMemberId && txMemberId !== "__none__") ? txMemberId : null;
      const desc = txDescription.trim();
      // Money received from a chosen member settles their account (fees were
      // income when raised), so it must credit debtors to reach their statement.
      const memberReceipt = txDirection === "income" && !!memberId;
      const lines: any[] = [
        { account: debitAccount, debit: amount, description: desc, member_id: memberId, custom_account_id: txDirection === "income" ? null : customId },
        { account: memberReceipt ? "debtors" : creditAccount, credit: amount, description: desc, member_id: memberId, custom_account_id: txDirection === "income" && !memberReceipt ? customId : null },
      ];

      const refs: string[] = [await postJournal(clubId, lines, { description: desc })];

      // Auto-charge 3.5% gateway fee for card payments
      if (txMethod === "card" && amount > 0) {
        const gatewayFee = Math.round(amount * GATEWAY_FEE_RATE * 100) / 100;
        refs.push(await postJournal(clubId, [
          { account: "gateway_fees", debit: gatewayFee, description: `Gateway fee (${gatewayPctLabel}) on card payment: ${desc}` },
          { account: "bank_current", credit: gatewayFee, description: `Gateway fee (${gatewayPctLabel}) on card payment: ${desc}` },
        ]));
      }

      // Apply the chosen transaction date (post_journal always stamps today).
      if (txDate && txDate !== format(new Date(), "yyyy-MM-dd")) {
        for (const ref of refs) {
          const { error: dErr } = await (sbClient as any).rpc("set_journal_entry_date", { _club_id: clubId, _ref: ref, _date: txDate });
          if (dErr) toast.error(`Recorded, but date could not be set: ${dErr.message}`);
        }
      }

      if (txProof) {
        try {
          const { data: auth } = await sbClient.auth.getUser();
          const safe = txProof.name.replace(/[^\w.\-]+/g, "_").slice(-80);
          const path = `${clubId}/${refs[0]}/${Date.now()}-${safe}`;
          const { error: upErr } = await sbClient.storage.from("finance-proofs").upload(path, txProof, { contentType: txProof.type || undefined });
          if (upErr) throw upErr;
          const { error: aErr } = await (sbClient as any).from("club_journal_attachments").insert({
            club_id: clubId, journal_ref: refs[0], storage_path: path, file_name: txProof.name, uploaded_by: auth.user?.id,
          });
          if (aErr) throw aErr;
        } catch (pErr: any) {
          toast.error(`Recorded, but the proof document could not be saved: ${pErr.message}`);
        }
        setTxProof(null);
      }

      if (txRecurring) {
        const { error: recErr } = await (sbClient as any).from("club_recurring_transactions").insert({
          club_id: clubId, direction: txDirection, account: effectiveTxAccount, custom_account_id: customId,
          method: txMethod, amount, description: desc, member_id: memberId, frequency: txFrequency,
          next_due: nextDueDate(txDate, txFrequency), gateway_fee_rate: txMethod === "card" ? GATEWAY_FEE_RATE : 0,
        });
        if (recErr) toast.error(`Recorded, but repeat could not be saved: ${recErr.message}`);
        else toast.success(`Recorded. Next ${FREQUENCY_LABEL[txFrequency].toLowerCase()} occurrence on ${nextDueDate(txDate, txFrequency)} will wait for finance approval.`);
      } else toast.success("Transaction recorded");
      setTxRecurring(false);
      setTxDup(null);
      setTxOpen(false);
      setTxDescription("");
      setTxAmount("");
      setTxAccount("");
      setTxMemberId("");
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to record");
    } finally {
      setTxSubmitting(false);
    }
  };

  /* ─── Fee billing or balance-sheet-only outstanding adjustment ─── */
  const handleBillMember = async () => {
    if (!canChange) return toast.error("Financial access is view-only");
    if (billBusyRef.current) return;
    const amount = parseFloat(billAmount);
    if (!billMemberId) return toast.error("Select a member");
    if (!Number.isFinite(amount) || amount <= 0) return toast.error("Enter a valid amount");
    if (!billLabel.trim()) return toast.error("Enter a description");
    billBusyRef.current = true;
    setBillSubmitting(true);
    try {
      if (billOutstanding) {
        const signature = JSON.stringify([clubId, billMemberId, billAmount, billLabel.trim(), billDate, billFeeTypeKey]);
        if (billRequestRef.current?.signature !== signature) {
          billRequestRef.current = { signature, id: crypto.randomUUID() };
        }
        await postMemberCorrection({
          clubId, memberId: billMemberId, amount: billAmount, direction: correctionDown ? "down" : "up",
          description: billLabel, date: billDate, requestId: billRequestRef.current.id,
        });
        billRequestRef.current = null;
      } else {
      const { error } = await rpcExt("admin_bill_member_fee", {
        _club_member_id: billMemberId,
        _amount: amount,
        _fee_label: billLabel.trim(),
        _income_account: billIncome,
        _fee_type: "club",
        _date: new Date(billDate).toISOString(),
      });
      if (error) throw error;
      }
      toast.success(billOutstanding ? (correctionDown ? "Correction down posted" : "Correction up posted") : "Member billed");
      setBillOpen(false);
      setBillAmount(""); setBillLabel("");
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
      queryClient.invalidateQueries({ queryKey: ["member-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["member-account-balance"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to bill member");
    } finally {
      billBusyRef.current = false;
      setBillSubmitting(false);
    }
  };

  /* ─── Per-row Delete / Reverse a journal group (both legs together) ─── */
  const journalRefSummary = (ref: string): string => {
    const legs = (journalEntries || []).filter((e: any) => e.journal_ref === ref);
    if (legs.length === 0) return "";
    return legs.map((l: any) =>
      `${Number(l.debit) > 0 ? "Dr" : "Cr"} ${getLabel(l.account)} ${money(Number(l.debit) || Number(l.credit))}`
    ).join("  ·  ");
  };

  const confirmRowAction = async () => {
    if (!canChange) return toast.error("Financial access is view-only");
    if (!rowAction) return;
    setRowActionBusy(true);
    try {
      const fn = rowAction.mode === "delete" ? "admin_delete_journal_group" : "admin_reverse_journal_group";
      const { error } = await rpcExt(fn, { _journal_ref: rowAction.ref, _note: null });
      if (error) throw error;
      toast.success(rowAction.mode === "delete" ? "Entry deleted" : "Reversal posted");
      setRowAction(null);
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    } finally {
      setRowActionBusy(false);
    }
  };

  /* ─── Treasurer: re-allocate a bank entry to a different ledger account ───
   * The bank amount, date and description stay untouched; only the other side of the
   * entry moves. The server re-checks the club Finance permission, locks the group and
   * records who changed it, from what, to what. */
  const reclassGroups = useMemo(() => {
    const cats = ["Income", "Expense", "Asset", "Liability"] as const;
    return [
      ...cats.map(cat => ({
        heading: cat,
        options: ALL_ACCOUNTS
          .filter(a => CHART_OF_ACCOUNTS[a].category === cat && !MONEY_ACCOUNTS.includes(a as string))
          .sort((a, b) => compareLabel(CHART_OF_ACCOUNTS[a].label, CHART_OF_ACCOUNTS[b].label))
          .map(a => ({ value: a as string, label: CHART_OF_ACCOUNTS[a].label })),
      })),
      {
        heading: "Club accounts",
        options: customAccounts.filter((a: any) => a.is_active).map((a: any) => ({ value: `custom:${a.id}`, label: a.name as string })),
      },
    ];
  }, [customAccounts]);

  const openReclass = (entry: any) => {
    const contraKeys = contraAccountKeysByEntry.get(String(entry.id)) || [];
    setReclassEntry(entry);
    setReclassAccount(contraKeys[0] || "");
    setReclassNote("");
  };

  const submitReclass = async () => {
    if (!canChange) return toast.error("Financial access is view-only");
    if (!reclassEntry || !reclassAccount) return toast.error("Choose an account");
    setReclassBusy(true);
    try {
      const customId = reclassAccount.startsWith("custom:") ? reclassAccount.slice(7) : null;
      const { error } = await rpcExt("admin_reclassify_bank_contra", {
        _journal_ref: reclassEntry.journal_ref,
        _account: customId ? null : reclassAccount,
        _custom_account_id: customId,
        _note: reclassNote.trim() || null,
      });
      if (error) throw error;
      toast.success("Allocation changed");
      setReclassEntry(null);
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["club-bank-txns-existing"] });
    } catch (err: any) {
      toast.error(err.message || "Could not change the allocation");
    } finally {
      setReclassBusy(false);
    }
  };

  /* Treasurer check: records who verified this bank entry and when. */
  const setReconciled = async (entry: any, reconciled: boolean) => {
    if (!canChange) return toast.error("Financial access is view-only");
    try {
      const { error } = await rpcExt("admin_set_journal_reconciliation", {
        _journal_ref: entry.journal_ref,
        _reconciled: reconciled,
        _note: null,
      });
      if (error) throw error;
      toast.success(reconciled ? "Marked reconciled" : "Reconciliation removed");
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries", clubId, "reconciliations"] });
    } catch (err: any) {
      toast.error(err.message || "Could not update the reconciliation");
    }
  };

  /* Select all is only a reviewed batch over the currently filtered reconciliation tab. */
  const confirmReconcileSelection = async () => {
    if (!canChange) return toast.error("Financial access is view-only");
    const selection = reconcileSelection;
    const refs = reconciliationRefs(selection?.entries || []);
    if (!selection || !refs.length) return toast.error("No transactions selected");
    if (selection.entries.some((entry) => !String(entry.journal_ref || "").trim())) {
      return toast.error("Some selected transactions have no journal reference and cannot be changed in a batch");
    }
    setReconcileBusy(true);
    let completed = 0;
    const action = selection.reconciled ? "reconciled" : "unreconciled";
    try {
      for (const journalRef of refs) {
        const { error } = await rpcExt("admin_set_journal_reconciliation", {
          _journal_ref: journalRef,
          _reconciled: selection.reconciled,
          _note: null,
        });
        if (error) throw error;
        completed += 1;
      }
      const selectedCount = selection.entries.length;
      toast.success(`${selectedCount} transaction${selectedCount === 1 ? "" : "s"} marked ${action}`);
      setReconcileSelection(null);
    } catch (err: any) {
      toast.error(completed > 0
        ? `Some selected transactions were marked ${action}. Please review the remaining entries.`
        : err.message || `Could not mark the selected transactions ${action}`);
    } finally {
      setReconcileBusy(false);
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries", clubId, "reconciliations"] });
    }
  };

  /* Audit flag under a row: who deleted / reversed / edited it and when */
  const AuditNote = ({ entry }: { entry: AuditedEntry }) => {
    const a = entry.audit;
    if (!a) return null;
    const tone = a.status === "deleted" ? "text-destructive" : a.status === "edited" ? "text-muted-foreground" : "text-amber-600";
    return (
      <p className={cn("text-[10px] font-semibold leading-snug whitespace-normal", tone)}>
        {auditLabel(a, auditWhen)}
        {a.status === "edited" && (Number(a.was.debit) !== Number(entry.debit) || Number(a.was.credit) !== Number(entry.credit)) && (
          <span className="font-normal"> (was {money(Number(a.was.debit) || Number(a.was.credit))})</span>
        )}
      </p>
    );
  };

  /* Action menu reused on journal & statement rows */
  const RowActionMenu = ({ entry }: { entry: any }) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0">
          <MoreHorizontal className="w-3.5 h-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
          disabled={!canReverse} onClick={() => setRowAction({ ref: entry.journal_ref, mode: "reverse", summary: journalRefSummary(entry.journal_ref) })}
        >
          <Undo2 className="w-3.5 h-3.5 mr-2" /> Reverse entry
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openJournalProof(entry.journal_ref)}>
          <FileText className="w-3.5 h-3.5 mr-2" /> View proof document
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          disabled={!canReverse} onClick={() => setRowAction({ ref: entry.journal_ref, mode: "delete", summary: journalRefSummary(entry.journal_ref) })}
        >
          <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete entry
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );



  /* ─── Accounts grouped by category for Chart of Accounts display ─── */
  const accountsByCategory = (["Asset", "Liability", "Income", "Expense"] as const).map(cat => ({
    category: cat,
    accounts: ALL_ACCOUNTS.filter(a => CHART_OF_ACCOUNTS[a].category === cat),
  }));

  const categoryColor: Record<string, string> = {
    Asset: "text-blue-600",
    Liability: "text-amber-600",
    Income: "text-green-600",
    Expense: "text-destructive",
  };

  /**
   * Resync the GL from the current paid/unpaid state of every member fee.
   * Wipes prior auto-generated fee entries (rows with a fee_payment_id) and
   * rebuilds them using the same gross-up rules as MembersTab.
   */
  const handleResyncFeesGL = async () => {
    if (!confirm("Recalculate the general ledger from the current state of all member fees? Manual transactions are preserved.")) return;
    try {
      const { data: clubMemberRows, error: cmErr } = await fromExt("club_members")
        .select("id")
        .eq("club_id", clubId);
      if (cmErr) throw cmErr;
      const memberIds = (clubMemberRows || []).map((r: any) => r.id);
      if (memberIds.length === 0) {
        toast.info("No members found for this club");
        return;
      }
      const { data: fees, error: feeErr } = await fromExt("club_member_fee_payments")
        .select("id, club_member_id, fee_type, fee_label, amount, paid")
        .in("club_member_id", memberIds);
      if (feeErr) throw feeErr;

      const { error: delErr } = await fromExt("club_journal_entries")
        .delete()
        .eq("club_id", clubId)
        .not("fee_payment_id", "is", null);
      if (delErr) throw delErr;

      const accountsForFee = (feeType: string) => {
        switch (feeType) {
          case "club":
          case "membership":            return { side: "receivable" as const, income: "membership_income" };
          case "association":
          case "league_affiliation":    return { side: "receivable" as const, income: "league_fees_income" };
          case "national":
          case "national_body":         return { side: "receivable" as const, income: "national_body_income" };
          case "club_payable_assoc":    return { side: "payable" as const, expense: "association_payable" };
          case "club_payable_national": return { side: "payable" as const, expense: "association_payable" };
          default:                      return { side: "receivable" as const, income: "fee_income" };
        }
      };

      const memberName = (id: string) => {
        const m = (members as any[] | undefined)?.find(mm => mm.id === id);
        return m?.name || m?.profiles?.name || "Member";
      };

      let posted = 0;
      for (const f of fees || []) {
        if (!f.amount || f.amount <= 0) continue;
        const acct = accountsForFee(f.fee_type);
        const desc = `${f.paid ? "Fee paid" : "Fee accrued"}: ${f.fee_label} — ${memberName(f.club_member_id)}`;
        const meta = { description: desc, member_id: f.club_member_id, payment_id: f.id };
        if (acct.side === "receivable") {
          const debit = f.paid ? "bank_current" : "debtors";
          await postJournal(clubId, [
            { account: debit, debit: f.amount, ...meta },
            { account: acct.income!, credit: f.amount, ...meta },
          ]);
        } else {
          const credit = f.paid ? "bank_current" : "creditors";
          await postJournal(clubId, [
            { account: acct.expense!, debit: f.amount, ...meta },
            { account: credit, credit: f.amount, ...meta },
          ]);
        }
        posted += 2;
      }

      toast.success(`Resynced ${(fees || []).length} fees → ${posted} ledger entries`);
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });
    } catch (e: any) {
      toast.error(e.message || "Resync failed");
    }
  };

  /* ─── Reset all club finances (clean-slate onboarding) ─── */
  const handleResetFinances = async () => {
    if (resetConfirmText.trim() !== "RESET") {
      toast.error('Type RESET to confirm');
      return;
    }
    setResetSubmitting(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data, error } = await (supabase as any).rpc("reset_club_finances", { p_club_id: clubId });
      if (error) throw error;
      const r = (data || {}) as any;
      toast.success(
        `Finances reset · ${r.journal_entries_deleted ?? 0} GL entries, ${r.transactions_deleted ?? 0} payments, ${r.fee_payments_deleted ?? 0} fee rows removed`
      );
      setResetOpen(false);
      setResetConfirmText("");
      queryClient.invalidateQueries({ queryKey: ["club-journal-entries"] });
      queryClient.invalidateQueries({ queryKey: ["pending-member-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["pending-eft-approval-count"] });
      queryClient.invalidateQueries({ queryKey: ["club-member-fee-payments"] });
      queryClient.invalidateQueries({ queryKey: ["income-statement"] });
    } catch (e: any) {
      toast.error(e.message || "Reset failed");
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <div className={statementOnly ? undefined : "space-y-6 mt-4"}>
      {/* Summary Cards */}
      {!statementOnly && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 text-center">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Total Income</p>
          <p className="mt-1 text-[10px] text-muted-foreground" title={`${summaryCurrentFy.from} to ${summaryCurrentFy.to}`}>This financial year</p>
          <p className="text-xl font-bold tabular-nums text-green-600">
            {money(currentIncomeExpenses.income)}
          </p>
          <div className="mt-2 border-t pt-2">
            <p className="text-[10px] text-muted-foreground" title={`${summaryPreviousFy.from} to ${summaryPreviousFy.to}`}>Previous financial year</p>
            <p className="text-sm font-semibold tabular-nums text-muted-foreground">{money(previousIncomeExpenses.income)}</p>
          </div>
        </Card>
        <Card className="p-4 text-center">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Total Expenses</p>
          <p className="mt-1 text-[10px] text-muted-foreground" title={`${summaryCurrentFy.from} to ${summaryCurrentFy.to}`}>This financial year</p>
          <p className={cn("text-xl font-bold tabular-nums", currentIncomeExpenses.expenses > 0 ? "text-destructive" : "text-muted-foreground")}>
            {money(currentIncomeExpenses.expenses)}
          </p>
          <div className="mt-2 border-t pt-2">
            <p className="text-[10px] text-muted-foreground" title={`${summaryPreviousFy.from} to ${summaryPreviousFy.to}`}>Previous financial year</p>
            <p className="text-sm font-semibold tabular-nums text-muted-foreground">{money(previousIncomeExpenses.expenses)}</p>
          </div>
        </Card>
        <Card className="p-4 text-center">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Bank</p>
          <p className={cn("text-xl font-bold tabular-nums", bankBalance >= 0 ? "text-green-600" : "text-destructive")}>
            {money(bankBalance)}
          </p>
          <p className="text-[10px] text-muted-foreground">Current account</p>
          <YearEndBalanceNote account="bank_current" entries={journalEntries || []} saved={yearEndBalances} fyEndMonth={fyEndMonth}
            money={money} canChange={canChange} onEnter={(account, yearEnd) => setYearEndEdit({ account, yearEnd })} />
        </Card>
        <Card className="p-4 text-center">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Cash</p>
          <p className={cn("text-xl font-bold tabular-nums", cashBalance >= 0 ? "text-green-600" : "text-destructive")}>
            {money(cashBalance)}
          </p>
          <p className="text-[10px] text-muted-foreground">Cash on hand</p>
          <YearEndBalanceNote account="cash" entries={journalEntries || []} saved={yearEndBalances} fyEndMonth={fyEndMonth}
            money={money} canChange={canChange} onEnter={(account, yearEnd) => setYearEndEdit({ account, yearEnd })} />
        </Card>
      </div>}
      <YearEndBalanceDialog clubId={clubId} open={yearEndEdit} onClose={() => setYearEndEdit(null)}
        entries={journalEntries || []} saved={yearEndBalances} fyEndMonth={fyEndMonth} money={money} />

      {/* Banking dialogs — mounted at top level so they can be opened from any view */}
      <BankStatementImportDialog
        open={bankImportOpen}
        onOpenChange={setBankImportOpen}
        clubId={clubId}
        accounts={CHART_OF_ACCOUNTS as any}
      />
      <OpeningBalancesDialog
        open={openingBalancesOpen}
        onOpenChange={setOpeningBalancesOpen}
        clubId={clubId}
        accounts={CHART_OF_ACCOUNTS as any}
      />

      {/* Treasurer: change which ledger account a bank entry is allocated to */}
      <Dialog open={!!reclassEntry} onOpenChange={(v) => { if (!v) setReclassEntry(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Change the allocated account</DialogTitle>
            <DialogDescription>
              The bank amount and date stay exactly as they are. Only the account this entry
              is allocated to changes, and the correction is recorded.
            </DialogDescription>
          </DialogHeader>
          {reclassEntry && (
            <div className="space-y-3">
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                <p className="font-medium truncate">{reclassEntry.description}</p>
                <p className="text-muted-foreground">
                  {format(new Date(reclassEntry.created_at), "dd MMM yyyy")} ·{" "}
                  {money(Number(reclassEntry.debit || 0) || Number(reclassEntry.credit || 0))}
                </p>
              </div>
              <SearchableAccountPicker
                value={reclassAccount}
                onChange={setReclassAccount}
                groups={reclassGroups}
                placeholder="Select the account…"
              />
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Note (optional)</Label>
                <Textarea
                  value={reclassNote}
                  onChange={(e) => setReclassNote(e.target.value)}
                  placeholder="Why is this being re-allocated?"
                  className="text-xs"
                  rows={2}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReclassEntry(null)}>Cancel</Button>
            <Button size="sm" disabled={reclassBusy || !reclassAccount} onClick={submitReclass}>
              {reclassBusy ? "Saving…" : "Save allocation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>



      {/* Treasurer: review every selected transaction before a batch reconciliation change */}
      <Dialog open={reconcileSelection !== null} onOpenChange={(open) => { if (!open && !reconcileBusy) setReconcileSelection(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{reconcileSelection?.reconciled ? "Reconcile selected transactions?" : "Unreconcile selected transactions?"}</DialogTitle>
            <DialogDescription>
              {reconcileSelection && (
                <>All <strong>{reconcileSelection.entries.length}</strong> transactions currently shown are selected. Review the list below before marking every one as {reconcileSelection.reconciled ? "reconciled" : "unreconciled"}.</>
              )}
            </DialogDescription>
          </DialogHeader>
          {reconcileSelection && (
            <>
              <p className="text-xs text-muted-foreground">
                They will move to the <strong>{reconcileSelection.reconciled ? "Reconciled" : "Not reconciled"}</strong> tab. Amounts, dates and contra accounts will not change.
              </p>
              <div className="max-h-[45vh] overflow-y-auto rounded-md border divide-y" data-testid="reconciliation-selection-list">
                {reconcileSelection.entries.map((entry: any) => {
                  const contraKeys = contraAccountKeysByEntry.get(String(entry.id)) || [];
                  const amount = Number(entry.debit || 0) || Number(entry.credit || 0);
                  return (
                    <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs" data-testid="reconciliation-selection-row">
                      <div className="min-w-0">
                        <p className="font-medium break-words">{entry.description || "No description"}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {format(new Date(entry.created_at), "dd MMM yyyy HH:mm")} · {contraKeys.length > 0 ? contraKeys.map(getAccountLabel).join(", ") : "No contra account"}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums">{money(amount)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" disabled={reconcileBusy} onClick={() => setReconcileSelection(null)}>Cancel</Button>
            <Button size="sm" disabled={reconcileBusy || !reconcileSelection?.entries.length} onClick={() => { void confirmReconcileSelection(); }}>
              {reconcileBusy ? "Saving…" : reconcileSelection?.reconciled ? "Confirm & reconcile all" : "Confirm & unreconcile all"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!statementOnly && <FinanceHub
        readOnly={!canChange}
        allow={{ enter: canEnter, bill: canBill, bank: canBank }}
        pendingCount={(pendingTransactions || []).length}
        onStatement={() => setStatementOpen(true)}
        onBalances={(filter) => { setBalancesFilter(filter); setBalancesSearch(""); setBalancesOpen(true); }}
        onBill={() => { setBillMemberId(""); setBillMemberSearch(""); setBillOpen(true); }}
        onEnterTx={() => { setTxMemberSearch(""); setTxMemberId(""); setTxOpen(true); }}
        onJournal={() => setJournalOpen(true)}
        onImportBank={() => setBankImportOpen(true)}
        onLedgerReport={() => setLedgerReportRequest({ account: "all" })}
        onOpeningBalances={() => setOpeningBalancesOpen(true)}
        moneyAccounts={["bank_current", "bank", "cash"]
          .filter((a) => CHART_OF_ACCOUNTS[a as keyof typeof CHART_OF_ACCOUNTS])
          .map((a) => ({ account: a, label: getLabel(a), balance: moneyBalance(a), display: money(moneyBalance(a)) }))}
        onSelectAccount={(a) => setAccountFilter(a)}
        party={party}
      >
        {(view, setView) => (
          <Tabs value={view} onValueChange={setView} className="w-full mt-4">
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <Button size="sm" variant="ghost" onClick={() => setView("")} className="gap-1.5 h-8 -ml-2">
                <ArrowLeft className="w-4 h-4" /> Back to Finance
              </Button>
              <div className="flex items-center gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={() => setStatementOpen(true)} className="gap-1.5 h-8">
                  <BookOpen className="w-3.5 h-3.5" /> {Party} Statement
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" className="gap-1.5 h-8">
                      <Wallet className="w-3.5 h-3.5" /> {Party} Balances
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => { setBalancesFilter("outstanding"); setBalancesSearch(""); setBalancesOpen(true); }}>
                      Outstanding
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setBalancesFilter("credit"); setBalancesSearch(""); setBalancesOpen(true); }}>
                      In Credit (overpaid)
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => { setBalancesFilter("all"); setBalancesSearch(""); setBalancesOpen(true); }}>
                      All {partyPlural}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button disabled={!(canBill || canEnter)} size="sm" onClick={() => { setBillMemberId(""); setBillMemberSearch(""); setBillOpen(true); }} className="gap-1.5 h-8">
                  <Receipt className="w-3.5 h-3.5" /> {party === "member" ? "Record member transaction (non-Bank)" : `Bill ${Party} / Post correction`}
                </Button>
                <Button disabled={!canEnter} size="sm" onClick={() => setJournalOpen(true)} className="gap-1.5 h-8">
                  <BookOpen className="w-3.5 h-3.5" /> Journal Entry
                </Button>
                <Button disabled={!canEnter} size="sm" onClick={() => { setTxMemberSearch(""); setTxMemberId(""); setTxOpen(true); }} className="gap-1.5 h-8">
                  <Plus className="w-3.5 h-3.5" /> Enter Bank Transaction
                </Button>
              </div>
            </div>
            {canApprove && <RecurringPendingPanel clubId={clubId} />}



        <TabsContent value="association-payables">
          {canBill && <AssociationPayablesPanel clubId={clubId} />}
        </TabsContent>

        <TabsContent value="renewals">
          {canBill && <RenewalInvoicesTab clubId={clubId} />}
        </TabsContent>

        <TabsContent value="banking">
          <BankingPanel
            readOnly={!canBank}
            clubId={clubId}
            money={money}
            moneyAccounts={["bank_current", "bank", "cash"]
              .filter((a) => CHART_OF_ACCOUNTS[a as keyof typeof CHART_OF_ACCOUNTS])
              .map((a) => ({ account: a, label: getLabel(a), balance: moneyBalance(a), display: money(moneyBalance(a)) }))}
            onImport={() => setBankImportOpen(true)}
            onOpeningBalances={() => setOpeningBalancesOpen(true)}
            onViewLedger={(a) => { setAccountFilter(a); setView("by-account"); }}
          />
        </TabsContent>

        <TabsContent value="debit-orders">
          {canBill && <DebitOrdersPanel clubId={clubId} />}
        </TabsContent>

        {party === "member" && <TabsContent value="credit-transfers">
          <CreditTransfersPanel clubId={clubId} readOnly={!canChange} money={money} />
        </TabsContent>}

        {party === "member" && <TabsContent value="billing-settings">
          <h2 className="text-base font-semibold">Member Transactions · Settings</h2>
          <MemberCreditControl clubId={clubId} readOnly={!canBill} />
        </TabsContent>}

        <TabsContent value="income">
          <IncomeStatementTab clubId={clubId} clubName={club?.name} accounts={CHART_OF_ACCOUNTS as any} endMonth={Number((club as any)?.financial_year_end_month || 2)} />
        </TabsContent>

        <TabsContent value="afs">
          <AnnualFinancialStatements
            clubId={clubId}
            clubName={club?.name}
            clubAddress={(club as any)?.address}
            logoUrl={(club as any)?.logo_url}
            endMonth={Number((club as any)?.financial_year_end_month || 2)}
            lines={(journalEntries || []) as any}
            accounts={CHART_OF_ACCOUNTS as any}
            customAccounts={customAccounts as any}
            canPrepare={canChange || isChairman}
          />
        </TabsContent>

        <TabsContent value="balance">
          <BalanceSheetTab
            clubName={club?.name}
            endMonth={Number((club as any)?.financial_year_end_month || 2)}
            lines={(journalEntries || []) as any}
            accounts={CHART_OF_ACCOUNTS as any}
            customAccounts={customAccounts as any}
          />
        </TabsContent>

        {/* Journal Tab — all entries, unfiltered */}
        <TabsContent value="journal">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-primary" />
                <h3 className="font-semibold text-sm">All GL Entries</h3>
                <Badge variant="outline" className="text-[10px]">{glShown.length} entries</Badge>
              </div>
              <div className="flex items-center gap-2">
                {false && (
                <Button size="sm" variant="outline" onClick={() => setLedgerReconOpen(true)} className="gap-1.5 h-8">
                  <Wallet className="w-3.5 h-3.5" /> GL vs Member a/c
                </Button>
                )}
                <LedgerReconciliationDialog clubId={clubId} open={ledgerReconOpen} onOpenChange={setLedgerReconOpen} />
                {false && (
                <Button size="sm" variant="outline" onClick={handleResyncFeesGL} className="gap-1.5 h-8">
                  <ListTree className="w-3.5 h-3.5" /> Resync Fees
                </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setView("banking")} className="gap-1.5 h-8">
                  <Landmark className="w-3.5 h-3.5" /> Banking
                </Button>
                {false && (
                <Button size="sm" variant="outline" onClick={() => setResetOpen(true)} className="gap-1.5 h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
                  <AlertTriangle className="w-3.5 h-3.5" /> Reset Finances
                </Button>
                )}

                <Button disabled={!canEnter} size="sm" onClick={() => setJournalOpen(true)} className="gap-1.5 h-8">
                  <BookOpen className="w-3.5 h-3.5" /> Journal Entry
                </Button>
                <Button disabled={!canEnter} size="sm" onClick={() => { setTxMemberSearch(""); setTxMemberId(""); setTxOpen(true); }} className="gap-1.5 h-8">
                  <Plus className="w-3.5 h-3.5" /> Enter Bank Transaction
                </Button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search description, member, account, amount, date…"
                value={journalSearch}
                onChange={e => setJournalSearch(e.target.value)}
                className="h-8 text-xs pl-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={glPreset} onValueChange={v => applyGlPreset(v)}>
                <SelectTrigger className="w-[180px] h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All dates</SelectItem>
                  <SelectItem value="this_fy">This Financial Year</SelectItem>
                  <SelectItem value="prev_fy">Previous Financial Year</SelectItem>
                  <SelectItem value="this_month">This Month</SelectItem>
                  <SelectItem value="last_month">Last Month</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
              <Label className="text-[10px] text-muted-foreground">From</Label>
              <Input type="date" value={glFrom} onChange={e => { setGlFrom(e.target.value); setGlPreset("custom"); }} className="h-8 text-xs w-[140px]" />
              <Label className="text-[10px] text-muted-foreground">To</Label>
              <Input type="date" value={glTo} onChange={e => { setGlTo(e.target.value); setGlPreset("custom"); }} className="h-8 text-xs w-[140px]" />
              <Select value={auditView} onValueChange={v => setAuditView(v as AuditView)}>
                <SelectTrigger className="w-[210px] h-8 text-xs" aria-label="Deleted and reversed entries"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="with_changes">Show deleted &amp; reversed</SelectItem>
                  <SelectItem value="clean">Hide deleted &amp; reversed</SelectItem>
                  <SelectItem value="live_only">Hide deleted only</SelectItem>
                  <SelectItem value="changes_only">Only deleted, reversed &amp; edited</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => exportGl("csv")}><Download className="w-3.5 h-3.5" /> CSV / Excel</Button>
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => exportGl("print")}><FileText className="w-3.5 h-3.5" /> Print / PDF</Button>
              <Button size="sm" className="h-8 gap-1" onClick={() => setLedgerReportRequest({ account: "all", period: { preset: glPreset, from: glFrom, to: glTo } })}><BarChart3 className="w-3.5 h-3.5" /> Account reports</Button>
            </div>

            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : (journalEntries || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No journal entries yet.</p>
            ) : (() => {
              const shown = glShown;
              
              return (
                <div className="overflow-hidden border rounded-lg">
                  <div className="grid grid-cols-[110px_1fr_120px_80px_80px_32px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Date</span>
                    <span>Description</span>
                    <span>Account</span>
                    <span className="text-right">Debit</span>
                    <span className="text-right">Credit</span>
                    <span />
                  </div>
                  <div className="divide-y max-h-[500px] overflow-y-auto">
                    {shown.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-3">No entries match "{journalSearch}".</p>
                    ) : shown.map((entry: any) => (
                      <div key={entry.id} className={cn("grid grid-cols-[110px_1fr_120px_80px_80px_32px] gap-1 px-3 py-2 text-xs items-center", isDeleted(entry) && "bg-destructive/5")}>
                        <div className="text-[11px] tabular-nums text-muted-foreground">
                          <div>{format(new Date(entry.created_at), "dd MMM yyyy")}</div>
                          <div className="text-[10px]">{format(new Date(entry.created_at), "HH:mm")}</div>
                        </div>
                        <div className="min-w-0">
                          <p className={cn("truncate font-medium", isDeleted(entry) && "line-through text-muted-foreground")}>{entry.description}</p>
                          {entry.club_member_id && (
                            <p className="text-[10px] text-muted-foreground truncate">{getMemberName(entry.club_member_id)}</p>
                          )}
                          <AuditNote entry={entry} />
                        </div>
                        <Badge variant="outline" className={cn("text-[10px] w-fit", isDeleted(entry) && "line-through opacity-60")}>
                          {getLabel(entry.account)}
                        </Badge>
                        <span className={cn("text-right tabular-nums", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.debit) > 0 && "text-green-600 font-medium")}>
                          {Number(entry.debit) > 0 ? money(Number(entry.debit)) : ""}
                        </span>
                        <span className={cn("text-right tabular-nums", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.credit) > 0 && "text-destructive font-medium")}>
                          {Number(entry.credit) > 0 ? money(Number(entry.credit)) : ""}
                        </span>
                        {isDeleted(entry) ? <span /> : <RowActionMenu entry={entry} />}
                      </div>
                    ))}
                  </div>

                </div>
              );
            })()}
          </Card>
        </TabsContent>


        {/* By Account Tab — filter dropdown */}
        <TabsContent value="by-account">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <ListTree className="w-4 h-4 text-primary" />
                <h3 className="font-semibold text-sm">Transactions by Account</h3>
              </div>
              <Select value={accountFilter} onValueChange={setAccountFilter}>
                <SelectTrigger className="w-[240px] h-8 text-xs">
                  <SelectValue placeholder="Select an account…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Accounts</SelectItem>
                  {(["Income", "Expense", "Asset", "Liability"] as const).map(cat => {
                    const accts = ALL_ACCOUNTS.filter(a => CHART_OF_ACCOUNTS[a].category === cat).sort((a, b) => compareLabel(CHART_OF_ACCOUNTS[a].label, CHART_OF_ACCOUNTS[b].label));
                    if (accts.length === 0) return null;
                    return (
                      <SelectGroup key={cat}>
                        <SelectLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">{cat}</SelectLabel>
                        {accts.map(a => (
                          <SelectItem key={a} value={a}>{CHART_OF_ACCOUNTS[a].label}</SelectItem>
                        ))}
                      </SelectGroup>
                    );
                  })}

                </SelectContent>
              </Select>
              <PeriodPicker value={acctPeriod} onChange={setAcctPeriod} fyEndMonth={fyEndMonth} />
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setLedgerReportRequest({ account: accountFilter })}><Download className="w-3.5 h-3.5" /> Report / download</Button>
            </div>

            {isMoneyAccount && (
              <div className="flex items-center gap-2 flex-wrap">
                {([["not_reconciled", "Not reconciled"], ["reconciled", "Reconciled"]] as const).map(([key, label]) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={reconTab === key ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => setReconTab(key)}
                  >
                    {label}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={!canChange || listEntries.length === 0 || reconcileBusy}
                  onClick={() => setReconcileSelection({ entries: listEntries, reconciled: reconTab === "not_reconciled" })}
                  title={`Select all ${listEntries.length} transactions shown to ${reconTab === "not_reconciled" ? "reconcile" : "unreconcile"}`}
                >
                  Select all
                </Button>
                <span className="text-[10px] text-muted-foreground">
                  {reconTab === "not_reconciled"
                    ? "Waiting for the Treasurer to check"
                    : "Checked and verified by treasury"}
                </span>
              </div>
            )}

            {showPayouts && (
              <GatewayPayoutsPanel
                clubId={clubId}
                canChange={canChange}
                reconciledRefs={new Set(reconByRef.keys())}
                showReconciled={reconTab === "reconciled"}
                from={acctPeriod.from}
                to={acctPeriod.to}
                onReconcile={reviewPayoutReconciliation}
                accountGroups={reclassGroups}
              />
            )}
            {showPayouts && foldedCount > 0 && (
              <p className="text-[10px] text-muted-foreground">{foldedCount} entries in this list are shown under their gateway payout above.</p>
            )}

            {accountFilter === "all" ? (
              <p className="text-sm text-muted-foreground">Select an account above to view its transactions.</p>
            ) : filteredEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No transactions for <strong>{getLabel(accountFilter)}</strong>.</p>
            ) : (() => {
              const totalDebit = filteredEntries.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
              const totalCredit = filteredEntries.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);
              const cols = isMoneyAccount
                ? "grid-cols-[150px_180px_minmax(0,1fr)_80px_80px]"
                : "grid-cols-[minmax(0,1fr)_180px_80px_80px]";
              return (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Card className="p-2"><p className="text-[10px] text-muted-foreground">Account</p><p className="text-sm font-semibold">{getLabel(accountFilter)}</p></Card>
                    <Card className="p-2"><p className="text-[10px] text-muted-foreground">Total Debit</p><p className="text-sm font-semibold text-green-600 tabular-nums">{money(totalDebit)}</p></Card>
                    <Card className="p-2"><p className="text-[10px] text-muted-foreground">Total Credit</p><p className="text-sm font-semibold text-destructive tabular-nums">{money(totalCredit)}</p></Card>
                  </div>
                  <div className="overflow-x-auto border rounded-lg">
                    <div className={isMoneyAccount ? "min-w-[860px]" : "min-w-[640px]"}>
                      <div className={cn("grid gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground", cols)}>
                        {isMoneyAccount && <span title="Reconciled">REC</span>}
                        <span>Contra account</span>
                        <span>Description</span>
                        <span className="text-right">Debit</span>
                        <span className="text-right">Credit</span>
                      </div>
                      <div className="divide-y max-h-[500px] overflow-y-auto">
                        {listEntries.map((entry: any) => {
                          const contraKeys = contraAccountKeysByEntry.get(String(entry.id)) || [];
                          const recon = reconByRef.get(String(entry.journal_ref || ""));
                          return (
                            <div key={entry.id} className={cn("grid gap-1 px-3 py-2 text-xs items-center", cols)}>
                              {isMoneyAccount && (
                                <div className="flex items-start gap-2 text-[10px]" data-testid="reconciliation-cell">
                                  <Checkbox
                                    checked={!!recon}
                                    disabled={!canChange}
                                    onCheckedChange={(checked) => { void setReconciled(entry, checked === true); }}
                                    aria-label={`Reconciled: ${entry.description}`}
                                    title={canChange ? (recon ? "Remove reconciliation" : "Mark as reconciled") : "Financial access is view-only"}
                                    className="mt-0.5"
                                  />
                                  {recon && (
                                    <div className="min-w-0 leading-tight text-muted-foreground">
                                      <p className="truncate">{recon.actor_name || "—"}</p>
                                      <p>{format(new Date(recon.reconciled_at), "dd MMM yyyy")}</p>
                                    </div>
                                  )}
                                </div>
                              )}
                              <div className="min-w-0 text-[11px]" data-testid="contra-account-cell">
                                <div className="flex items-center gap-1">
                                  <div className="min-w-0 flex-1">
                                    {contraKeys.length > 0 ? contraKeys.map((key) => (
                                      <p key={key} className="truncate" title={getAccountLabel(key)}>{getAccountLabel(key)}</p>
                                    )) : <span className="text-muted-foreground">—</span>}
                                  </div>
                                  {isMoneyAccount && canChange && contraKeys.length === 1 && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 shrink-0"
                                      aria-label={`Edit contra account: ${entry.description}`}
                                      title="Edit contra account"
                                      onClick={() => openReclass(entry)}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-medium">{entry.description}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {format(new Date(entry.created_at), "dd MMM yyyy HH:mm")}
                                  {entry.club_member_id && ` · ${getMemberName(entry.club_member_id)}`}
                                </p>
                              </div>
                              <span className={cn("text-right tabular-nums", Number(entry.debit) > 0 && "text-green-600 font-medium")}>
                                {Number(entry.debit) > 0 ? money(Number(entry.debit)) : ""}
                              </span>
                              <span className={cn("text-right tabular-nums", Number(entry.credit) > 0 && "text-destructive font-medium")}>
                                {Number(entry.credit) > 0 ? money(Number(entry.credit)) : ""}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}
          </Card>
        </TabsContent>



        {/* Pending Payments Tab */}
        <TabsContent value="pending">
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <h3 className="font-semibold text-sm">Pending EFT Payments</h3>
            </div>
            {!pendingLoading && linkedTxId && !(pendingTransactions || []).some((t: any) => t.id === linkedTxId) && (
              <p role="status" className="text-xs rounded-md border border-border bg-muted/40 px-3 py-2">
                The payment from your notification has already been dealt with (or isn't in this club). Nothing more to do.
              </p>
            )}
            {pendingLoading ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : (pendingTransactions || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending payments.</p>
            ) : (
              <div className="space-y-2">
                {(pendingTransactions || []).map((tx: any) => (
                  <div
                    key={tx.id}
                    data-tx-id={tx.id}
                    ref={tx.id === linkedTxId ? (el) => el?.scrollIntoView({ block: "center" }) : undefined}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 border rounded-lg p-3 bg-muted/30 ${tx.id === linkedTxId ? "ring-2 ring-primary" : ""}`}
                  >
                    <div className="space-y-0.5">
                      <div className="font-medium text-sm">{getMemberName(tx.club_member_id)}</div>
                      <div className="text-xs text-muted-foreground">
                        {money(Number(tx.amount))} via {tx.method?.toUpperCase() || "EFT"}
                        {tx.reference && <> · Ref: {tx.reference}</>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {tx.description && <>{tx.description} · </>}
                        {format(new Date(tx.created_at), "dd MMM yyyy HH:mm")}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {tx.proof_url ? (
                        <Button size="sm" variant="outline" onClick={async () => {
                          const { data, error } = await sbClient.storage.from("payment-proofs").createSignedUrl(tx.proof_url, 600);
                          if (error || !data?.signedUrl) { toast.error("Could not open the proof of payment"); return; }
                          window.open(data.signedUrl, "_blank", "noopener,noreferrer");
                        }}>
                          View proof
                        </Button>
                      ) : tx.method === "eft" ? (
                        <span className="self-center text-[11px] text-muted-foreground">No proof uploaded</span>
                      ) : null}
                      <Button disabled={!canApprove} size="sm" variant="outline" onClick={() => handleRejectPayment(tx.id)}>
                        <XCircle className="w-4 h-4 mr-1" /> Reject
                      </Button>
                      <Button disabled={!canApprove} size="sm" onClick={() => handleConfirmPayment(tx.id)}>
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Confirm
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* Trial Balance Tab */}
        <TabsContent value="trial">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-primary" />
                <h3 className="font-semibold text-sm">Trial Balance</h3>
              </div>
              <ReportDownloadMenu
                money={money}
                disabled={isLoading}
                build={() => trialBalanceReport({
                  clubName: club?.name,
                  currencyCode,
                  asAt: tbPeriod.to || format(new Date(), "yyyy-MM-dd"),
                  from: tbPeriod.from || undefined,
                  rows: ALL_ACCOUNTS.filter(a => { const b = periodBalance[a]; return b && (b.debit > 0 || b.credit > 0); })
                    .sort((a, b) => compareLabel(CHART_OF_ACCOUNTS[a].label, CHART_OF_ACCOUNTS[b].label))
                    .map(a => ({ label: CHART_OF_ACCOUNTS[a].label, category: CHART_OF_ACCOUNTS[a].category, debit: periodBalance[a].debit, credit: periodBalance[a].credit })),
                })}
              />
            </div>
            <PeriodPicker value={tbPeriod} onChange={setTbPeriod} fyEndMonth={fyEndMonth} />
            <p className="text-[11px] text-muted-foreground">
              {tbPeriod.from ? "Showing only the movement between the chosen dates." : tbPeriod.to ? "Showing all entries up to the chosen date." : "Showing all entries to date."} Tap an account for its report.
            </p>
            <div className="overflow-hidden border rounded-lg">
              <div className="grid grid-cols-[1fr_80px_90px_90px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <span>Account</span>
                <span>Category</span>
                <span className="text-right">Debit</span>
                <span className="text-right">Credit</span>
              </div>
              {ALL_ACCOUNTS.filter(a => {
                const b = periodBalance[a];
                return b && (b.debit > 0 || b.credit > 0);
              }).sort((a, b) => compareLabel(CHART_OF_ACCOUNTS[a].label, CHART_OF_ACCOUNTS[b].label)).map(account => {
                const bal = periodBalance[account] || { debit: 0, credit: 0 };
                const meta = CHART_OF_ACCOUNTS[account];
                return (
                  <button type="button" key={account} title={`Open the ${meta.label} report`} onClick={() => setLedgerReportRequest({ account, period: tbPeriod })}
                    className="grid w-full grid-cols-[1fr_80px_90px_90px] gap-1 px-3 py-2.5 text-sm items-center text-left border-b last:border-b-0 hover:bg-muted/50">
                    <span className="font-medium text-xs text-primary underline-offset-2 hover:underline">{meta.label}</span>
                    <Badge variant="outline" className={cn("text-[10px] w-fit", categoryColor[meta.category])}>
                      {meta.category}
                    </Badge>
                    <span className="text-right tabular-nums font-medium text-xs">{money(bal.debit)}</span>
                    <span className="text-right tabular-nums font-medium text-xs">{money(bal.credit)}</span>
                  </button>
                );
              })}
              {(() => {
                const totalDebit = Object.values(periodBalance).reduce((s: number, b: any) => s + (b.debit || 0), 0);
                const totalCredit = Object.values(periodBalance).reduce((s: number, b: any) => s + (b.credit || 0), 0);
                return (
                  <div className="grid grid-cols-[1fr_80px_90px_90px] gap-1 px-3 py-2.5 text-sm items-center bg-muted/40 font-bold border-t-2">
                    <span>Total</span>
                    <span />
                    <span className="text-right tabular-nums">{money(totalDebit)}</span>
                    <span className="text-right tabular-nums">{money(totalCredit)}</span>
                  </div>
                );
              })()}
            </div>
            {(() => {
              const totalDebit = Object.values(periodBalance).reduce((s: number, b: any) => s + (b.debit || 0), 0);
              const totalCredit = Object.values(periodBalance).reduce((s: number, b: any) => s + (b.credit || 0), 0);
              return (
                <p className="text-[10px] text-muted-foreground text-center">
                  {totalDebit.toFixed(2) === totalCredit.toFixed(2)
                    ? "✅ Trial balance is in balance"
                    : "⚠️ Trial balance is out of balance"}
                </p>
              );
            })()}
          </Card>
        </TabsContent>

        {/* Chart of Accounts Tab */}
        <TabsContent value="coa">
          <ChartOfAccountsPanel
            clubId={clubId}
            accounts={CHART_OF_ACCOUNTS as any}
            getBalance={getBalance}
            getCustomBalance={getCustomBalance}
            money={money}
            onOpeningBalances={() => setOpeningBalancesOpen(true)}
            onAccountReport={(account) => setLedgerReportRequest({ account })}
          />

        </TabsContent>

          </Tabs>
        )}
      </FinanceHub>}


      <LedgerReportDialog request={ledgerReportRequest} onClose={() => setLedgerReportRequest(null)}
        entries={journalEntries || []} accounts={ledgerAccounts} memberName={getMemberName} money={money}
        clubName={club?.name} currencyCode={currencyCode} fyEndMonth={fyEndMonth} loading={isLoading} />

      <JournalEntryDialog clubId={clubId} open={journalOpen} onOpenChange={setJournalOpen}
        accounts={CHART_OF_ACCOUNTS} customAccounts={customAccounts as any} money={money} />

      {/* Enter Transaction Dialog */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent className="max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0">
            <DialogTitle>Enter Bank Transaction</DialogTitle>
            <DialogDescription>
              Record a payment. The system automatically posts the correct double entry based on your selections. Card payments incur a 3.5% gateway fee.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
            {/* Income or Expense */}
            <div>
              <Label className="text-xs">Transaction Type</Label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <Button
                  type="button"
                  variant={txDirection === "income" ? "default" : "outline"}
                  size="sm"
                  className="text-xs"
                  onClick={() => { setTxDirection("income"); setTxAccount(""); }}
                >
                  💰 Income (Money In)
                </Button>
                <Button
                  type="button"
                  variant={txDirection === "expense" ? "default" : "outline"}
                  size="sm"
                  className="text-xs"
                  onClick={() => { setTxDirection("expense"); setTxAccount(""); }}
                >
                  💸 Expense (Money Out)
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={txDate} onChange={e => setTxDate(e.target.value)} className="h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Paid via</Label>
                <Select value={txMethod} onValueChange={v => setTxMethod(v as any)}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bank">Bank / EFT</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {txMethod === "card" && (
              <div>
                <Label className="text-xs">Card method</Label>
                <Select value={txCardMethod} onValueChange={v => setTxCardMethod(v as CardMethod)}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CARD_METHOD_LABELS) as CardMethod[]).map(m => (
                      <SelectItem key={m} value={m}>
                        {CARD_METHOD_LABELS[m]} ({gatewayFeePercent(club, m)}%)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>

              <Label className="text-xs">Amount ({currencySymbol})</Label>
              <Input type="number" step="0.01" min="0" placeholder="0.00" value={txAmount} onChange={e => setTxAmount(e.target.value)} className="h-9 text-xs" />
              {txMethod === "card" && txAmount && parseFloat(txAmount) > 0 && (
                <p className="text-[10px] text-amber-600 mt-1">
                  + {money(parseFloat(txAmount) * GATEWAY_FEE_RATE)} gateway fee ({gatewayPctLabel}) will be auto-charged
                </p>
              )}
            </div>

            <div>
              <Label className="text-xs">{txDirection === "income" ? "Income or balance sheet account" : "Expense or balance sheet account"}</Label>
              {txDirection === "income" && txMemberId && txMemberId !== "__none__" ? (
                <>
                  <div className="h-9 px-3 flex items-center rounded-md border bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                    Top-up
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    This records a top-up to the member's account
                    (Dr {txMethod === "cash" ? "Cash" : "Current Account"} / Cr Accounts Receivable), not a new membership fee.
                  </p>
                </>
              ) : (
                <SearchableAccountPicker
                  value={txAccount}
                  onChange={setTxAccount}
                  groups={[
                    ...(txDirection === "income"
                      ? [{ options: [{ value: "debtors", label: "Top-up" }] }]
                      : []),
                    {
                      heading: txDirection === "income" ? "Income accounts" : "Expense accounts",
                      options: [
                        ...txAccountGroups.standardPL.map(a => ({ value: a as string, label: CHART_OF_ACCOUNTS[a].label })),
                        ...txAccountGroups.customPL.map(a => ({ value: `custom:${a.id}`, label: a.name })),
                      ],
                    },
                    {
                      heading: "Balance sheet accounts",
                      options: [
                        ...txAccountGroups.standardBS.map(a => ({ value: a as string, label: CHART_OF_ACCOUNTS[a].label })),
                        ...txAccountGroups.customBS.map(a => ({ value: `custom:${a.id}`, label: a.name })),
                      ],
                    },
                  ]}
                />
              )}
              {txAmount && parseFloat(txAmount) > 0 && (txAccount || (txDirection === "income" && txMemberId && txMemberId !== "__none__")) && (
                <div className="mt-2 p-2 rounded bg-muted/60 text-[10px] text-muted-foreground space-y-0.5">
                  <p className="font-semibold text-foreground text-xs">GL Preview:</p>
                  {txDirection === "income" ? (
                    <>
                      <p>• Debit {txMethod === "cash" ? "Cash" : "Current Account"} {money(parseFloat(txAmount))}</p>
                      <p>• Credit {(txMemberId && txMemberId !== "__none__") ? "Accounts Receivable" : getAccountLabel(txAccount)} {money(parseFloat(txAmount))}</p>
                    </>
                  ) : (
                    <>
                      <p>• Debit {getAccountLabel(txAccount)} {money(parseFloat(txAmount))}</p>

                      <p>• Credit {txMethod === "cash" ? "Cash" : "Current Account"} {money(parseFloat(txAmount))}</p>
                    </>
                  )}
                  {txMethod === "card" && (
                    <>
                      <p>• Debit Gateway Fees {money(parseFloat(txAmount) * GATEWAY_FEE_RATE)}</p>
                      <p>• Credit Current Account {money(parseFloat(txAmount) * GATEWAY_FEE_RATE)}</p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs">Description</Label>
              <Textarea placeholder="e.g. Monthly rent payment" value={txDescription} onChange={e => setTxDescription(e.target.value)} className="text-xs min-h-[60px]" />
            </div>

            <div>
              <Label className="text-xs">Member (optional)</Label>
              <div className="relative" ref={txMemberSearchRef}>
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground z-10" />
                <Input
                  placeholder={txMemberId ? getMemberName(txMemberId) : "Type a name to search…"}
                  value={txMemberSearch}
                  onChange={e => { setTxMemberSearch(e.target.value); setTxMemberDropdownOpen(true); }}
                  onFocus={() => setTxMemberDropdownOpen(true)}
                  className="pl-8 h-9 text-xs"
                />
                {txMemberDropdownOpen && (
                  <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-background border rounded-md shadow-lg max-h-52 overflow-y-auto">
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2 text-muted-foreground"
                      onClick={() => {
                        setTxMemberId("__none__");
                        setTxMemberSearch("");
                        setTxMemberDropdownOpen(false);
                      }}
                    >
                      <span className="flex-1">None</span>
                    </button>
                    {(members || [])
                      .slice()
                      .filter((m: any) => {
                        const term = txMemberSearch.toLowerCase();
                        const name = (m.name || m.profiles?.name || "").toLowerCase();
                        const email = (m.email || "").toLowerCase();
                        const num = (m.club_member_number || "").toLowerCase();
                        return !term || name.includes(term) || email.includes(term) || num.includes(term);
                      })
                      .sort((a: any, b: any) => (a.name || a.profiles?.name || "").localeCompare(b.name || b.profiles?.name || ""))
                      .map((m: any) => (
                        <button
                          key={m.id}
                          type="button"
                          className="w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center gap-2"
                          onClick={() => {
                            setTxMemberId(m.id);
                            setTxMemberSearch(m.name || m.profiles?.name || m.email || "");
                            setTxMemberDropdownOpen(false);
                          }}
                        >
                          <span className="flex-1 truncate">
                            {m.name || m.profiles?.name || m.email || "Unnamed"}
                            {m.club_member_number ? ` · ${m.club_member_number}` : ""}
                          </span>
                        </button>
                      ))}
                    {(members || []).filter((m: any) => {
                      const term = txMemberSearch.toLowerCase();
                      const name = (m.name || m.profiles?.name || "").toLowerCase();
                      const email = (m.email || "").toLowerCase();
                      const num = (m.club_member_number || "").toLowerCase();
                      return !term || name.includes(term) || email.includes(term) || num.includes(term);
                    }).length === 0 && (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No members found</div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border rounded-md p-2">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={txRecurring} onChange={e => setTxRecurring(e.target.checked)} />
                Make this a recurring transaction
              </label>
              {txRecurring && (
                <Select value={txFrequency} onValueChange={v => setTxFrequency(v as RecurringFrequency)}>
                  <SelectTrigger className="h-8 w-[130px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FREQUENCY_LABEL) as RecurringFrequency[]).map(f => <SelectItem key={f} value={f}>{FREQUENCY_LABEL[f]}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              {txRecurring && <p className="w-full text-[11px] text-muted-foreground">Next on {nextDueDate(txDate, txFrequency)} — it waits for finance to approve (date and amount can be changed then).</p>}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Proof document (optional)</Label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={txSubmitting} onClick={() => document.getElementById("tx-proof-file")?.click()}>Upload file</Button>
                <Button type="button" variant="outline" size="sm" disabled={txSubmitting} onClick={() => document.getElementById("tx-proof-camera")?.click()}>Take photo / scan</Button>
                {txProof && <Button type="button" variant="ghost" size="sm" disabled={txSubmitting} onClick={() => setTxProof(null)}>Remove</Button>}
              </div>
              <input id="tx-proof-file" type="file" accept="image/*,application/pdf" className="hidden"
                onChange={e => { setTxProof(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <input id="tx-proof-camera" type="file" accept="image/*" capture="environment" className="hidden"
                onChange={e => { setTxProof(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              {txProof && <p className="text-[11px] text-muted-foreground">{txProof.name}</p>}
            </div>
            </div>
            {(() => {
              const amt = parseFloat(txAmount);
              const sig = `${txDirection}|${txMethod === "cash" ? "cash" : "bank_current"}|${Number.isFinite(amt) ? amt.toFixed(2) : ""}|${txDate}`;
              const dupActive = !!txDup && txDup.sig === sig;
              return (
                <>
                  {dupActive && (
                    <div role="alert" className="shrink-0 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs space-y-1">
                      <p className="flex items-center gap-1.5 font-semibold text-destructive">
                        <AlertTriangle className="w-3.5 h-3.5" /> Possible duplicate
                      </p>
                      <p className="text-foreground">
                        R{amt.toFixed(2)} {txDirection === "income" ? "received" : "paid"} on {txDate} is already in the books:
                      </p>
                      <ul className="list-disc pl-4 text-foreground">
                        {txDup!.lines.map((l, i) => <li key={i}>{l.description}</li>)}
                      </ul>
                      <p className="text-muted-foreground">Check the bank statement. If this is a separate payment, click Record anyway.</p>
                    </div>
                  )}
                  <Button className="w-full shrink-0" onClick={handleRecordTransaction} disabled={txSubmitting}>
                    {txSubmitting ? "Recording..." : dupActive ? "Record anyway" : "Record Transaction"}
                  </Button>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      {/* Member Statement Dialog */}
      <Dialog open={statementOpen} onOpenChange={(o) => {
        setStatementOpen(o);
        if (!o) statementOnly?.onClose();
        if (o) queryClient.invalidateQueries({ queryKey: ["club-journal-entries", clubId] });
      }}>

        <DialogContent
          className="w-[calc(100vw-1rem)] max-w-5xl h-[calc(100dvh-1rem)] sm:h-auto sm:min-h-[80vh] sm:max-h-[95vh] flex flex-col p-0"
          onOpenAutoFocus={(e) => { if (statementFromLinkRef.current) { e.preventDefault(); statementFromLinkRef.current = false; } }}
        >
          <DialogHeader className="px-4 pt-5 pb-0 sm:p-6 sm:pb-0 text-left">
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="w-4 h-4" /> {Party} Statement
            </DialogTitle>
            <DialogDescription>Select a member to view their account statement.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col flex-1 min-h-0 px-4 pb-4 pt-3 sm:px-6 sm:pb-6">
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 min-w-[150px]" ref={memberSearchRef}>
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground z-10" />
                <Input
                  placeholder={statementMemberId ? "Change member…" : "Type a name to search…"}
                  value={statementSearch}
                  onChange={e => { setStatementSearch(e.target.value); setMemberDropdownOpen(true); }}
                  onFocus={() => setMemberDropdownOpen(true)}
                  className="pl-8 h-9 text-xs"
                />
                {memberDropdownOpen && (
                  <div className="absolute z-[100] left-0 right-0 top-full mt-1 bg-popover border rounded-md shadow-xl max-h-[50vh] overflow-y-auto overscroll-contain">
                    {(members || [])
                      .slice()
                      .filter((m: any) => {
                        const term = statementSearch.toLowerCase();
                        const name = (m.name || m.profiles?.name || "").toLowerCase();
                        const email = (m.email || "").toLowerCase();
                        const num = (m.club_member_number || "").toLowerCase();
                        return !term || name.includes(term) || email.includes(term) || num.includes(term);
                      })
                      .sort((a: any, b: any) => (a.name || a.profiles?.name || "").localeCompare(b.name || b.profiles?.name || ""))
                      .map((m: any) => (
                        <button
                          key={m.id}
                          type="button"
                          style={{ touchAction: "manipulation" }}
                          className="w-full text-left px-3 py-3 min-h-[44px] text-sm hover:bg-muted active:bg-muted flex items-center gap-2 border-b last:border-b-0"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            setStatementMemberId(m.id);
                            setStatementSearch(m.name || m.profiles?.name || m.email || "");
                            setMemberDropdownOpen(false);
                          }}
                        >
                          <span className="flex-1 truncate">
                            {m.name || m.profiles?.name || m.email || "Unnamed"}
                            {m.club_member_number ? ` · ${m.club_member_number}` : ""}
                          </span>
                        </button>
                      ))}
                    {(members || []).filter((m: any) => {
                      const term = statementSearch.toLowerCase();
                      const name = (m.name || m.profiles?.name || "").toLowerCase();
                      const email = (m.email || "").toLowerCase();
                      const num = (m.club_member_number || "").toLowerCase();
                      return !term || name.includes(term) || email.includes(term) || num.includes(term);
                    }).length === 0 && (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No members found</div>
                    )}
                  </div>
                )}
              </div>
              {statementMemberId && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-9 px-2 shrink-0 text-muted-foreground"
                  onClick={() => { setStatementMemberId(""); setStatementSearch(""); }}
                >
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 shrink-0"
                onClick={() => {
                  setBillMemberId(statementMemberId || "");
                  setBillMemberSearch(statementMemberId ? getMemberName(statementMemberId) : "");
                  setBillOpen(true);
                }}
              >
                <Receipt className="w-3.5 h-3.5" /> Bill {Party} / Post correction
              </Button>
            </div>


            {!statementMemberId ? (
              <p className="text-sm text-muted-foreground mt-3">Select a member to view their statement.</p>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 mt-3 pr-1">
                {party === "member" && <MemberCreditControl clubId={clubId} memberId={statementMemberId} />}
                {(() => {
                  const controlAccountEntries = applyAuditView(ledgerRows, auditView)
                    .filter((e: any) => e.club_member_id === statementMemberId && ["debtors", "member_credits"].includes(e.account));

                  const internalSettlementRefs = new Set(
                    Object.entries(
                      countable(controlAccountEntries).reduce((acc: Record<string, any[]>, e: any) => {
                        const ref = String(e.journal_ref || e.id);
                        acc[ref] = acc[ref] || [];
                        acc[ref].push(e);
                        return acc;
                      }, {})
                    )
                      .filter(([, rows]: any) => {
                        const accounts = new Set(rows.map((r: any) => r.account));
                        const net = rows.reduce((sum: number, r: any) => sum + Number(r.debit || 0) - Number(r.credit || 0), 0);
                        return accounts.has("debtors") && accounts.has("member_credits") && Math.abs(net) < 0.01;
                      })
                      .map(([ref]) => ref)
                  );

                  const directBarEntries = (statementDirectBar || []).map((l) => ({
                    id: l.id,
                    created_at: l.date,
                    description: l.description,
                    debit: l.debit,
                    credit: l.credit,
                    paidLabel: l.paidLabel,
                    directBar: true,
                  }));
                  const memberEntries = [
                    ...controlAccountEntries
                      // Hide internal wallet↔debtors settlement pairs on the unified statement;
                      // they move value between buckets but do not change the member's net balance.
                      .filter((e: any) => !internalSettlementRefs.has(String(e.journal_ref || e.id))),
                    // Bar items paid on the spot: item debits plus one matching payment credit,
                    // netting to zero — shown exactly as on the member's My Account statement.
                    ...directBarEntries,
                  ]
                    .sort((a: any, b: any) => {
                      const t = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
                      if (t !== 0) return t;
                      return String(a.id).localeCompare(String(b.id));
                    });
                  // Deleted lines stay visible (struck through) but never count.
                  const toMemberAmount = (e: any) => isDeleted(e) ? 0 : Number(e.debit || 0) - Number(e.credit || 0);
                  const billed = memberEntries.reduce((s: number, e: any) => s + Math.max(toMemberAmount(e), 0), 0);
                  const paid = memberEntries.reduce((s: number, e: any) => s + Math.max(-toMemberAmount(e), 0), 0);
                  const outstanding = billed - paid;
                  let running = 0;
                  const rowsDesc = memberEntries
                    .map((e: any) => {
                      if (isDeleted(e)) {
                        return { ...e, memberDebit: Number(e.debit || 0), memberCredit: Number(e.credit || 0), running: null };
                      }
                      const memberAmount = toMemberAmount(e);
                      running += memberAmount;
                      return { ...e, memberDebit: Math.max(memberAmount, 0), memberCredit: Math.max(-memberAmount, 0), running };
                    })
                    .reverse();

                  // While the club's journal entries are still loading the filtered
                  // list is empty — show a loading state instead of "No transactions"
                  // and zeroed totals, which reads as a permission/data problem.
                  if (isLoading) {
                    return <p className="text-sm text-muted-foreground">Loading statement…</p>;
                  }
                  return (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <Card className="p-2">
                          <p className="text-[10px] text-muted-foreground">Total Billed</p>
                          <p className="text-sm font-bold text-destructive tabular-nums">{money(billed)}</p>
                        </Card>
                        <Card className="p-2">
                          <p className="text-[10px] text-muted-foreground">Payments / Credits</p>
                          <p className="text-sm font-bold text-green-600 tabular-nums">{money(paid)}</p>
                        </Card>
                        <Card className="p-2 col-span-2 sm:col-span-1">
                          <p className="text-[10px] text-muted-foreground">Net Balance</p>
                          <p className={cn("text-sm font-bold tabular-nums", outstanding > 0.01 ? "text-destructive" : outstanding < -0.01 ? "text-green-600" : "text-muted-foreground")}>
                            {money(outstanding)} {outstanding < -0.01 ? "Cr" : ""}
                          </p>
                        </Card>
                      </div>

                      <div className="flex justify-end">
                        <Select value={auditView} onValueChange={v => setAuditView(v as AuditView)}>
                          <SelectTrigger className="w-[230px] h-8 text-xs" aria-label="Deleted and reversed entries on statement"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="with_changes">Show deleted &amp; reversed</SelectItem>
                  <SelectItem value="clean">Hide deleted &amp; reversed</SelectItem>
                            <SelectItem value="live_only">Hide deleted only</SelectItem>
                            <SelectItem value="changes_only">Only deleted, reversed &amp; edited</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {memberEntries.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No transactions for this member.</p>
                      ) : (
                        <div className="overflow-hidden border rounded-lg">
                          <div className="hidden sm:grid grid-cols-[80px_1fr_110px_70px_70px_80px_32px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <span>Date</span>
                            <span>Description</span>
                            <span>Account</span>
                            <span className="text-right">Debit</span>
                            <span className="text-right">Credit</span>
                            <span className="text-right">Balance</span>
                            <span />
                          </div>
                          <div className="sm:hidden divide-y">
                            {rowsDesc.map((entry: any) => (
                              <div key={entry.id} className={cn("p-3 space-y-2 text-xs min-w-0", isDeleted(entry) && "bg-destructive/5")}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-muted-foreground tabular-nums">
                                    {format(new Date(entry.created_at), "dd MMM yy")}
                                  </span>
                                  {!entry.directBar && !isDeleted(entry) && <RowActionMenu entry={entry} />}
                                </div>
                                <p className={cn("font-medium break-words", isDeleted(entry) && "line-through text-muted-foreground")}>{entry.description}</p>
                                <AuditNote entry={entry} />
                                <Badge variant="outline" className={cn("text-[10px] max-w-full whitespace-normal text-left", entry.paidLabel && "text-green-600 border-green-600/40")}>
                                  {entry.directBar ? (entry.paidLabel || "Bar purchase") : getLabel(entry.account)}
                                </Badge>
                                <div className="grid grid-cols-2 gap-2 border-t pt-2">
                                  <div className="min-w-0">
                                    <p className="text-[10px] text-muted-foreground">Debit</p>
                                    <p className={cn("tabular-nums font-semibold break-all", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.memberDebit) > 0 && "text-destructive")}>
                                      {Number(entry.memberDebit) > 0 ? money(Number(entry.memberDebit)) : "—"}
                                    </p>
                                  </div>
                                  <div className="min-w-0 text-right">
                                    <p className="text-[10px] text-muted-foreground">Credit</p>
                                    <p className={cn("tabular-nums font-semibold break-all", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.memberCredit) > 0 && "text-green-600")}>
                                      {Number(entry.memberCredit) > 0 ? money(Number(entry.memberCredit)) : "—"}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex justify-between gap-2 border-t pt-2">
                                  <span className="text-[10px] text-muted-foreground">Balance</span>
                                  <span className={cn("tabular-nums font-semibold text-right break-all", entry.running == null ? "text-muted-foreground" : entry.running > 0.01 ? "text-destructive" : entry.running < -0.01 ? "text-green-600" : "text-muted-foreground")}>
                                    {entry.running == null ? "Not counted" : <>{money(entry.running)} {entry.running < -0.01 ? "Cr" : ""}</>}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="hidden sm:block divide-y">
                            {rowsDesc.map((entry: any) => (
                              <div key={entry.id} className={cn("grid grid-cols-[80px_1fr_110px_70px_70px_80px_32px] gap-1 px-3 py-2 text-xs items-center", isDeleted(entry) && "bg-destructive/5")}>
                                <span className="text-[10px] text-muted-foreground tabular-nums">
                                  {format(new Date(entry.created_at), "dd MMM yy")}
                                </span>
                                <div className="min-w-0">
                                  <p className={cn("truncate font-medium", isDeleted(entry) && "line-through text-muted-foreground")}>{entry.description}</p>
                                  <AuditNote entry={entry} />
                                </div>
                                <Badge variant="outline" className={cn("text-[10px] w-fit", entry.paidLabel && "text-green-600 border-green-600/40")}>
                                  {entry.directBar ? (entry.paidLabel || "Bar purchase") : getLabel(entry.account)}
                                </Badge>
                                <span className={cn("text-right tabular-nums", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.memberDebit) > 0 && "text-destructive font-medium")}>
                                  {Number(entry.memberDebit) > 0 ? money(Number(entry.memberDebit)) : ""}
                                </span>
                                <span className={cn("text-right tabular-nums", isDeleted(entry) ? "line-through text-muted-foreground" : Number(entry.memberCredit) > 0 && "text-green-600 font-medium")}>
                                  {Number(entry.memberCredit) > 0 ? money(Number(entry.memberCredit)) : ""}
                                </span>
                                <span className={cn("text-right tabular-nums font-medium",
                                  entry.running == null ? "text-muted-foreground" : entry.running > 0.01 ? "text-destructive" : entry.running < -0.01 ? "text-green-600" : "text-muted-foreground"
                                )}>
                                  {entry.running == null ? "—" : money(entry.running)}
                                </span>
                                {entry.directBar || isDeleted(entry) ? <span /> : <RowActionMenu entry={entry} />}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <p className="text-[10px] text-muted-foreground">
                        Use the ⋯ menu on any row to <strong>Reverse</strong> (audit-safe) or <strong>Delete</strong> the transaction. Both the debit and credit legs are updated together so the books stay balanced.
                        {" "}Deleted transactions stay listed, struck through, with who deleted them; they are not counted. This audit view is for admins, the chairman and Finance — the member's own statement does not show it.
                      </p>
                      {party === "member" && <MemberBarPurchases clubId={clubId} memberId={statementMemberId} />}


                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Member Balances Dialog */}
      <Dialog open={balancesOpen} onOpenChange={setBalancesOpen}>
        <DialogContent className="max-w-3xl w-[calc(100vw-1rem)] max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="w-4 h-4" /> {Party} Balances
            </DialogTitle>
            <DialogDescription>
              Net of <strong>Accounts Receivable</strong> (billed minus paid) less <strong>Member Credits</strong> (EFT top-ups not yet applied). Positive = owes the club; negative = in credit.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex rounded-md border overflow-hidden">
                {(["outstanding", "credit", "all"] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setBalancesFilter(f)}
                    className={cn(
                      "px-3 py-1.5 text-xs font-medium transition-colors",
                      balancesFilter === f ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
                    )}
                  >
                    {f === "outstanding" ? "Outstanding" : f === "credit" ? "In Credit" : "All"}
                  </button>
                ))}
              </div>
              <Input
                placeholder="Search name…"
                value={balancesSearch}
                onChange={(e) => setBalancesSearch(e.target.value)}
                className="h-8 text-xs flex-1 min-w-[160px]"
              />
              <div className="flex items-center gap-1.5">
                <Label htmlFor="balances-as-at" className="text-[10px] text-muted-foreground whitespace-nowrap">As at</Label>
                <Input
                  id="balances-as-at"
                  type="date"
                  value={balancesAsAt}
                  max={new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })}
                  onChange={(e) => setBalancesAsAt(e.target.value)}
                  className="h-8 text-xs w-[140px]"
                />
                {balancesAsAt && (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setBalancesAsAt("")}>
                    Today
                  </Button>
                )}
              </div>
            </div>
            {(() => {
              const memberMap = new Map<string, { debtors: number; credits: number }>();
              const asAt = balancesAsAt || null;
              (journalEntries || []).forEach((e: any) => {
                if (!e.club_member_id) return;
                if (asAt && new Date(e.created_at).toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" }) > asAt) return;
                const row = memberMap.get(e.club_member_id) || { debtors: 0, credits: 0 };
                if (e.account === "debtors") {
                  row.debtors += Number(e.debit || 0) - Number(e.credit || 0);
                } else if (e.account === "member_credits") {
                  row.credits += Number(e.credit || 0) - Number(e.debit || 0);
                }
                memberMap.set(e.club_member_id, row);
              });
              const term = balancesSearch.trim().toLowerCase();
              let rows = Array.from(memberMap.entries()).map(([id, v]) => ({
                id,
                name: getMemberName(id),
                debtors: v.debtors,
                credits: v.credits,
                net: v.debtors - v.credits,
              }));
              if (balancesFilter === "outstanding") rows = rows.filter(r => r.net > 0.01);
              else if (balancesFilter === "credit") rows = rows.filter(r => r.net < -0.01);
              if (term) rows = rows.filter(r => r.name.toLowerCase().includes(term));
              rows.sort((a, b) => balancesFilter === "credit" ? a.net - b.net : b.net - a.net);
              const total = rows.reduce((s, r) => s + r.net, 0);

              return (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Card className="p-2">
                      <p className="text-[10px] text-muted-foreground">Members shown</p>
                      <p className="text-sm font-bold tabular-nums">{rows.length}</p>
                    </Card>
                    <Card className="p-2">
                      <p className="text-[10px] text-muted-foreground">Total {balancesFilter === "credit" ? "Credit" : "Outstanding"}</p>
                      <p className={cn("text-sm font-bold tabular-nums", total > 0.01 ? "text-destructive" : total < -0.01 ? "text-green-600" : "text-muted-foreground")}>
                        {money(Math.abs(total))} {total < -0.01 ? "Cr" : ""}
                      </p>
                    </Card>
                    <Card className="p-2">
                      <p className="text-[10px] text-muted-foreground">View</p>
                      <p className="text-sm font-bold capitalize">{balancesFilter}</p>
                    </Card>
                  </div>
                  {rows.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">No members match this filter.</p>
                  ) : (
                    <div className="overflow-hidden border rounded-lg">
                      <div className="grid grid-cols-[1fr_90px_90px_100px] gap-1 px-3 py-2 bg-muted/60 border-b text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <span>Member</span>
                        <span className="text-right">Receivable</span>
                        <span className="text-right">Credits</span>
                        <span className="text-right">Net Balance</span>
                      </div>
                      <div className="divide-y max-h-[calc(92dvh-330px)] min-h-[160px] overflow-y-auto">
                        {rows.map(r => (
                          <button
                            key={r.id}
                            onClick={() => { setStatementMemberId(r.id); setStatementSearch(""); setBalancesOpen(false); setStatementOpen(true); }}
                            className="w-full grid grid-cols-[1fr_90px_90px_100px] gap-1 px-3 py-2 text-xs items-center hover:bg-accent text-left"
                          >
                            <span className="truncate font-medium">{r.name}</span>
                            <span className="text-right tabular-nums text-destructive">
                              {r.debtors > 0.01 ? money(r.debtors) : ""}
                            </span>
                            <span className="text-right tabular-nums text-green-600">
                              {r.credits > 0.01 ? money(r.credits) : ""}
                            </span>
                            <span className={cn("text-right tabular-nums font-bold",
                              r.net > 0.01 ? "text-destructive" : r.net < -0.01 ? "text-green-600" : "text-muted-foreground"
                            )}>
                              {money(Math.abs(r.net))} {r.net < -0.01 ? "Cr" : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[10px] text-muted-foreground">Click any member to open their full statement.</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={rows.length === 0}
                        onClick={() => {
                          const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
                          const lines = [["Member", "Receivable", "Credits", "Net Balance"].join(",")]
                            .concat(rows.map(r => [esc(r.name), r.debtors.toFixed(2), r.credits.toFixed(2), r.net.toFixed(2)].join(",")))
                            .concat([["Total", "", "", total.toFixed(2)].join(",")]);
                          const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url; a.download = `member-balances-${balancesFilter}-as-at-${balancesAsAt || new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })}.csv`;
                          document.body.appendChild(a); a.click(); a.remove();
                          setTimeout(() => URL.revokeObjectURL(url), 30000);
                        }}>
                        <FileText className="w-3 h-3 mr-1" /> Excel
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={rows.length === 0}
                        onClick={async () => {
                          const { default: jsPDF } = await import("jspdf");
                          const { default: autoTable } = await import("jspdf-autotable");
                          const doc = new jsPDF();
                          doc.setFontSize(14);
                          const asAtLabel = balancesAsAt || new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
                          doc.text(`${club?.name ?? "Club"} — Member Balances (${balancesFilter}) as at ${asAtLabel}`, 14, 16);
                          doc.setFontSize(9);
                          doc.text(`Generated ${new Date().toLocaleString("en-ZA")} · ${rows.length} members`, 14, 22);
                          const fmt = (n: number) => `R ${Math.abs(n).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${n < -0.01 ? " Cr" : ""}`;
                          autoTable(doc, {
                            startY: 27,
                            head: [["Member", "Receivable", "Credits", "Net Balance"]],
                            body: rows.map(r => [r.name, r.debtors > 0.01 ? fmt(r.debtors) : "", r.credits > 0.01 ? fmt(r.credits) : "", fmt(r.net)]),
                            foot: [["Total", "", "", fmt(total)]],
                            styles: { fontSize: 9 },
                            headStyles: { fillColor: [30, 58, 95] },
                            footStyles: { fillColor: [30, 58, 95] },
                            columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
                          });
                          doc.save(`member-balances-${balancesFilter}-as-at-${asAtLabel}.pdf`);
                        }}>
                        <FileText className="w-3 h-3 mr-1" /> PDF
                      </Button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Reset Finances Confirm Dialog */}

      <Dialog open={resetOpen} onOpenChange={(o) => { setResetOpen(o); if (!o) setResetConfirmText(""); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" /> Reset Club Finances
            </DialogTitle>
            <DialogDescription className="space-y-2 pt-2">
              <span className="block">This will <strong>permanently delete</strong> for this club:</span>
              <ul className="list-disc list-inside text-xs space-y-0.5 pl-2">
                <li>All general ledger entries (journal)</li>
                <li>All pending and confirmed payment transactions</li>
                <li>All member fee charges (paid &amp; unpaid)</li>
              </ul>
              <span className="block text-xs">Honesty bar stock, prices and tabs are <strong>not</strong> affected.</span>
              <span className="block text-xs text-muted-foreground pt-1">After resetting, use <em>Reconcile Fees</em> on the Members tab to set who owes what, then <em>Resync Fees</em> to rebuild the GL.</span>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div>
              <Label className="text-xs">Type <code className="font-mono bg-muted px-1 rounded">RESET</code> to confirm</Label>
              <Input
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
                className="h-9 text-xs mt-1 font-mono"
                autoFocus
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" onClick={() => setResetOpen(false)} disabled={resetSubmitting}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleResetFinances}
                disabled={resetSubmitting || resetConfirmText.trim() !== "RESET"}
                className="gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {resetSubmitting ? "Resetting…" : "Permanently Reset"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bill Member Dialog */}
      <Dialog open={billOpen} onOpenChange={setBillOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="w-4 h-4" /> {party === "member" ? "Record member transaction (non-Bank)" : "Bill a Member / Post correction"}
            </DialogTitle>
            <DialogDescription>
              {billOutstanding ? (correctionDown ? "Correction down — reduces what the member owes (may go into credit)" : "Correction up — increases what the member owes") : "Member fee billing"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Billing type</Label>
              <Select
                value={billFeeTypeKey}
                onValueChange={(key) => {
                  setBillFeeTypeKey(key);
                  if (key === CORRECTION_UP_KEY || key === CORRECTION_DOWN_KEY) {
                    setBillLabel("");
                    setBillAmount("");
                    return;
                  }
                  const opt = (billFeeOptions as BillFeeOption[]).find(o => o.key === key);
                  if (!opt) return;
                  setBillIncome(opt.income);
                  setBillLabel(opt.label);
                  if (opt.amount > 0) setBillAmount(opt.amount.toFixed(2));
                }}
              >
                <SelectTrigger className="h-9 text-xs" aria-label="Billing type"><SelectValue placeholder="Select billing type…" /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel className="text-[10px]">Post correction</SelectLabel>
                    <SelectItem value={CORRECTION_UP_KEY} className="text-xs">Correction up — member owes more</SelectItem>
                    <SelectItem value={CORRECTION_DOWN_KEY} className="text-xs">Correction down — member owes less</SelectItem>
                  </SelectGroup>
                  {(["Membership", "League", "National body"] as const).map(group => {
                    const items = (billFeeOptions as BillFeeOption[]).filter(o => o.group === group);
                    if (items.length === 0) return null;
                    return (
                      <SelectGroup key={group}>
                        <SelectLabel className="text-[10px]">{group}</SelectLabel>
                        {items.map(o => (
                          <SelectItem key={o.key} value={o.key} className="text-xs">
                            {o.label} <span className="text-muted-foreground">— {money(o.amount)}</span>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    );
                  })}
                  {(billFeeOptions as BillFeeOption[]).length === 0 && (
                    <div className="px-3 py-2 text-xs text-muted-foreground">No fees defined. Add them in the Fees tab.</div>
                  )}
                </SelectContent>
              </Select>
              {!billOutstanding && <p className="text-[10px] text-muted-foreground mt-1">
                Posts to GL account: <strong>{getLabel(billIncome)}</strong> • Amount is editable below.
              </p>}
            </div>
            <div>
              <Label className="text-xs">Member</Label>
              <div className="relative" ref={billMemberSearchRef}>
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground z-10" />
                <Input
                  placeholder={billMemberId ? getMemberName(billMemberId) : "Type a name to search…"}
                  value={billMemberSearch}
                  onChange={e => { setBillMemberSearch(e.target.value); setBillMemberDropdownOpen(true); }}
                  onFocus={() => setBillMemberDropdownOpen(true)}
                  className="pl-8 h-9 text-xs"
                />
                {billMemberDropdownOpen && (
                  <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-background border rounded-md shadow-lg max-h-52 overflow-y-auto">
                    {(members || [])
                      .slice()
                      .filter((m: any) => {
                        const term = billMemberSearch.toLowerCase();
                        const name = (m.name || m.profiles?.name || "").toLowerCase();
                        const email = (m.email || "").toLowerCase();
                        const num = (m.club_member_number || "").toLowerCase();
                        return !term || name.includes(term) || email.includes(term) || num.includes(term);
                      })
                      .sort((a: any, b: any) => (a.name || a.profiles?.name || "").localeCompare(b.name || b.profiles?.name || ""))
                      .map((m: any) => (
                        <Button
                          key={m.id}
                          type="button"
                          variant="ghost"
                          className="w-full justify-start text-left px-3 py-2 text-xs h-auto flex items-center gap-2"
                          onClick={() => {
                            setBillMemberId(m.id);
                            setBillMemberSearch(m.name || m.profiles?.name || m.email || "");
                            setBillMemberDropdownOpen(false);
                          }}
                        >
                          <span className="flex-1 truncate">
                            {m.name || m.profiles?.name || m.email || "Unnamed"}
                            {m.club_member_number ? ` · ${m.club_member_number}` : ""}
                          </span>
                        </Button>
                      ))}
                    {(members || []).filter((m: any) => {
                      const term = billMemberSearch.toLowerCase();
                      const name = (m.name || m.profiles?.name || "").toLowerCase();
                      const email = (m.email || "").toLowerCase();
                      const num = (m.club_member_number || "").toLowerCase();
                      return !term || name.includes(term) || email.includes(term) || num.includes(term);
                    }).length === 0 && (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No members found</div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={billDate} onChange={e => setBillDate(e.target.value)} className="h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Amount ({currencySymbol})</Label>
                <Input type="number" step="0.01" min="0" placeholder="0.00" value={billAmount} onChange={e => setBillAmount(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>
            <div>
              <Label className="text-xs">{billOutstanding ? "Reason" : "Fee description"}</Label>
              <Input placeholder={billOutstanding ? (correctionDown ? "e.g. Overcharged league fee corrected" : "e.g. Brought-forward outstanding balance") : "e.g. Court hire — 12 June"} maxLength={billOutstanding ? 500 : undefined} value={billLabel} onChange={e => setBillLabel(e.target.value)} className="h-9 text-xs" />
            </div>
            {billAmount && parseFloat(billAmount) > 0 && (
              <div className="p-2 rounded bg-muted/60 text-[10px] space-y-0.5">
                <p className="font-semibold text-foreground text-xs">GL Preview:</p>
                {correctionDown ? (<>
                  <p>• Debit {getLabel("opening_balance_equity")} {money(parseFloat(billAmount))}</p>
                  <p>• Credit Accounts Receivable {money(parseFloat(billAmount))}</p>
                </>) : (<>
                  <p>• Debit Accounts Receivable {money(parseFloat(billAmount))}</p>
                  <p>• Credit {getLabel(billOutstanding ? "opening_balance_equity" : billIncome)} {money(parseFloat(billAmount))}</p>
                </>)}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setBillOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={handleBillMember} disabled={billSubmitting}>
              {billSubmitting ? "Posting…" : billOutstanding ? "Post correction" : `Bill ${Party}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Row-action Confirm Dialog (Delete / Reverse) */}
      <Dialog open={!!rowAction} onOpenChange={(o) => { if (!o) setRowAction(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {rowAction?.mode === "delete"
                ? <><Trash2 className="w-4 h-4 text-destructive" /> Delete transaction</>
                : <><Undo2 className="w-4 h-4 text-amber-600" /> Reverse transaction</>}
            </DialogTitle>
            <DialogDescription>
              {rowAction?.mode === "delete"
                ? "Permanently removes both sides of this double-entry. If the entry created a fee row, the unpaid fee is removed too. Use this only for entries posted by mistake."
                : "Posts an equal-and-opposite entry dated today. The original line stays visible for audit, but the net effect on balances is zero."}
            </DialogDescription>
          </DialogHeader>
          <div className="p-2 rounded bg-muted/60 text-[11px]">
            <p className="font-semibold mb-1">Affected legs</p>
            <p className="text-muted-foreground">{rowAction?.summary || "—"}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRowAction(null)} disabled={rowActionBusy}>Cancel</Button>
            <Button
              size="sm"
              variant={rowAction?.mode === "delete" ? "destructive" : "default"}
              onClick={confirmRowAction}
              disabled={rowActionBusy}
            >
              {rowActionBusy ? "Working…" : (rowAction?.mode === "delete" ? "Delete" : "Post reversal")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ─── Finance Hub: tile-based navigation ─── */
type FinanceView = "" | "afs" | "by-account" | "journal" | "pending" | "association-payables" | "renewals" | "trial" | "income" | "balance" | "coa" | "debit-orders" | "banking" | "billing-settings" | "credit-transfers";

interface FinanceHubProps {
  readOnly?: boolean;
  pendingCount: number;
  onStatement: () => void;
  onBalances: (filter: "outstanding" | "credit" | "all") => void;
  onBill: () => void;
  onEnterTx: () => void;
  onJournal: () => void;
  onImportBank: () => void;
  onLedgerReport?: () => void;
  /** Finer finance parts the viewer holds (defaults to all when omitted). */
  allow?: { enter: boolean; bill: boolean; bank: boolean };
  onOpeningBalances: () => void;
  moneyAccounts: Array<{ account: string; label: string; balance: number; display: string }>;
  onSelectAccount: (account: string) => void;
  party?: "member" | "club";
  children: (view: FinanceView, setView: (v: string) => void) => ReactNode;
}

function FinanceHub({ readOnly = false, allow = { enter: true, bill: true, bank: true }, pendingCount, onStatement, onBalances, onBill, onEnterTx, onJournal, onImportBank, onLedgerReport, onOpeningBalances, moneyAccounts, onSelectAccount, party = "member", children }: FinanceHubProps) {
  const Party = party === "club" ? "Club" : "Member";
  const partyLower = party === "club" ? "club" : "member";
  // Approval emails link to ?tab=finance&view=pending&tx=<id>.
  const [view, setView] = useState<FinanceView>(() => {
    try {
      const v = new URLSearchParams(window.location.search).get("view");
      return v === "pending" || v === "debit-orders" || v === "afs" ? (v as FinanceView) : "";
    } catch { return ""; }
  });
  const [hubStep, setHubStep] = useState("0");


  if (view) {
    return <>{children(view, (v) => setView(v as FinanceView))}</>;
  }

  const groups: Array<{
    title: string;
    description: string;
    tiles: Array<{
      key: FinanceView;
      label: string;
      desc: string;
      icon: ComponentType<{ className?: string }>;
      badge?: number;
      onClick?: () => void;
    }>;
  }> = [
    {
      title: "Daily Operations",
      description: "Day-to-day bookkeeping and reconciliation",
      tiles: [
        { key: "by-account", label: "By Account", desc: "Filter ledger entries per GL account", icon: Layers },
        { key: "pending", label: "Pending", desc: "Unposted transactions awaiting review", icon: Clock, badge: pendingCount },
        { key: "debit-orders", label: "Recurring Card Payments", desc: "Stitch card consents & subscriptions", icon: Banknote },
      ],
    },
    {
      title: "Banking",
      description: "Bank & cash accounts, statement imports and reconciliation",
      tiles: [
        { key: "banking", label: "Bank & Cash Accounts", desc: "Balances, ledgers and imported statements", icon: Landmark },
        { key: "" as FinanceView, label: "Import Bank Statement", desc: "Upload CSV / OFX / QIF and allocate lines", icon: FileText, onClick: onImportBank },
      ],

    },
    {
      title: "Affiliations",
      description: "Payables to national bodies & associations",
      tiles: [
        { key: "association-payables", label: "Association Payables", desc: "Generate & settle lump-sum dues to SSA / NSA per season", icon: Building2 },
      ],
    },
    {
      title: party === "member" ? "Member Transactions" : `${Party} Billing`,
      description: "Statements, balances and invoicing",
      tiles: [
        { key: "" as FinanceView, label: `${Party} Statement`, desc: `Full transaction history for one ${partyLower}`, icon: FileText, onClick: onStatement },
        { key: "" as FinanceView, label: `${Party} Balances`, desc: "Who owes and who's in credit", icon: Wallet, onClick: () => onBalances("outstanding") },
        { key: "renewals", label: "Annual Renewals", desc: `Generate & email yearly invoices to every ${partyLower}`, icon: CalendarDays },
        { key: "" as FinanceView, label: party === "member" ? "Record member transaction (non-Bank)" : `Bill ${Party}`, desc: `Add an ad-hoc charge to a ${partyLower}`, icon: Receipt, onClick: onBill },
        ...(party === "member" ? [{ key: "credit-transfers" as FinanceView, label: "Credit transfers", desc: "Member-to-member credit transfers", icon: Wallet }] : []),
        ...(party === "member" ? [{ key: "billing-settings" as FinanceView, label: "Settings", desc: "Member Credit", icon: Wallet }] : []),
      ],
    },
    {
      title: "Reports",
      description: "Accounting reports & chart structure",
      tiles: [
        { key: "journal", label: "All GL Entries", desc: "Every double-entry line, newest first", icon: BookOpen },
        { key: "" as FinanceView, label: "Account Reports", desc: "Whole ledger or one account between dates — PDF, Excel, CSV", icon: Download, onClick: onLedgerReport },
        { key: "trial", label: "Trial Balance", desc: "Debits vs credits, as at a date or for a period", icon: BarChart3 },
        { key: "income", label: "Income Statement", desc: "Revenue & expenses for the period", icon: BarChart3 },
        { key: "balance", label: "Balance Sheet", desc: "Assets, liabilities & equity from the trial balance", icon: BarChart3 },
        { key: "coa", label: "Chart of Accounts", desc: "All GL accounts and balances", icon: ListTree },
        { key: "afs", label: "Annual Financial Statements", desc: "Year-end statements from the ledger — edit, approve and publish to members", icon: FileText },
      ],
    },
  ];

  const steps: SetupStep[] = groups.map((g, i) => ({
    id: String(i),
    label: g.title,
    description: g.description,
  }));
  const active = groups[Number(hubStep)] ?? groups[0];

  return (
    <div className="space-y-4 mt-2">
      {/* Primary actions — Chart of Accounts is always one click away */}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setView("coa")} className="gap-1.5">
          <ListTree className="w-4 h-4" /> Chart of Accounts
        </Button>
        <Button disabled={readOnly || !allow.enter} onClick={onJournal} className="gap-1.5">
          <BookOpen className="w-4 h-4" /> Journal Entry
        </Button>
        <Button disabled={readOnly || !allow.enter} onClick={onEnterTx} className="gap-1.5">
          <Plus className="w-4 h-4" /> Enter Bank Transaction
        </Button>
      </div>


      <SetupSteps steps={steps} value={hubStep} onChange={setHubStep} />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-3 items-start">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {active.tiles.filter(t => (!readOnly || !["association-payables", "renewals", "debit-orders"].includes(t.key) && t.onClick !== onBill && t.onClick !== onImportBank)
            && (allow.bill || !["association-payables", "renewals", "debit-orders", "billing-settings"].includes(t.key))
            && (allow.bill || allow.enter || t.onClick !== onBill)
            && (allow.bank || t.onClick !== onImportBank)).map((t, i) => {
            const Icon = t.icon;
            const handleClick = t.onClick ? t.onClick : () => setView(t.key);
            return (
              <button
                key={`${active.title}-${i}`}
                onClick={handleClick}
                className="group text-left rounded-lg border bg-card hover:border-primary/50 hover:shadow-md transition-all p-4 relative"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="rounded-md bg-primary/10 text-primary p-2">
                    <Icon className="w-4 h-4" />
                  </div>
                  {t.badge && t.badge > 0 ? (
                    <Badge variant="destructive" className="text-[10px] px-1.5 py-0">{t.badge}</Badge>
                  ) : (
                    <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                  )}
                </div>
                <p className="text-sm font-semibold mt-3">{t.label}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{t.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Bank / cash account shortcuts */}
        <Card className="p-3">
          <div className="flex items-center gap-2 mb-2">
            <Landmark className="w-4 h-4 text-primary" />
            <p className="text-sm font-semibold">Bank accounts</p>
          </div>
          <p className="text-[11px] text-muted-foreground mb-2 leading-snug">
            Jump straight to the transactions of a bank or cash account.
          </p>
          <div className="space-y-1.5">
            {moneyAccounts.map((a) => (
              <button
                key={a.account}
                onClick={() => { onSelectAccount(a.account); setView("by-account"); }}
                className="w-full text-left rounded-md border bg-background hover:border-primary/50 hover:shadow-sm transition-all px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-medium">{a.label}</span>
                <span className={cn("text-xs font-semibold tabular-nums", a.balance >= 0 ? "text-green-600" : "text-destructive")}>
                  {a.display}
                </span>
              </button>
            ))}
            {moneyAccounts.length === 0 && (
              <p className="text-[11px] text-muted-foreground">No bank or cash accounts yet.</p>
            )}
          </div>
        </Card>
      </div>

      <SetupStepNav steps={steps} value={hubStep} onChange={setHubStep} />

    </div>
  );
}
