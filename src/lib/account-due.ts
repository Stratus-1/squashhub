import { longDate } from "@/lib/invoices/invoice-date";

export type DueFee = { id: string; fee_label: string; amount: number | string; invoice_due_date?: string | null; invoice_number?: string | null; invoice_renewal_date?: string | null; invoice_issued_at?: string | null };
export type DueLine = { id: string; label: string; due?: string | null; invoice?: string; amount: number };

/** `2027-01-31` as "31 Jan 2027". */
export const shortDate = (date?: string | null) => longDate(date).replace(/ (\w{3})\w* /, " $1 ");
/** The date on the invoice: the renewal date it is for, or else the day it was sent. */
export const invoiceDate = (fee: DueFee) => shortDate(fee.invoice_renewal_date || fee.invoice_issued_at);

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What a member still has to pay, line by line: the open fees, then whatever else the balance holds, less what is in the account.
 * `balance` is the account's own number (minus = owing). `early` are fees that are invoiced but not due yet, so not in the balance.
 */
export function accountDue(balance: number, open: DueFee[], early: DueFee[] = []): { lines: DueLine[]; total: number } {
  const lines: DueLine[] = [...open, ...early].map((f) => ({ id: f.id, label: f.fee_label, due: f.invoice_due_date, invoice: [f.invoice_number, invoiceDate(f)].filter(Boolean).join(", "), amount: cents(Number(f.amount)) }));
  const rest = cents(-balance - open.reduce((sum, f) => sum + Number(f.amount), 0));
  if (rest > 0) lines.push({ id: "rest", label: "Bar, lights and other costs", amount: rest });
  if (rest < 0) lines.push({ id: "have", label: "Already in your account", amount: rest });
  const total = cents(lines.reduce((sum, line) => sum + line.amount, 0));
  return total > 0 ? { lines, total } : { lines: [], total: 0 };
}
