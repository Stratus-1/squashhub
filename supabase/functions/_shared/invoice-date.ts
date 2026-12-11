/**
 * The date printed on a membership renewal invoice and used for it in the club's books.
 * An invoice sent out before its renewal (due) date belongs to the fee year it is for, so it is
 * dated on the renewal date; one sent on or after that date carries the day it went out.
 * Mirrors `public._fee_ledger_date` in the database. Dates are `YYYY-MM-DD`.
 */
export function renewalInvoiceDate(sentOn: string | null | undefined, dueDate: string | null | undefined): string {
  const sent = (sentOn ?? "").slice(0, 10);
  const due = (dueDate ?? "").slice(0, 10);
  if (!due) return sent;
  if (!sent) return due;
  return due > sent ? due : sent;
}
