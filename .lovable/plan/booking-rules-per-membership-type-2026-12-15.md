# Booking rules per membership type

## Goal

Make court booking rules easy to control and hard to miss by moving them into two tabs, with one table for peak hours and one for normal hours, each with a row per membership type. Every club keeps exactly the settings it has today.

## What the admin sees

Courts → Booking rules gets two tabs.

### Tab 1: Club setup (the same for everybody)

- Slot length and court booking hours
- Peak hours per day
- Minimum balance to book
- Same-time bookings on different courts
- Member-created events
- Court lights and arrival check
- Attendance review (the no-show list)

### Tab 2: Rules per membership type

Peak hours table:

```text
Membership type | May book | Peak games | No limit   | Cancel in the    | Late-cancel | No-show
                | in peak  | per day    | on the day | last slot before | penalty     | penalty
----------------+----------+------------+------------+------------------+-------------+--------
Club standard   | Yes      | 1          | No         | With penalty     | R50         | R50
Premium         | =        | =          | Yes        | =                | =           | =
Scholar         | No       | -          | -          | -                | R20         | R20
Honorary        | =        | =          | =          | Allowed          | R0          | R0
```

Normal hours table:

```text
Membership type | May book | Games per day | Days ahead he   | Back-to-back
                |          | (total)       | can see & book  | slots
----------------+----------+---------------+-----------------+-------------
Club standard   | Yes      | 3             | 7               | club rule
Day             | =        | 1             | 3               | =
```

## Rules

- The Club standard row holds the club's rule. Every membership type follows it ("=") until a cell is changed. Changed cells are highlighted and each row has "Back to standard".
- Existing settings stay intact: the Club standard row is filled from what each club has saved today and no membership type starts with a change, so every club behaves exactly as now and nothing is set up again.
- Mixed pairs: the booker's membership type decides. A Premium member may book a peak slot with a junior; the junior cannot book that slot himself.
- Penalties: each membership type has its own late-cancel and no-show amount (for example Premium R50, Scholar R20, Honorary R0). The penalty is charged at the amount of the member who is charged today.
- Enter once, applies to all: an amount or choice typed into the Club standard row (for example the late-cancel or no-show penalty) applies to every membership type straight away. The admin then changes only the types that differ; those cells keep their own value when the standard changes later.
- Cancel in the last slot before a peak game has three choices per type: Allowed, Allowed with penalty, Not allowed.
- Clubs that book through GoBook see one tick, "Apply GoBook rules", instead of the tables. The full tables are for clubs that book in SquashHub.
- Penalty columns show only where the club uses SquashHub court lights, as today.
- Admins and people with the unlimited-bookings permission stay exempt. Events, league and tournament games stay outside these rules.
- Visitors with a pass follow the Club standard row.
- The two "young players together" age rules (per court and peak) stay as they are. Retiring them is a later decision once the tables are in use.

## Club examples

- Uitsig: "No limit on the day" is on for everyone today. Set the standard to No and tick it for Premium only.
- Durbanville: set "May book in peak" to No for Junior, Junior League, Family Jnr 1, Family Jnr 2 and School. Confirmed: Durbanville books through GoBook, so it has only the "Apply GoBook rules" tick for now and this setup applies once its bookings are made in SquashHub.

## Build order

1. Storage for the per-type changes and the new two-tab screen showing today's values. Nothing behaves differently.
2. Apply the rules wherever a booking is made or cancelled: web app, Player app, bar counter, and the late-cancel and no-show charges.
3. Tests for each rule, then a pilot at Uitsig.
4. Reminder to Willem to roll out to the other clubs.

## Technical details

- New table `club_booking_category_rules` (club_id, fee_category_id, nullable override columns: peak_allowed, max_peak_per_day, peak_limit_off_same_day, max_per_day, advance_days, late_cancel_mode, late_cancel_penalty, no_show_penalty, back_to_back). Null means "follow the club standard". Club-scoped RLS: admins and the Courts permission write; members read their own club.
- The club standard keeps living in the existing `clubs` columns (`max_bookings_per_day`, `max_peak_bookings_per_day`, `peak_limit_off_same_day`, booking window, late-cancel and penalty settings), so no data is moved and existing behaviour is the default.
- One security-definer resolver, `booking_rules_for_member(member_id)`, returns the effective rule set (override, else club standard). The existing booking trigger, `mobile_booking_create` checks, counter booking functions, `mobile_player_club_context`, the late-cancel outcome and `_post_booking_penalty` read from it rather than from the club columns directly.
- "Booker's type decides" applies to peak_allowed; the existing per-player daily and peak counts keep counting for both players.
- Web checks in `use-data.ts` / `Bookings.tsx` read the same resolved rules so the screen and the server agree.
- GoBook clubs (`clubBooksThroughGobook`) skip the resolver's overrides; the UI shows the single tick.
- Tests: resolver inheritance, Uitsig Premium same-day case, junior blocked as booker but allowed as opponent, per-type penalty amount, GoBook club ignores overrides, unchanged behaviour with no overrides.

## Optional ideas

- A row for visitors with a pass.
- Replace the age-based young-pair rules with membership-type ticks.
- Per-member override of a membership type's rule.
