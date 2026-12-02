/**
 * Annual Financial Statements — figures from the general ledger.
 *
 * Read-only: every amount comes from the club's journal lines (the same lines
 * the Trial Balance uses) or, for a comparative year the ledger does not
 * cover, from prior-year figures the club typed in. Nothing here posts.
 */
import { isSalaryAccountName } from "../grouped-income";

export type AfsFormat = "compact" | "detailed";
export const BS_LINES = ["receivables", "inventory", "cash", "payables", "funds"] as const;
export const IS_LINES = ["revenue", "cost_of_sales", "other_income", "finance_income", "operating_costs", "tax"] as const;
export type AfsBsKey = (typeof BS_LINES)[number];
export type AfsLineKey = AfsBsKey | (typeof IS_LINES)[number];
export type AfsCategory = "Asset" | "Liability" | "Income" | "Expense";

export const LINE_LABELS: Record<AfsLineKey, string> = {
  receivables: "Trade and other receivables",
  inventory: "Inventories",
  cash: "Cash and cash equivalents",
  payables: "Trade and other payables",
  funds: "Accumulated funds",
  revenue: "Revenue",
  cost_of_sales: "Cost of sales",
  other_income: "Other income",
  finance_income: "Finance income",
  operating_costs: "Operating costs",
  tax: "Tax expense",
};

/** Statement lines an account of each kind may be placed on. */
export const LINES_BY_CATEGORY: Record<AfsCategory, AfsLineKey[]> = {
  Asset: ["receivables", "inventory", "cash"],
  Liability: ["payables", "funds"],
  Income: ["revenue", "other_income", "finance_income"],
  Expense: ["cost_of_sales", "operating_costs", "tax"],
};

export interface AfsLedgerLine { account: string; custom_account_id?: string | null; debit: number | string; credit: number | string; created_at: string; description?: string | null }
export interface AfsAccount { key: string; label: string; category: AfsCategory; base?: string | null }
export interface AfsDetailRow { label: string; amount: number }
/** Prior-year figures typed in by the club (all amounts positive in their normal sense). */
export interface AfsPriorYear {
  closing: Partial<Record<AfsLineKey, number>>;
  /** Balance sheet lines at the start of that prior year (for its cash flow column). */
  opening?: Partial<Record<AfsBsKey, number>>;
  detail?: Partial<Record<AfsLineKey, AfsDetailRow[]>>;
}

export interface AfsAccountFigure { key: string; label: string; current: number; prior: number | null }
export interface AfsLineFigure { key: AfsLineKey; current: number; prior: number | null; accounts: AfsAccountFigure[] }
export interface AfsFigures {
  yearEnd: string;
  yearStart: string;
  priorYearEnd: string;
  comparative: "ledger" | "manual" | "none";
  lines: Record<AfsLineKey, AfsLineFigure>;
  /** Balance sheet lines at the start of the year (prior year's closing). */
  opening: Record<AfsBsKey, number>;
  priorOpening: Record<AfsBsKey, number> | null;
  surplus: number;
  priorSurplus: number | null;
  otherFundsMovement: number;
  priorOtherFundsMovement: number | null;
  /** Exact (unrounded) ledger check: assets = liabilities + funds. */
  balanced: boolean;
  /** Ledger lines whose account could not be placed on a statement line. */
  unassigned: string[];
  /** Every account met, with its placement — feeds the Accounts screen. */
  accounts: Array<AfsAccount & { line: AfsLineKey; defaultLine: AfsLineKey }>;
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Year end date (yyyy-MM-dd) for the financial year ending in `year`. */
export function afsYearEnd(endMonth: number, year: number): string {
  const m = Math.min(12, Math.max(1, Math.round(endMonth || 2)));
  return `${year}-${pad(m)}-${pad(lastDay(year, m))}`;
}
export function afsYearStart(yearEnd: string): string {
  const [y, m] = yearEnd.split("-").map(Number);
  return m === 12 ? `${y}-01-01` : `${y - 1}-${pad(m + 1)}-01`;
}
export function afsPriorYearEnd(yearEnd: string): string {
  const [y, m] = yearEnd.split("-").map(Number);
  return afsYearEnd(m, y - 1);
}
/** Financial years the ledger touches, newest first, always including the year in progress. */
export function afsYearOptions(endMonth: number, firstEntryIso: string | null, today: Date = new Date()): string[] {
  const m = Math.min(12, Math.max(1, Math.round(endMonth || 2)));
  const fyOf = (d: Date) => (d.getMonth() + 1 > m ? d.getFullYear() + 1 : d.getFullYear());
  const last = fyOf(today);
  const first = firstEntryIso ? Math.min(last, fyOf(new Date(firstEntryIso))) : last;
  const out: string[] = [];
  for (let y = last; y >= first; y--) out.push(afsYearEnd(m, y));
  return out;
}
/** Club-local midnight (SAST, as the other finance statements use). */
const boundary = (ymd: string) => Date.parse(`${ymd}T00:00:00+02:00`);
const nextDay = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const COST_OF_SALES = new Set(["bar_cost_of_sales", "shop_cost_of_sales", "bar_expense", "shop_expense", "bar_stock_loss"]);
const MONEY = new Set(["bank_current", "cash"]);

export function defaultAfsLine(a: AfsAccount): AfsLineKey {
  const base = a.base ?? a.key;
  if (a.category === "Asset") return MONEY.has(a.key) || MONEY.has(base) ? "cash" : a.key === "bar_stock_on_hand" || base === "bar_stock_on_hand" ? "inventory" : "receivables";
  if (a.category === "Liability") return a.key === "opening_balance_equity" ? "funds" : "payables";
  if (a.category === "Income") return /\b(interest|investment income)\b/i.test(a.label) ? "finance_income" : a.key === "bar_stock_gain" ? "other_income" : "revenue";
  if (COST_OF_SALES.has(a.key) || COST_OF_SALES.has(base) || /\b(purchases|cost of sales)\b/i.test(a.label)) return "cost_of_sales";
  return /^(income )?tax(ation)?( expense)?$/i.test(a.label.trim()) ? "tax" : "operating_costs";
}

export interface AfsCustomAccount { id: string; name: string; category: string; reporting_category?: string | null; base_account?: string | null }
/** Same account identity rules as the Income Statement: payroll journals and salary-named accounts are Salaries & Wages. */
export function afsAccountResolver(standard: Record<string, { label: string; category: string }>, customs: AfsCustomAccount[]) {
  const byId = new Map(customs.map(c => [c.id, c]));
  const std = (key: string): AfsAccount | null => {
    const m = standard[key];
    return m ? { key, label: key === "salary_wages" ? "Salaries & Wages" : m.label, category: m.category as AfsCategory } : null;
  };
  return (line: AfsLedgerLine): AfsAccount | null => {
    if (line.account === "bar_cost_of_sales" && line.description?.startsWith("Salary — ")) return std("salary_wages");
    const c = line.custom_account_id ? byId.get(line.custom_account_id) : null;
    if (line.custom_account_id && !c) return null;
    if (!c) return std(line.account);
    if (c.category === "Expense" && !c.reporting_category && isSalaryAccountName(c.name)) return std("salary_wages");
    if (c.reporting_category) return std(c.reporting_category);
    if (!["Asset", "Liability", "Income", "Expense"].includes(c.category)) return null;
    return { key: `custom:${c.id}`, label: c.name, category: c.category as AfsCategory, base: c.base_account ?? line.account };
  };
}

const round = (n: number) => Math.round(n) + 0;
const sum = (rows: { current: number }[]) => rows.reduce((s, r) => s + r.current, 0);

export function computeAfsFigures(input: {
  lines: AfsLedgerLine[];
  resolve: (line: AfsLedgerLine) => AfsAccount | null;
  yearEnd: string;
  mapping?: Record<string, string> | null;
  manualPrior?: AfsPriorYear | null;
}): AfsFigures {
  const { lines, resolve, yearEnd, mapping, manualPrior } = input;
  const yearStart = afsYearStart(yearEnd);
  const priorYearEnd = afsPriorYearEnd(yearEnd);
  const tPrior = boundary(afsYearStart(priorYearEnd)), tStart = boundary(yearStart), tEnd = boundary(nextDay(yearEnd));

  type Acc = AfsAccount & { line: AfsLineKey; defaultLine: AfsLineKey; w: [number, number, number] };
  const accs = new Map<string, Acc>();
  const unassigned = new Set<string>();
  let ledgerBefore = false;
  for (const l of lines) {
    const t = Date.parse(l.created_at);
    if (!(t < tEnd)) continue;
    const a = resolve(l);
    if (!a) { unassigned.add(l.account); continue; }
    let acc = accs.get(a.key);
    if (!acc) {
      const def = defaultAfsLine(a);
      const chosen = mapping?.[a.key] as AfsLineKey | undefined;
      acc = { ...a, defaultLine: def, line: chosen && LINES_BY_CATEGORY[a.category].includes(chosen) ? chosen : def, w: [0, 0, 0] };
      accs.set(a.key, acc);
    }
    const dr = Number(l.debit || 0) - Number(l.credit || 0);
    const w = t < tPrior ? 0 : t < tStart ? 1 : 2;
    if (w < 2) ledgerBefore = true;
    acc.w[w] += a.category === "Asset" || a.category === "Expense" ? dr : -dr;
  }

  // Exact check before any rounding.
  let net = 0;
  for (const a of accs.values()) {
    const total = a.w[0] + a.w[1] + a.w[2];
    net += a.category === "Asset" || a.category === "Expense" ? total : -total;
  }
  const balanced = Math.abs(net) < 0.01;

  const comparative: AfsFigures["comparative"] = manualPrior ? "manual" : ledgerBefore ? "ledger" : "none";
  const isBs = (k: AfsLineKey): k is AfsBsKey => (BS_LINES as readonly string[]).includes(k);
  const build = (pick: (a: Acc, bs: boolean) => number) => {
    const out = {} as Record<AfsLineKey, AfsAccountFigure[]>;
    for (const k of [...BS_LINES, ...IS_LINES]) out[k] = [];
    for (const a of accs.values()) out[a.line].push({ key: a.key, label: a.label, current: round(pick(a, isBs(a.line))), prior: null });
    return out;
  };
  const cur = build((a, bs) => (bs ? a.w[0] + a.w[1] + a.w[2] : a.w[2]));
  const pri = build((a, bs) => (bs ? a.w[0] + a.w[1] : a.w[1]));
  const pre = build((a, bs) => (bs ? a.w[0] : 0));

  const figLines = {} as Record<AfsLineKey, AfsLineFigure>;
  for (const k of [...BS_LINES, ...IS_LINES]) {
    const rows = cur[k].map(r => ({ ...r }));
    if (comparative === "ledger") for (const r of rows) r.prior = pri[k].find(p => p.key === r.key)?.current ?? 0;
    if (comparative === "manual") {
      for (const r of rows) r.prior = 0;
      for (const d of manualPrior!.detail?.[k] ?? []) {
        const match = rows.find(r => r.label.trim().toLowerCase() === d.label.trim().toLowerCase());
        if (match) match.prior = (match.prior ?? 0) + round(d.amount);
        else rows.push({ key: `prior:${k}:${d.label}`, label: d.label, current: 0, prior: round(d.amount) });
      }
    }
    const accounts = rows.filter(r => r.current !== 0 || (r.prior ?? 0) !== 0).sort((a, b) => a.label.localeCompare(b.label));
    figLines[k] = {
      key: k, accounts, current: sum(cur[k]),
      prior: comparative === "ledger" ? sum(pri[k]) : comparative === "manual" ? round(manualPrior!.closing[k] ?? 0) : null,
    };
  }
  // Funds is the balancing figure of the rounded statement, so every statement agrees to the unit.
  const fundsOf = (v: (k: AfsBsKey) => number) => v("receivables") + v("inventory") + v("cash") - v("payables");
  figLines.funds.current = fundsOf(k => figLines[k].current);
  if (comparative === "ledger") figLines.funds.prior = fundsOf(k => figLines[k].prior ?? 0);

  const surplusOf = (v: (k: AfsLineKey) => number) => v("revenue") - v("cost_of_sales") + v("other_income") + v("finance_income") - v("operating_costs") - v("tax");
  const surplus = surplusOf(k => figLines[k].current);
  const priorSurplus = comparative === "none" ? null : surplusOf(k => figLines[k].prior ?? 0);

  const opening = {} as Record<AfsBsKey, number>;
  for (const k of BS_LINES) opening[k] = comparative === "none" ? 0 : figLines[k].prior ?? 0;
  let priorOpening: Record<AfsBsKey, number> | null = null;
  if (comparative === "manual" && manualPrior!.opening) {
    priorOpening = {} as Record<AfsBsKey, number>;
    for (const k of BS_LINES) priorOpening[k] = round(manualPrior!.opening[k] ?? 0);
  } else if (comparative === "ledger") {
    priorOpening = {} as Record<AfsBsKey, number>;
    for (const k of BS_LINES) priorOpening[k] = sum(pre[k]);
    priorOpening.funds = fundsOf(k => priorOpening![k]);
  }

  return {
    yearEnd, yearStart, priorYearEnd, comparative, lines: figLines, opening, priorOpening,
    surplus, priorSurplus,
    otherFundsMovement: figLines.funds.current - opening.funds - surplus,
    priorOtherFundsMovement: priorOpening && priorSurplus !== null ? (figLines.funds.prior ?? 0) - priorOpening.funds - priorSurplus : null,
    balanced, unassigned: [...unassigned],
    accounts: [...accs.values()].map(({ w: _w, ...a }) => a).sort((a, b) => a.label.localeCompare(b.label)),
  };
}
