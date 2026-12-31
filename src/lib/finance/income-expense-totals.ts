import { format } from "date-fns";

export type IncomeExpenseEntry = {
  account: string;
  debit: number | string | null;
  credit: number | string | null;
  created_at: string;
};

export type IncomeExpenseAccount = {
  category: string;
  normal: "Dr" | "Cr";
};

/** Income and expense movement inside one financial period, on each account's normal side. */
export function incomeExpenseTotals(
  entries: IncomeExpenseEntry[],
  accounts: Record<string, IncomeExpenseAccount>,
  period: { from: string; to: string },
) {
  let income = 0;
  let expenses = 0;

  for (const entry of entries) {
    const meta = accounts[entry.account];
    if (!meta || (meta.category !== "Income" && meta.category !== "Expense")) continue;

    const day = format(new Date(entry.created_at), "yyyy-MM-dd");
    if (day < period.from || day > period.to) continue;

    const debit = Number(entry.debit) || 0;
    const credit = Number(entry.credit) || 0;
    const amount = meta.normal === "Dr" ? debit - credit : credit - debit;
    if (meta.category === "Income") income += amount;
    else expenses += amount;
  }

  return { income, expenses };
}
