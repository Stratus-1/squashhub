# Club ladder: Active players only, Unranked list and admin-set Rating

## What changes for admins (Club Admin → Ladder settings)

Two main switches at the top: **Ladder active** and **Rating active**, each on or off independently. When one is off, its settings and column are hidden and nothing moves it. Rating starts off.

Then one simple card with three sections:

**1. Who is on the ladder**
- Switch: **Only active players on the ladder** (default OFF, so nothing changes until a club turns it on).
- When ON, members with no recorded games (no SquashHub tournament, league or challenge result, and no SportyHQ or other imported results) appear in a separate **Unranked** list below the ladder.
- An admin adds an Unranked player to the ladder with **Add to ladder**, choosing a position (default: bottom). Players are never removed or deleted. Turning the switch OFF shows everyone as before.
- **Unranked → Ladder rule** (admin picks one):
  - *Manual only*: the admin adds each player.
  - *Challenge only*: an Unranked player may challenge the bottom player(s) and enters the ladder by winning (or at the bottom after playing).
  - *After X results* (default 3): the player joins the bottom of the ladder automatically once they have X results from the ticked sources.
  - **Auto apply / Admin approval** switch: with Auto apply the player joins straight away. With Admin approval they wait in a "Ready to join" list until an admin approves.
  - Counts include results from before the rule was switched on, but nobody is placed until the admin saves the rule. A preview lists who would join.

**2. Rating scale**
- Two numbers set by the admin: **Top rating** (default 1000) and **Lowest rating** (default 600).
- The starting rating is spread evenly from top to bottom by current ladder position.
- **Unranked rating rule** (admin-set): new or Unranked players start at the lowest rating and show "Provisional" until they have X rated results (default 3) at competition level (only sources ticked under Rating). Then they become fully rated.

**3. What moves Ladder and Rating**
A simple table of ticks:

```text
                          Ladder   Rating
Challenges                  [x]      [x]
League – Singles            [ ]      [x]
League – Doubles            [ ]      [ ]
Tournament – Singles        [ ]      [x]
Tournament – Doubles        [ ]      [ ]
```
- Each row also has an **Auto apply / Admin approval** choice that covers both ladder and rating changes. This reuses the existing per-source approval settings.
- These are suggested defaults only. Tournaments can be set to change Rating but not Ladder, as you proposed.
- The existing ladder sources and approval steps for challenges, club leagues, system leagues and tournaments stay in place. The table replaces those scattered switches with one view and adds the Singles/Doubles split.

## What players see
- The ladder shows each player's rank and rating. Unranked players appear under an **Unranked** heading with no position.

## Safety
- Turning switches on never reshuffles the ladder. Hiding inactive players closes the gaps only in what the ladder shows. Saved positions stay as they are until an admin confirms **Apply compacted order**. That step shows a preview first and follows the ladder rule that bulk moves need confirmation.
- Ratings never change past results or balances. Turning on Rating starts from today, with nothing backfilled.
- Riverside pilots this first, then it rolls out to all clubs.

## Technical details
- `ladder_configs` gains: `rating_enabled boolean default false` (the ladder switch reuses the existing `is_active`), `active_only boolean default false`, `unranked_entry_mode text default 'manual'` (manual|challenge|after_results), `unranked_entry_results int default 3`, `unranked_entry_approval text default 'admin'` (auto|admin), `rating_provisional_results int default 3`, `rating_top int default 1000`, `rating_bottom int default 600`, and source flags split by singles and doubles for ladder (`ladder_from_league_doubles`, `ladder_from_tournament_doubles`; the existing flags then mean singles) and for rating (`rating_from_challenges`, `rating_from_league_singles`/`_doubles`, `rating_from_tournament_singles`/`_doubles`). The changes only add columns.
- New `club_member_ratings` table (club_member_id, club_id, rating, updated_at) plus `club_member_rating_history`. It is club-scoped under RLS, ladder admins can write it, and members of the same club can read it. Ratings are never stored on profiles.
- "Has stats" = any `club_champs_matches`, league rubber or challenge result, or an imported external result (SportyHQ via `external_ids`/imported matches), worked out by one security-definer view `club_member_activity`.
- `apply_ladder_result` reads the split flags so doubles never moves the ladder unless that box is ticked. A new `apply_rating_result` uses an Elo-style change (K-factor fixed for now) clamped to the admin's scale, and is called from the same result hooks.
- UI: `LadderTab.tsx` settings card, plus an Unranked section in the ladder view; `use-ladder-config.ts` is extended.
- Tests: active/unranked classification, the ticks for each source/format (doubles is blocked when unticked), rating clamping, and starting-rating spread by position.

## Optional ideas (not included)
- Automatically mark players inactive after X months without a game.
- A rating-based seeding option for tournaments.
