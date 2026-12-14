# Renewal date and payment due date on membership fees

## What changes for the club

Today each membership type on the Fees page has one date, labelled "due date". It is really the renewal date: it decides the fee year, the pro-rata joining fee, the date printed on the invoice and when the invoice counts as overdue. It will be split into two dates.

- **Renewal date** – the start of the new fee year. This is the **invoice date**. The existing date becomes this, unchanged in value.
- **Payment due date** – the last day to pay a once-off annual fee (the grace period). New. When a club leaves it empty, it equals the renewal date, so every other club behaves exactly as today.

## Fees page

- The existing day/month fields on each membership type are relabelled "Renewal date (invoice date)".
- A new "Payment due date" day/month is added beside it, with a "Last day of the month" choice so February works in leap years.
- A due date earlier than the renewal date is refused with a clear message.
- "Reminder days before due date" is reworded to "Send invoices this many days before the renewal date", which is what it already does.
- The Generate invoices list shows both dates per fee ("Renews 1 Jan · Pay by 31 Jan").
- League and national body fees keep their single date; they are not part of this request.

## Invoice (PDF and on-screen preview)

- "Invoice date": the renewal date (or the day it was sent, when sent after the renewal date – as today).
- "Due date": the payment due date.

## Emails

- Membership invoice email: shows "Invoice date" and "Due date" rows, plus a sentence: "Final date for payment: 31 January 2027."
- Where the member already pays monthly by recurring payment, the due date row and the sentence are left out (as today). Where recurring is only offered, the email says the due date applies to once-off payment and that monthly payments run on their own dates.
- The early payment bonus text keeps its own pay-by date.
- Any member email will be sent to Willem as a test copy first, as per the standing rule.

## Logic that follows each date

| Uses renewal date (no change in behaviour) | Uses payment due date |
|---|---|
| Fee year / season on the invoice | "Due date" on invoice and email |
| Pro-rata joining fees | Not counted against spending power until this date |
| When invoices go out (days before renewal) | Overdue age for suspension rules and reminders |
| Date the fee is entered in the club's books | When the invoice starts to count on the member account |

Recurring monthly collections keep their own monthly dates.

## Member account until the due date

Confirmed in the code: bookings and purchases already ignore an invoice that is not yet due, but the balance shown on My Account still subtracts it, so a member in credit appears to owe money from the day the invoice is issued.

- Until the payment due date, an unpaid membership invoice does not affect the member account at all: the balance and "available" figures on My Account, the member home and the admin member balance are shown as if the invoice were not there, and the member can keep spending his credit.
- The invoice itself stays visible in the member's list of invoices with its due date and a Pay button, so he can pay early.
- From the day after the due date the unpaid amount counts against the account as normal.
- The sentence "Invoices you've received that aren't due yet…" is removed; no "not due yet" wording anywhere.
- The club's books are unchanged: the fee is still recorded on the renewal date.

## Club settings and existing invoices

Confirmed from the live data:

- Uitsig: every membership type renews 1 January. 204 unpaid 2027 renewal invoices exist with due date 1 January 2027 (10 already emailed, 194 not yet sent).
- Durbanville: membership types renew 1 or 2 January. No invoices at present (removed earlier today).

Changes:

- Uitsig: renewal date stays 1 January; payment due date set to 31 January on all membership types. The 204 existing 2027 invoices get invoice date 1 January 2027 and due date 31 January 2027. The 10 emails already sent cannot be changed.
- Durbanville: renewal date stays 1 / 2 January as it is; payment due date set to the last day of February (28 February 2027). New invoices will pick this up when generated.
- No amounts, payments or member balances change.

## Technical details

- Additive migration only:
  - `member_fee_categories.payment_due_month`, `payment_due_day` (nullable; null = same as renewal). Existing `due_month`/`due_day` stay as the renewal date, with a column comment saying so.
  - `club_member_fee_payments.invoice_renewal_date` (nullable date). `invoice_due_date` keeps meaning "payment due".
  - Backfill `invoice_renewal_date = invoice_due_date` for existing renewal invoices before changing Uitsig's due dates.
- `generate_member_renewal_invoices`: season, send date and `invoice_renewal_date` from the renewal date; `invoice_due_date` from the payment due date (clamped to month length, rolled to the following year when the month falls before the renewal month). Also refresh both dates on existing unsent invoices as it does today.
- `_fee_ledger_date` and its callers (`journal_fee_issued`, `journal_fee_assessment`) take the renewal date, so the books do not move to the due date. `_mandate_apply_monthly_rate`, `chairman_ensure_joining_fee`, `get_club_join_fees` reviewed; they read `due_month` (renewal) and stay as is.
- `member_account_gate`, `use-member-access-gate.ts`, `evaluate-member-suspensions`, `mobile_member_finance_payload`: keep reading `invoice_due_date` (now the payment due date) – verify, no change expected.
- `_shared/invoice-date.ts` `renewalInvoiceDate(sentOn, renewalDate)`: pass the renewal date instead of the due date in `send-renewal-invoices`, `InvoicePreviewDialog`, `RenewalInvoicesTab`.
- `invoice-pdf.ts`, `membership-renewal-invoice.tsx`: new `issueDate` row and final-date sentence; deploy `send-renewal-invoices`.
- Uitsig/Durbanville settings and the 204 invoice dates applied as audited data changes with counts checked first.
- Tests: extend `renewal-invoice-date.test.ts` and `invoice-due-gate.test.ts`; add a small test for the due-date calculation (end of February, leap year, due month before renewal month, empty = renewal date) and a database test that generation writes both dates.
- Member account display: one shared calculation of "invoices not yet due" (same rule as `member_account_gate`: unpaid, issued, `invoice_due_date` after today in Johannesburg, own or paid-for members) applied in `MyAccount.tsx`, `AvailableToSpendCard`, the Members balance popup and `mobile_member_finance_payload`; remove the sentence in `MyAccount.tsx`; test with a member in credit before, on and after the due date.
- Android Player app: `mobile_member_finance_payload` keeps the same field, now carrying the later date; no app change needed.

## Optional ideas

- A single "apply this due date to all membership types" button on the Fees page.
- The same two dates for league and national body fees.
