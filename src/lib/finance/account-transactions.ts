/**
 * Bank / cash transaction list rules for Finance → Transactions by Account.
 *
 * A bank or cash account is the "money side" of a bank entry. The Treasurer
 * checks those entries by hand, so the list splits into the ones still waiting
 * and the ones already verified; every other account shows everything.
 * Pure: the caller passes the live journal lines and the checked journal refs.
 */
import { format } from "date-fns";

/** Accounts that hold the club's own money — the "bank side" of a bank entry. */
export const MONEY_ACCOUNTS = ["bank", "bank_current", "cash"];

export const isMoneyAccount = (account: string) => MONEY_ACCOUNTS.includes(account);

const localDay = (iso: string) => format(new Date(iso), "yyyy-MM-dd");

export type AccountTransactionFilter = {
  /** "all", a standard account key, or a club account key. */
  account: string;
  from?: string;
  to?: string;
  /** Journal groups the Treasurer has already checked. Only used for money accounts. */
  reconciledRefs?: Set<string>;
  /** true = show the checked ones, false = show the ones still waiting. */
  showReconciled?: boolean;
};

export function filterAccountTransactions<T extends { account: string; created_at: string; journal_ref?: string | null }>(
  entries: T[],
  f: AccountTransactionFilter,
): T[] {
  const split = isMoneyAccount(f.account) && !!f.reconciledRefs;
  return entries.filter((e) => {
    if (f.account !== "all" && e.account !== f.account) return false;
    const d = localDay(e.created_at);
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    if (split) {
      const checked = f.reconciledRefs!.has(String(e.journal_ref || ""));
      return checked === !!f.showReconciled;
    }
    return true;
  });
}

/** Journal refs to reconcile after the Treasurer reviews a selected batch. */
export function reconciliationRefs(entries: Array<{ journal_ref?: string | null }>): string[] {
  return [...new Set(entries.map((entry) => String(entry.journal_ref || "").trim()).filter(Boolean))];
}
