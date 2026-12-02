# One "Dates, courts & times" page in Manage Tournament

## Goal
One place, and one saved record, for a tournament's days, courts and playing hours. Organisers change it from Manage Tournament (just before Generate draw), and every screen reads the same record.

## What exists today (checked)
- Setup has two separate steps, "Dates" and "Courts".
- No Frills holds two copies of its hours: the setup copy says Friday 18:00–21:10, while the copy the Daily schedule places games from says 17:30–21:20. They have drifted apart.

## Decisions from Willem
- No Frills: the 17:30–21:20 copy wins; the setup copy is brought in line with it.
- Changing a day that is already released asks the organiser to confirm first.
- Planning covers once-off tournaments (weekend/week) and tournaments running over a period.

## What will be built

### 1. One page instead of two
"Dates, courts & times": one card per day with date, venue, courts and time slots, plus "Add another time slot" and "Add a day". Replaces the separate Dates and Courts pages.

### 2. It lives in Manage Tournament, before Generate draw
- Setup keeps only what is needed to create the tournament: start date (period tournaments) or the event days (once-off).
- "Edit setup" → dates/courts opens this same page, never its own copy.

### 3. One saved record
Capacity check, Generate draw, Assign courts & times, Daily schedule and the schedule import all read the same days record. Saving the page updates it in one step; the setup answers no longer keep a second copy that can differ.

### 4. The system adjusts, but only with approval
- A game imported or dragged outside the saved hours (e.g. 17:30 on a day starting 18:00): the review screen offers "Extend this day to 17:30"; never silent.
- Shortening a day or removing a court that still has games: the games are listed and the organiser chooses to move them to unassigned or keep the hours. Played or started games never move.
- Any change to a released day: confirmation naming the day and what players will see change. No messages are sent.

### 5. Both kinds of tournament
- Once-off (weekend or week): the day cards above.
- Running over a period (Club Champs): rounds with play-by dates, plus any fixed evenings (e.g. finals night) as day cards. Self-booked rounds need no day cards.

### 6. No Frills correction
Bring the setup copy in line with 17:30–21:20 on Friday (and 21:20 closing on the other evenings). No games, results, releases or messages change.

### 7. Provisional draw with per-day categories
- Generate draw becomes "Generate provisional draw". Before generating, each day card can carry its primary categories (e.g. Mens and Mixed on Monday, Ladies on Tuesday), the same choice the Daily schedule offers today.
- The provisional draw creates the games and places each category's games on its chosen days, with the usual court and player clash checks. Games that do not fit stay unassigned and are listed.
- Nothing is visible to players, no day is released and no messages are sent while the draw is provisional.
- The organiser then chooses one of two ways forward:
  - "Confirm final draw as is": the draw is final and all days are shown to players.
  - "Use daily release": the draw is final, and days are adjusted and released one at a time in the Daily schedule (drag, import, undo, as today).
- A provisional draw can be regenerated freely; once confirmed, changes go through the Daily schedule or the controlled amend route only.

## Order of work
1. Shared read/save helper for the days record, with tests (extend-hours offer, shrink with games, released-day confirm, played games protected).
2. The new page in Manage Tournament; setup's Dates and Courts steps point to it.
3. Daily schedule and import offer "extend hours" in their review.
4. Provisional draw with per-day categories, then the confirm / daily-release choice.
5. No Frills copies aligned.
6. Riverside first; then reminder to roll out to all clubs.

## Technical details
- Canonical record: `tournaments.beta_lifecycle.format_plan.days` (already read by `DailyScheduleSection`, `assumed-schedule.ts`, `step-draw.ts`). `beta_lifecycle.answers.days` becomes a mirror written only by the same explicit save, and setup hydration reads `format_plan.days` first.
- New pure module `src/lib/tournaments/day-plan-edit.ts`: diff of old/new days → affected games (outside windows / removed courts), blocked when status is played/in progress; `extendToFit(day, slot)` proposal.
- New component `DatesCourtsTimesSection` in `StepTournamentManagement`, reusing the existing day-card markup from `StepByStepBuilder` (cur === "Dates"/"Courts") so there is one editor.
- Save through one explicit organiser action (stale-checked, `can_manage_tournament`), moving displaced games via existing `champ_day_changes`; no writes on view or hydration.
- Period tournaments: stage/round dates stay in Stages & scheduling (`answers.stages`); the page shows them read-through and edits only fixed-day cards, so no second copy is created.
- Provisional draw: per-day primary categories saved on the day record (`format_plan.days[].categories`); the existing generator runs once, then `fillDay` + `inPrimaryCategories` place games per day; a `beta_lifecycle.draw_status` of provisional/final gates player visibility (reusing `hiddenFromPlayers`), and "Confirm as is" releases all days through `champ_daily_schedule_set`. Regeneration is allowed only while provisional and no game has a result.
- Pilot: Riverside gate per the tournament-pilot rule; AGENTS.md rule added for the single days record.

## Optional ideas
- Copy one day's courts and hours to other days.
- Show how many free slots each day has left on its card.
