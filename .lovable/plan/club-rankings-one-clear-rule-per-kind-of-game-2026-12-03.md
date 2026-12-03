# Club Rankings: one clear rule per kind of game

## What exists today (confirmed)

- Club Ladder settings has "What moves the club ladder" with a switch and approval choice for Ladder challenges, Tournaments, Club Leagues and System Leagues, plus "When challenger wins" (swap / take the spot).
- A separate "Rating active" block has its own switches for which kinds of games count for the rating.
- The two blocks do not refer to each other, so it is unclear what a result does to the position and to the rating.
- The "Seed & activate ratings" card says ratings will decide the order, but that step is still a preview only.

## The new layout

Replace both blocks with one table, "What each kind of game does". One row per kind of game:

```text
Kind of game            Effect
----------------------  ---------------------------------------------
Ladder challenges       [ Position first, rating follows        v ]
Tournaments - singles   [ Rating applies, ladder follows rating v ]
Tournaments - doubles   [ No effect                             v ]
Club Leagues - singles  [ Rating applies, ladder follows rating v ]
Club Leagues - doubles  [ No effect                             v ]
System Leagues - singles[ Rating applies, ladder follows rating v ]
System Leagues - doubles[ No effect                             v ]
```

Each row offers three choices, with a one-line explanation shown beside the selected one:

1. **Rating applies, ladder follows rating** - "Both players' ratings change by the standard formula (at most 10 points). A player moves up only when his rating passes the player above."
2. **Position first, rating follows** - "The winner takes the loser's position and everyone between moves down one. The winner's rating is then set just above the player he replaced, so the ladder and the ratings agree."
3. **No effect** - "The result is recorded but changes neither position nor rating."

Each row keeps its existing approval choice (apply automatically / wait for admin approval).

Below the table, the challenge rules stay as they are, since they only decide who may challenge whom: pyramid or normal ladder, how far up a player may challenge, same-row rule, accept within, play within, maximum open challenges, rematch cooldown. "When challenger wins" is removed because the table row now decides it.

## How "Position first, rating follows" works

- Only applies when the lower-placed player wins.
- The winner moves into the loser's position; the loser and everyone between them move down one place.
- Only the winner's rating changes: it is set halfway between the rating of the player now directly above him and the player he replaced (if he takes position 1, the old top rating plus 1 point).
- Nobody else's rating changes, so the rating order and the ladder order stay identical.
- The change is recorded in the rating history as a "position adjustment" with the challenge it came from, separate from formula changes, so it can be audited and reversed if the result is reset.
- If the higher-placed player wins, nothing moves.

## Defaults when a club has seeded ratings

- Ladder challenges: Position first, rating follows.
- Singles tournaments, Club Leagues and System Leagues: keep whatever the club has switched on today, mapped to "Rating applies, ladder follows rating"; anything off becomes "No effect".
- All doubles rows: No effect.
- Per-tournament and per-league "Affects ratings" overrides keep working and can only switch a single event off or to end-of-event.

Clubs that have not seeded ratings keep today's behaviour and see the table with a note that the rating choices become available after "Seed & activate ratings".

## Things to be aware of

- A position adjustment can move a rating by far more than 10 points. This is deliberate and only happens through a challenge with that option chosen.
- Ratings are meant to be shared per player across clubs later. A position adjustment at one club would then change the player's rating at his other clubs too. Until shared ratings are approved, the adjustment stays inside the club.
- Doubles has no individual rating formula yet, so the doubles rows offer only "No effect" for now and are shown greyed with "Doubles ratings not available yet".

## Rollout

- Riverside first (old points already stopped there), then Nelspruit after its pending rating proposal is decided, then the other clubs on your approval.
- No existing ladder positions, ratings or pending proposals are changed by the settings change itself.

## Technical details

- Settings: add one effect column per row on the existing ladder config (values `rating`, `position`, `none`), backfilled from the current "moves ladder" and rating switches; old columns kept and marked deprecated.
- Pure rule in `src/lib/ratings/` for the position adjustment (midpoint, top-of-ladder case, no-op when the higher player wins), with unit tests using the examples above.
- `apply_ladder_result` stays the only path that moves positions; it reads the row's effect. For `position` it moves the ladder then writes one rating-history row of kind `position_adjustment`; for `rating` it calls the existing service-only score-based writer and re-orders by rating; for `none` it does nothing.
- Reset game / result correction reverses the matching history row (stale-checked, audited).
- UI: `LadderConfigCard.tsx`, `LadderActiveRatingSettings.tsx`, `RatingLadderSettingsCard.tsx` merged into the single table; `RatingSeedPreviewCard.tsx` wording updated.
- Ordering by rating after activation is done server-side behind the existing activation gate; the ladder immutability guard treats rating-driven reorders as an allowed, flagged source.

## Optional ideas

- A cap on how many places a challenge winner may jump in one game.
- A small preview under the table: "If position 12 beats position 8 today, this is what happens."
