import { longDate, renewalInvoiceDate } from "@/lib/invoices/invoice-date";

export type DueFee = { id: string; fee_label: string; amount: number | string; invoice_due_date?: string | null; invoice_number?: string | null; invoice_renewal_date?: string | null; invoice_issued_at?: string | null };
export type DueLine = { id: string; label: string; due?: string | null; invoice?: string; amount: number };

/** `2027-01-31` as "31 Jan 2027". */
export const shortDate = (date?: string | null) => longDate(date).replace(/ (\w{3})\w* /, " $1 ");
/** The date on the invoice: the renewal date it is for, or the day it was sent when that was later. */
export const invoiceDate = (fee: DueFee) => shortDate(renewalInvoiceDate(fee.invoice_issued_at, fee.invoice_renewal_date));

const cents = (n: number) => Math.round(n * 100) / 100;

/** Looked at again just before paying: each invoice is still there, not paid, and the same amount. */
export const invoicesUnchanged = (lines: DueLine[], now: { id: string; paid?: boolean | null; amount: number | string }[]) =>
  lines.every((line) => now.some((fee) => fee.id === line.id && !fee.paid && Number(fee.amount) === line.amount));

/**
 * What a member still has to pay, line by line: the open fees, then whatever else the balance holds, less what is in the account.
 * `balance` is the account's own number (minus = owing). `early` are fees that are invoiced but not due yet, so not in the balance.
 *
 * Money paid into the account never settles an early invoice, so `invoices` are paid whole and as themselves, once nothing else is
 * owed: until then they are `later`. With enough in the account for them, they are not asked for.
 */
export function accountDue(balance: number, open: DueFee[], early: DueFee[] = []): { lines: DueLine[]; total: number; invoices: DueLine[]; later: DueLine[] } {
  const line = (f: DueFee): DueLine => ({ id: f.id, label: f.fee_label, due: f.invoice_due_date, invoice: [f.invoice_number, invoiceDate(f)].filter(Boolean).join(", "), amount: cents(Number(f.amount)) });
  const lines = open.map(line), later = early.map(line);
  const rest = cents(-balance - open.reduce((sum, f) => sum + Number(f.amount), 0));
  if (rest > 0) lines.push({ id: "rest", label: "Bar, lights and other costs", amount: rest });
  if (rest < 0) lines.push({ id: "have", label: "Already in your account", amount: rest });
  const sum = (all: DueLine[]) => cents(all.reduce((so, one) => so + one.amount, 0));
  if (sum(lines) > 0) return { lines, total: sum(lines), invoices: [], later };
  return cents(balance) < sum(later) ? { lines: later, total: sum(later), invoices: later, later: [] } : { lines: [], total: 0, invoices: [], later: [] };
}
