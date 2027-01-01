# Group gateway payouts on bank import so each deposit balances

## Short answer
Yes, and it can be done without changing how payments are recorded today. Each gateway deposit on the bank statement becomes one "payout" that lists the member payments it contains, less the gateway's payout fee, and shows whether it balances.

## What happens today (checked in the code and live data)
- Every Stitch payment goes straight into Bank the moment it clears (Bank up, member account down), with the percentage fee as its own small entry.
- On bank import, any line with "Stitch" in it is simply marked "already recorded" and skipped. Nothing checks that the deposit amount agrees with the payments behind it. Nelspruit's five Stitch deposits (25 Sep to 30 Oct, R19,646.77) are all stored as skipped lines with no link to payments.
- The payout fee (R2.30) is booked on fixed calendar days as an estimate, not from the real deposit. Nelspruit's setting is saved against PayFast although its payouts are Stitch, so its R2.30 entries carry the wrong name and dates.
- Test on Nelspruit: adding up recorded payments in date order does not land exactly on any of the five deposits (differences of about R20 to R130), because of the September opening balance and later corrections. So a fully automatic match cannot be trusted for old periods; the Treasurer must be able to tick and untick.

## What you will see
1. Bank import: a gateway deposit line is no longer just "already recorded". It shows, for example:
   "Stitch payout - 14 payments R5,333.11 - payout fee R2.30 = R5,330.81 - Balances".
   Tapping it opens the list of payments (date, member, amount, fee) with a tick each.
2. The app proposes the group: the oldest payments not yet in any payout, in date order, until the total equals the deposit plus the payout fee. If it cannot reach the exact amount it shows the closest group and the difference in red, and the Treasurer ticks or unticks payments until it balances.
3. A payout can only be confirmed when the difference is zero, or when the Treasurer puts the remaining difference to an account he chooses (for example Payment gateway fees) with a note.
4. Bank, Transactions by Account: payments belonging to a confirmed payout are shown folded under one line with the statement's amount and reference, so the list reads like the bank statement. One REC tick on the payout marks all its payments as checked.
5. "Still held by the gateway": payments not yet in any payout are listed with a total. This is the amount the books show in Bank that the gateway has not paid over yet, which is the figure needed at month end.
6. A confirmed payout can be reopened with Edit (recorded who and when); nothing is deleted.

## Money rules
- A payment can belong to one payout only.
- Grouping does not post anything for the payments themselves; they are already in the books. Member accounts are never touched.
- The payout fee is posted once, on the deposit date, tied to that bank line. For a club and gateway that confirms payouts this way, the calendar estimate stops, so the fee is never counted twice. Estimates already booked stay as they are unless you ask for them to be corrected.
- Confirming needs the club's Finance permission; the Chairman stays view-only.

## Steps, in order
1. Verify on Nelspruit first: take the five existing Stitch deposits and tick them off against payments by hand in a read-only check, to confirm what each payout really contains and how Stitch cuts off a payout (by day or by time). Nothing is saved in this step. The result decides how the automatic proposal orders payments.
2. Build the grouping calculation with tests (exact match, fee of zero, no exact match, payment already used, PayFast-style deposits).
3. Add the saved payout records and the one confirm/edit action.
4. Import screen: payout line with expandable payments and the balance check.
5. Bank transactions list: folded payout lines, one REC tick, and the "Still held by the gateway" total.
6. Stop the calendar payout-fee estimate for clubs using confirmed payouts, and correct Nelspruit's gateway name on its payout setting (with your OK).
7. Pilot at Nelspruit (Stitch). Then Uitsig (PayFast and Stitch), then remind you about the other clubs.

## Existing statements
- Nothing already imported is redone. Nelspruit's five saved Stitch deposits (25 Sep to 30 Oct) can be grouped from the saved lines.
- No Stitch deposit lines are saved for Nelspruit after 30 October although November is imported; step 1 checks why. Grouping November would need that statement uploaded again, picking up only the Stitch deposits. Skipped gateway deposits will be saved from now on.

## Not included
- Yoco: at Nelspruit the Yoco deposits are bar card sales booked directly as bar income from the statement, so there is nothing recorded to group. Left as is.
- Re-doing old periods. Old deposits can be grouped if you want, but only when you choose to.

## Technical details
- New pure module `src/lib/finance/gateway-payouts.ts`: input = deposit (date, amount, provider), unlinked gateway journals (net bank movement per `journal_ref`, including their fee journals), configured `fee_per_payout`; output = proposed lines, fee, difference. Provider detected from the statement description (STITCH*, PAYFAST) and from the `[Stitch]` / PayFast markers on journals.
- New tables `club_gateway_payouts` (club_id, provider, bank_transaction_id unique, deposit_date, deposit_amount, payout_fee, fee_journal_ref, difference_account, status, confirmed_by/at) and `club_gateway_payout_lines` (payout_id, club_id, journal_ref, amount; unique club_id + journal_ref). RLS: finance readers via `journal_read_club_ids`; no direct writes.
- One security-definer RPC `admin_confirm_gateway_payout` (finance permission, row lock, idempotent request id, audit row) that saves the lines, posts the fee journal (Dr gateway_fees / Cr bank_current) once, and sets the bank line's status; `admin_reopen_gateway_payout` reverses the fee journal and frees the lines. Reconciliation of members' journals continues through `admin_set_journal_reconciliation`, once per journal ref.
- `post_gateway_payout_fees` skips a club + provider that has any confirmed payout.
- `matchLedger` keeps recognising gateway lines but returns the proposed payout instead of only "already recorded"; `BankStatementImportDialog.tsx` and the by-account list in `FinanceTab.tsx` render it. Finance rules in `src/lib/finance/AGENTS.md` get one new line.
- Web only; no Android impact. Nothing is posted or changed by viewing.

## Optional ideas
- Upload the gateway's own payout report so the payments in each payout are matched exactly instead of proposed. I have not checked whether Stitch offers this through its connection; earlier reconciliations used a downloaded report.
- A holding account ("Gateway funds in transit") so Bank only moves when the deposit arrives. More correct in accounting terms, but it changes how every payment is posted at every club.
