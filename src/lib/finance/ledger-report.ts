/**
 * General-ledger account report: opening balance, every line in the period with a
 * running balance, and the closing balance — for one account or the whole ledger.
 * Pure: the caller passes the live (never deleted) journal lines.
 */
import { format } from "date-fns";
import type { FinancialReport, ReportSection } from "./report-export";

export interface LedgerLine { id?: string; journal_ref?: string | null; created_at: string; description?: string | null; account: string; custom_account_id?: string | null; club_member_id?: string | null; debit: number | string | null; credit: number | string | null }
export interface LedgerAccountMeta { key: string; label: string; category: string; normal: "Dr" | "Cr" }
export interface AccountLedgerLine { date: string; description: string; member: string; debit: number; credit: number; balance: number }
export interface AccountLedger extends LedgerAccountMeta { opening: number; debit: number; credit: number; closing: number; lines: AccountLedgerLine[] }

export const CUSTOM_PREFIX = "custom:";

/** The other account(s) in each journal, keyed by ledger-line id. */
export function buildContraAccountKeys(entries: LedgerLine[]): Map<string, string[]> {
  const byRef = new Map<string, LedgerLine[]>();
  for (const entry of entries) {
    if (!entry.journal_ref) continue;
    const group = byRef.get(entry.journal_ref) ?? [];
    group.push(entry);
    byRef.set(entry.journal_ref, group);
  }

  const result = new Map<string, string[]>();
  for (const entry of entries) {
    if (!entry.id || !entry.journal_ref) continue;
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const other of byRef.get(entry.journal_ref) ?? []) {
      if (other.id === entry.id) continue;
      const key = other.custom_account_id ? `${CUSTOM_PREFIX}${other.custom_account_id}` : other.account;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
    result.set(entry.id, keys);
  }
  return result;
}
const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const localDay = (iso: string) => format(new Date(iso), "yyyy-MM-dd");
const day = (iso: string) => format(new Date(`${iso}T12:00:00`), "d MMM yyyy");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ledgerPeriodText(from: string, to: string) {
  if (from && to) return `For the period ${day(from)} to ${day(to)}`;
  if (from) return `From ${day(from)}`;
  if (to) return `Up to ${day(to)}`;
  return "All dates";
}

/**
 * `accountKey`: "all" (one ledger per standard account), a standard account key,
 * or `custom:<id>` for a club-made account. Balances sit on the account's normal side.
 */
export function buildAccountLedgers(input: {
  entries: LedgerLine[]; accounts: LedgerAccountMeta[]; accountKey: string; from?: string; to?: string;
  memberName?: (id: string) => string; dayOf?: (iso: string) => string;
}): AccountLedger[] {
  const { entries, accounts, accountKey, from = "", to = "", memberName = () => "", dayOf = localDay } = input;
  const meta = new Map(accounts.map(a => [a.key, a]));
  const customLabel = (id: string) => meta.get(CUSTOM_PREFIX + id)?.label;
  const single = accountKey !== "all";
  const keyOf = (e: LedgerLine) => single && accountKey.startsWith(CUSTOM_PREFIX) ? (e.custom_account_id ? CUSTOM_PREFIX + e.custom_account_id : "") : e.account;
  const ledgers = new Map<string, AccountLedger>();
  const get = (key: string) => {
    let l = ledgers.get(key);
    if (!l) {
      const m = meta.get(key) ?? { key, label: key, category: "", normal: "Dr" as const };
      l = { ...m, opening: 0, debit: 0, credit: 0, closing: 0, lines: [] };
      ledgers.set(key, l);
    }
    return l;
  };
  if (single) get(accountKey);
  const sorted = entries
    .map((e, i) => ({ e, i, d: dayOf(e.created_at) }))
    .filter(x => (!to || x.d <= to) && (!single || keyOf(x.e) === accountKey))
    .sort((a, b) => new Date(a.e.created_at).getTime() - new Date(b.e.created_at).getTime() || a.i - b.i);
  for (const { e, d } of sorted) {
    const l = get(keyOf(e));
    const debit = Number(e.debit || 0), credit = Number(e.credit || 0);
    const signed = l.normal === "Dr" ? debit - credit : credit - debit;
    if (from && d < from) { l.opening += signed; l.closing += signed; continue; }
    l.debit += debit; l.credit += credit; l.closing += signed;
    const sub = !accountKey.startsWith(CUSTOM_PREFIX) && e.custom_account_id ? customLabel(e.custom_account_id) : undefined;
    l.lines.push({ date: d, description: `${e.description || ""}${sub ? ` [${sub}]` : ""}`, member: e.club_member_id ? memberName(e.club_member_id) : "", debit: round2(debit), credit: round2(credit), balance: round2(l.closing) });
  }
  const out = [...ledgers.values()].map(l => ({ ...l, opening: round2(l.opening), debit: round2(l.debit), credit: round2(l.credit), closing: round2(l.closing) }));
  return single ? out : out.filter(l => l.lines.length > 0 || l.opening !== 0).sort((a, b) => a.label.localeCompare(b.label));
}

export function ledgerReport(input: { ledgers: AccountLedger[]; single: boolean; from?: string; to?: string; clubName?: string; currencyCode: string }): FinancialReport {
  const { ledgers, single, from = "", to = "", clubName, currencyCode } = input;
  const sections: ReportSection[] = ledgers.map(l => ({
    title: `${l.label}${l.category ? ` (${l.category})` : ""}`,
    rows: [
      { label: "Opening balance", values: [from ? day(from) : "", null, null, null, l.opening], kind: "subtotal" },
      ...l.lines.map(x => ({ label: x.description || "-", values: [day(x.date), x.member, x.debit || null, x.credit || null, x.balance] })),
      { label: `Closing balance · ${l.lines.length} ${l.lines.length === 1 ? "entry" : "entries"}`, values: [to ? day(to) : "", null, l.debit, l.credit, l.closing], kind: "total" },
    ],
  }));
  if (!single) sections.push({ rows: [{ label: "Total all accounts", values: [null, null, round2(ledgers.reduce((s, l) => s + l.debit, 0)), round2(ledgers.reduce((s, l) => s + l.credit, 0)), null], kind: "total" }] });
  const name = single && ledgers[0] ? ledgers[0].label : "";
  return {
    title: single ? `Account Report - ${name}` : "General Ledger",
    clubName, period: ledgerPeriodText(from, to),
    notes: ["Balances are shown on each account's normal side (debit for assets and expenses, credit for income and liabilities)."],
    labelColumn: "Description",
    valueColumns: ["Date", "Member", `Debit (${currencyCode})`, `Credit (${currencyCode})`, `Balance (${currencyCode})`],
    valueWidths: [24, 42, 28, 28, 30],
    landscape: true,
    sections,
    filename: [clubName && slug(clubName), single ? `account-${slug(name)}` : "general-ledger", `${from || "start"}_to_${to || "today"}`].filter(Boolean).join("_"),
  };
}
