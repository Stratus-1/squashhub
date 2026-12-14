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

/**
 * Last day to pay a once-off membership fee: the first occurrence of the chosen day and month on or
 * after the renewal date. Day 31 means the last day of the month (28/29 February included).
 * No due date chosen = payable on the renewal date. Mirrors `public._fee_payment_due_date`.
 */
export function paymentDueDate(renewalDate: string | null | undefined, month: number | null | undefined, day: number | null | undefined): string {
  const renewal = (renewalDate ?? "").slice(0, 10);
  if (!renewal || !month || !day) return renewal;
  const pad = (n: number) => String(n).padStart(2, "0");
  for (let year = Number(renewal.slice(0, 4)); ; year++) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const due = `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
    if (due >= renewal) return due;
  }
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "31 Jan", or "end Feb" when day 31 stands for the last day of a shorter month. */
export function payByLabel(month: number, day: number): string {
  const short = MONTH_NAMES[month - 1]?.slice(0, 3) ?? "";
  const last = new Date(Date.UTC(2027, month, 0)).getUTCDate();
  return day > last || (month === 2 && day >= 29) ? `end ${short}` : `${day} ${short}`;
}

/** `2027-01-31` → `31 January 2027`, for invoices and emails. */
export function longDate(date: string | null | undefined): string {
  const d = (date ?? "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : d;
}

/**
 * Unpaid invoices that were sent but are not due yet: until the due date they do not affect the
 * member account. Same rule as `public.member_account_gate`. `today` is the Johannesburg date.
 */
export function notYetDueInvoices<T extends { paid?: boolean | null; amount?: number | string | null; invoice_issued_at?: string | null; invoice_due_date?: string | null }>(fees: T[], today: string): T[] {
  return fees.filter((f) => !f.paid && Number(f.amount || 0) > 0 && !!f.invoice_issued_at && !!f.invoice_due_date && String(f.invoice_due_date).slice(0, 10) > today);
}

/** Today's date in Johannesburg as `YYYY-MM-DD`. */
export function todayJohannesburg(now: Date = new Date()): string {
  return new Date(now.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
}
