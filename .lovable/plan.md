# Temporary membership and dated visitor passes

## What you decided
- A temporary member chooses 1 day, 3 days or a month, plus a start date, on the application.
- Admin approves, then he pays, then he can book.
- Every later period needs admin approval again.
- Visitors stay separate and keep buying passes, now with a chosen start date.
- A month runs a full month from the start date (10 March to 10 April).

## How it works today (checked)
- Visitor passes (day, 3-day, month) take their price from Fees. They run 24 hours, 72 hours or one month from the moment the pass becomes active; the visitor cannot choose a start date.
- A visitor pays first; admin approval is only needed where the club switched it on.
- There is no temporary member role. Roles are member, visitor, staff, captain and admin.
- A normal membership application has no start date, and approval requires a membership type to be chosen.
- No club has a temporary membership type in Fees yet.

## What will be built

### 1. Fees: temporary membership types
- Each club's Fees gets three new membership types, switched off until the club turns them on: Temporary 1 day, Temporary 3 days, Temporary month. The club enters the price for each. A switched-on type with R0 is a deliberate free period.
- They are separate from the three visitor pass lines, so a club can price temporary members and visitors differently.
- They are not yearly memberships: no renewal invoice, no pro-rata, no monthly payments, no early payment bonus, no family options, no age moves.
- They appear in the booking rules matrix like any other membership type, so a club can set peak access, solo bookings, minimum balance, penalties and light rates for temporary members.

### 2. Dates
The period follows calendar days at the club, not hours from payment.

```text
Start 10 March
1 day    -> may book 10 March               ends 11 March
3 days   -> may book 10, 11, 12 March       ends 13 March
Month    -> may book 10 March to 9 April    ends 10 April
```

- The start date is today or later, chosen by the applicant or visitor.
- He can only book courts on dates inside his period, and only once it is approved and paid.
- Fees, the member list and his own screen show "Valid from ... to ...".

### 3. Applying as a temporary member
- The club's sign-up page gets a "Temporary member" choice beside the normal application, shown only when the club has at least one temporary type switched on.
- He fills in the normal application details, picks the period (with its price) and the start date.
- He gets the new role Temporary member. Until a period is approved and paid he cannot book and does not appear in booking lists, the same as a visitor without a pass.
- The committee is told through the existing "new membership application" email, which will also show the period and start date.

### 4. Approval and payment
- The application appears with the other pending applications, marked "Temporary member", with the period, start date and price. Admins and people who may approve members can approve or decline, and may move the start date when approving (for example when approval came late).
- On approval the fee is added to his account; nothing is charged before approval, so a declined applicant owes nothing.
- He pays by card from his account screen. Once paid, the period is live from its start date. A free period is live on approval.
- If he has not paid when the period ends, the unpaid fee is removed and the period lapses.

### 5. Further periods
- When no period is running or waiting, a temporary member sees "Request another period": period, start date, price.
- It goes to the admins as a new request and nothing is charged until they approve it. Then he pays and can book.
- He never becomes a full member this way; moving to full membership stays a normal application.

### 6. Visitors
- Buying a pass now asks for a start date, and the pass follows the same calendar-day rules above instead of 24/72 hours from activation.
- Everything else stays: prices in Fees, pay first, club approval only where the club requires it, committee email once paid.
- Passes already bought keep the dates they have.

### 7. What does not change
- Booking rules, light fees and penalties for existing members.
- Existing visitor pass prices and the approval switch.
- Door access and lights follow the booking as now; a temporary member with a live period is treated like a member for his own bookings.
- The Android Player app reads the same server rules, so it follows automatically; any screen there that lists roles will be checked.

## Emails
- The committee application email gains two lines (period, start date).
- Two messages to the applicant are needed: "approved, please pay" and "request declined". I will send you test copies with their links first and switch nothing on until you approve.

## Checks before it is called done
- Tests for the date rules (1 day, 3 days, month, month-end starts such as 31 January).
- Tests that a temporary member cannot book before approval, before payment, before the start date or after the end date, and can book inside the period.
- Tests that each new period needs approval and that a declined request charges nothing.
- Signed-in check at Riverside of the application, approval, payment and booking screens on phone and desktop.
- Existing visitor pass tests keep passing.

## Rollout
- Built for all clubs but switched off everywhere: nothing shows until a club turns a temporary type on in Fees.
- Trial at Riverside first, then I remind you about the other clubs.

## Technical details
- Add `temporary` to the `club_member_role` enum; audit every place that treats `visitor` specially (about 40 screen files plus booking, ladder and mobile functions) and decide per place whether temporary follows member or visitor behaviour.
- `member_fee_categories`: new nullable `temporary_period_kind` (`day` / `three_day` / `month`), seeded inactive per club like `seed_visitor_pass_fee_categories`; excluded from renewal, age-move, family and recurring logic the same way `visitor_pass_kind` is, but included in the booking matrix and `_club_booking_rules`.
- Reuse the pass engine: `club_visitor_passes` gains `requested_start_date date` and a `kind_source` (`visitor` / `temporary`); `visitor_pass_sync` sets `valid_from` = start date 00:00 club time and `valid_until` = start + 1 day / 3 days / 1 month. `visitor_pass_duration` and `computeValidUntil` change together.
- Temporary flow order differs from visitors: new status path `pending_approval` -> `pending_payment` -> `active`; the fee row (`fee_type` `temporary_membership`, posted to membership income) is created in the approve step, not at request time.
- New RPCs: `temporary_request_period(member, kind, start_date)`, `admin_decide_temporary_period(pass, approve, start_date, reason)`; `visitor_purchase_pass` gains `p_start_date`. `review_membership_application` delegates to the temporary approval for temporary applicants.
- Booking gate: a `temporary` member may book only when the booking date falls inside a live period; enforced in the shared booking triggers, `mobile_booking_assert_ready` / `mobile_booking_availability`, counter bookings and `member_booking_eligibility`; `club_bookable_visitors`-style filtering keeps periodless temporary members out of opponent pickers.
- Expiry of unpaid periods handled on read plus the existing pass sync, with a ledger reversal like `admin_decide_visitor_pass`; no new scheduled job.
- Additive migrations only; types regenerated; `ARCHITECTURE.md`, issue log and `src/lib/bookings/AGENTS.md` updated.
