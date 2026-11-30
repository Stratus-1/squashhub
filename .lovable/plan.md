# Day-by-day fixture allocation ("Plan a day")

## Goal
After the draw is generated, all games exist but are not tied to a night. The organiser picks which games play on a given day, drops them into that day's court slots (from Courts & Dates, e.g. Tue 1 Dec 18:00–21:10, 4 courts, 25-min slots), and can pull a game out and put another in its place before releasing that day.

## Where it lives
Manage Tournament → new section **"Daily schedule"**, under the existing Generate draw / Assign courts & times area. Only organisers see it.

```text
[ Day: Tue 1 Dec ▼ ]   28 slots · 22 filled · 6 free      [Auto-fill day] [Release day]

 Unscheduled games (filter: category, pool, pair)    | Court grid for the day
 ☐ Men A  Pair 3 v Pair 7                            | 18:00  C1 [game] C2 [game] C3 [ ] C4 [ ]
 ☐ Mixed B Pair 1 v Pair 4   ⚠ pair already plays    | 18:25  C1 [game] ...
   ...                                               | ...
```

## How it works
1. **Generate draw** creates all games as "Unscheduled" (no date/court) when the tournament is set to daily allocation. The existing "plan the whole tournament at once" option stays for those who want it.
2. **Pick a day** – the grid shows that day's slots from Courts & Dates.
3. **Add games** – tick games (or whole pairs: "all games for these pairs") and they fill the earliest free slots; or drag one onto a specific slot.
4. **Swap / pull out** – click a placed game → "Remove" (back to Unscheduled) or "Replace with…" (pick another game; it takes the same slot).
5. **Auto-fill day** (optional) – suggests games for empty slots, preferring pairs with most games left, never putting a pair on two courts at once and keeping a rest gap.
6. **Release day** – locks the day's list and makes it visible to players on Upcoming. Before release it is a draft only organisers see. Sending notices stays a separate, explicit "Send to players" action (no automatic messages).
7. After release, changes are still allowed for unplayed games; played or started games can never be moved.

## Checks shown while planning
- Pair already playing in that slot (blocked) or back-to-back (warning).
- Slots left vs. games left for the rest of the tournament ("62 games left, 84 slots left").
- Games still unscheduled on the last day (warning).

## Technical details
- Fixtures: reuse `club_champs_matches` date/time/court; "unscheduled" = null slot. Add nullable `day_released_at` per tournament-day in `tournaments.beta_lifecycle.daily_release` (no new table) so draft days stay hidden from players; Upcoming filter (`fixture-split.ts`) hides games on unreleased days.
- Slot generation reuses `assumed-schedule.ts` / `formal-stage-schedule.ts` slot maths (court windows ÷ match + break), honouring existing bookings and scheduled-fixture protection.
- Writes go through one authorised RPC (`champ_set_day_slot(match, date, time, court)` with manage permission, refuses played/started games and court clashes, audited); release via `champ_release_day`.
- Toggle `format_plan.scheduling.mode = 'daily'` chooses this flow; default keeps current behaviour. Pilot at Riverside first per rollout rule, then Uitsig.
- Tests: pair clash, played-game protection, replace keeps slot, unreleased day hidden from Upcoming.

## Open question
Should Uitsig No Frills (already fully timed) switch to this now, or keep its current timetable and use daily allocation for future tournaments?
