/**
 * Real bank / cash balance at each financial year-end.
 *
 * The Treasurer types in what the bank statement (or the cash count) showed on
 * the last day of a financial year. From then on the balance shown is that real
 * figure plus everything after it, so an old difference is never carried into
 * the new year. The difference itself stays visible at the year-end until the
 * books agree. Pure: nothing here posts or changes the ledger.
 */
import { format } from "date-fns";

export type YearEndAccount = "bank_current" | "cash";
export const YEAR_END_ACCOUNTS: YearEndAccount[] = ["bank_current", "cash"];

export type YearEndBalance = {
  account: string;
  /** yyyy-MM-dd, last day of the financial year. */
  year_end: string;
  actual_balance: number | string;
  note?: string | null;
  actor_name?: string | null;
  updated_at?: string | null;
};

type Line = { account: string; created_at: string; debit?: number | string | null; credit?: number | string | null };

const localDay = (iso: string) => format(new Date(iso), "yyyy-MM-dd");
const pad = (n: number) => String(n).padStart(2, "0");
const cents = (n: number) => Math.round(n * 100) / 100;
const net = (e: Line) => Number(e.debit || 0) - Number(e.credit || 0);

/** Last day of the financial year that ends in `year`. */
export function yearEndDate(endMonth: number, year: number): string {
  const em = Math.min(12, Math.max(1, Math.round(endMonth || 2)));
  return `${year}-${pad(em)}-${pad(new Date(year, em, 0).getDate())}`;
}

/** Year-ends already behind us, newest first, not earlier than `notBefore` (the first ledger day). */
export function completedYearEnds(endMonth: number, today: Date = new Date(), notBefore?: string | null, max = 6): string[] {
  const todayDay = format(today, "yyyy-MM-dd");
  const out: string[] = [];
  for (let y = today.getFullYear(); out.length < max && y > today.getFullYear() - 30; y--) {
    const d = yearEndDate(endMonth, y);
    if (d >= todayDay) continue;
    if (notBefore && d < notBefore) break;
    out.push(d);
  }
  return out;
}

/** Ledger balance of a money account up to and including `day` (all dates when omitted). */
export function systemBalanceAt(entries: Line[], account: string, day?: string): number {
  let sum = 0;
  for (const e of entries) {
    if (e.account !== account) continue;
    if (day && localDay(e.created_at) > day) continue;
    sum += net(e);
  }
  return cents(sum);
}

export type CarriedBalance = {
  /** The figure to show: real year-end balance + later movements, or the plain ledger balance. */
  balance: number;
  /** The year-end the figure starts from, when one was entered. */
  basis: { yearEnd: string; actual: number } | null;
};

/** Current balance, starting from the newest real year-end balance when there is one. */
export function carriedBalance(entries: Line[], account: string, saved: YearEndBalance[], today: Date = new Date()): CarriedBalance {
  const todayDay = format(today, "yyyy-MM-dd");
  const latest = saved
    .filter((b) => b.account === account && b.year_end < todayDay)
    .sort((a, b) => (a.year_end < b.year_end ? 1 : -1))[0];
  if (!latest) return { balance: systemBalanceAt(entries, account), basis: null };
  let after = 0;
  for (const e of entries) if (e.account === account && localDay(e.created_at) > latest.year_end) after += net(e);
  const actual = Number(latest.actual_balance);
  return { balance: cents(actual + after), basis: { yearEnd: latest.year_end, actual } };
}

export type YearEndCheck = { yearEnd: string; actual: number; system: number; difference: number; agrees: boolean };

/** Each entered year-end against what the books show on that day, newest first. */
export function yearEndChecks(entries: Line[], account: string, saved: YearEndBalance[]): YearEndCheck[] {
  return saved
    .filter((b) => b.account === account)
    .sort((a, b) => (a.year_end < b.year_end ? 1 : -1))
    .map((b) => {
      const actual = Number(b.actual_balance);
      const system = systemBalanceAt(entries, account, b.year_end);
      const difference = cents(system - actual);
      return { yearEnd: b.year_end, actual, system, difference, agrees: Math.abs(difference) < 0.005 };
    });
}

/** The newest finished financial year that still has no real balance, if the account was in use by then. */
export function missingYearEnd(entries: Line[], account: string, saved: YearEndBalance[], endMonth: number, today: Date = new Date()): string | null {
  let first: string | null = null;
  for (const e of entries) {
    if (e.account !== account) continue;
    const d = localDay(e.created_at);
    if (!first || d < first) first = d;
  }
  if (!first) return null;
  const latest = completedYearEnds(endMonth, today, first, 1)[0];
  if (!latest) return null;
  return saved.some((b) => b.account === account && b.year_end === latest) ? null : latest;
}
