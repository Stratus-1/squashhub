# League players: one simple rule from club to regional league

## What I found

- The block on My Account ("Joined league associations – Inactive – Fees pending allocation – Pay the league fee to become active") looks for a fee on the association's own books, not at the club's league fee. Clubs charge their league players from their own Fees setup, so this block reads the wrong place and can stay "Inactive" for a member who is in a team and up to date.
- The club's league fee already has one home: Fees, the league fee line per association (amount, separate ladies amount, and when to invoice: when a player is placed in a team, or at the end of the season). Placing a player in a team already creates one unsent invoice per season in Annual Renewals where the club chose that timing.
- "Is this person a league player?" is answered today in three places that do not agree:
  1. a "plays league" tick on the member (set from sign-up, onboarding, Profile, Edit member, the ladder page, imports),
  2. the member's league number with the association (NSA / NSF number),
  3. being placed in a league team for the season.
- Live figures for 2026 show the gap, for example: CSIR 53 ticked / 50 with a number / 48 in a team; Irene 132 / 74 / 74; Durbanville 39 / 10 / 81.

## The rule going forward

Three separate things, each with one home:

| Thing | Meaning | Who sets it | Where |
|---|---|---|---|
| League number | Permanent identity with the association (NSA/NSF number). Never deleted. | Association issues it; club or member may enter an existing one | Member record |
| "Would like to play league" | Interest only, for the coming season | The member (optional) | Profile and sign-up |
| Active league player | In a team or reserve list for that season | Follows automatically from the team | Club Admin, Leagues, Create League Teams |

Nobody ticks "active". A member is an active league player for a season exactly when the club has put him in a team (or reserves) for that season. Take him out of every team and he is no longer active; his league number stays. Reserves are active league players. A player may be placed and play without a league number.

League fees are separate from being active: each club charges its league players from its own Fees setup, at its own amount and time. Paying or not paying never switches "active" on or off.

## What is needed where

### Club Admin, Leagues, Create League Teams (the one place it happens)
- Club creates its teams for the year (existing screen, per season).
- Player pool on the side with three groups: "Would like to play", "Played last season", "All other members". Drag into a team or reserves.
- Dropping a player in a team makes him active for that season. No other tick anywhere.
- Player without a league number can still be placed; he shows "Number awaited" and the association sees him on its list to issue a number (or the club types the number he already has).
- "Start from last season's teams" to copy last year's teams as a starting point for a new season (new team records, last season untouched).

### Club Admin, Members
- "League" column and filter become read-only: shows the team for the current season, or blank.
- Edit member: keeps the league number field; the "plays league" ticks are removed and replaced by a line "In team: Men's 3rd League 2027" with a link to the team screen.

### Member: Profile and sign-up
- League block shows: league number, this season's team, and one optional tick "I would like to play league this season".
- Sign-up and onboarding ask only that same interest question, plus an existing league number if he has one. No fee, no "active".

### Member: My Account
- Remove "Joined league associations" and the "join a league association" card from this page.
- The club's league fee shows like any other invoice on the member's account, when the club has invoiced it. No "pay to become active" wording anywhere.

### Club Admin, Fees (unchanged, one small addition)
- The league fee line per association stays exactly as each club set it up: amount, ladies amount, and invoice timing.
- The line shows how many players are in teams this season and how many of them have been invoiced, with a link to the unsent invoices in Annual Renewals.
- Importing members no longer adds league fees from the old tick; league fees come only from the Fees setup and team placement.

### Member: home page
- One small line for league players: "League: Men's 3rd League 2027 · NSF0001". Members with interest but no team see "Waiting for your club to place you in a team".

### Regional league (association) pages
- Player list for the season is read from the clubs' teams: club, team, player, league number, with "Number awaited" at the top for the association to issue numbers.
- Team count per club comes from the same teams and feeds the association's existing team charge to the club.
- Nothing here depends on what a member has paid his club.

### Things that stay as they are
- League numbers and their history.
- Captains, lineups, fixtures, scorecards, substitution rules.
- Club Leagues (the club's own internal league) follow the same rule: in a team = active.

## Order of work

1. Remove the misleading My Account block (small, safe).
2. Give each club a "differences" list before anything changes: ticked but not in a team, in a team but not ticked, in a team without a number. Nothing is changed automatically; you or the club decide per list.
3. Make "active" follow the team for the current season, with the old tick kept in step behind the scenes so ladder, statistics, availability and fees keep working.
4. Player pool with drag-in and "Start from last season's teams" on the team screen.
5. Simplify Members, Profile, sign-up and the home page line.
6. Regional league player list and "Number awaited" queue.
7. Handover to Daniel for the Android Player app (where league status and the profile tick are shown).

Applies to all clubs at once. Step 2 gives every club its differences list first, so no member loses or gains league status unseen.

## Confirmed by you

- Keep the "I would like to play league" tick for members.
- A player may be placed in a team and play with no league number yet.
- Reserves are active league players.
- All clubs.
- Each club invoices its league players from its own Fees setup, in its own way and time.

## Technical details

- Source of truth for "active": `member_league_registrations` joined to `leagues` (`season_year`, `association_id`, `archived_at is null`). One SQL function, e.g. `member_league_status(member, season)`, read by web, association pages and `mobile_player_club_context`.
- `club_members.plays_league` and `enable_league_association_id` stay as a mirror maintained only by a trigger on `member_league_registrations`; all client and function writers are removed (Profile, MembersTab, LadderTab, ClubAuth, MemberOnboardingWizard, LeagueParticipationPicker, `provision-association-member`, `admin-allocate-member-leagues`, `bulk-register-visitors`, `nsa-seed-club-roster`). `MembersTab` import fee seeding stops reading `plays_league` for league fees. Club league fee = `league_associations.fee_annual` / `fee_annual_ladies` / `fee_invoice_timing`, unchanged; team-placement invoicing unchanged.
- Interest: new nullable `club_members.league_interest_season int` (same row, same access rules).
- `member_association_affiliations` unchanged; `active` there stops meaning "plays this season" and is no longer toggled from the UI.
- `JoinedAssociationsCard` and the My Account use of `JoinLeagueAssociationCard` removed; Dashboard use replaced by the status line.
- `provision-association-member` keeps its rule: never creates team rows; number allocation only.
- Tests: pure status rule (in team / reserve / archived season / other season), trigger mirror, differences report; DB tests for the status function.
- Update `ARCHITECTURE.md`, `src/lib/leagues/AGENTS.md` and the issue log when built.

## Optional ideas

- Member can withdraw his interest for the season with one tap, which notifies nobody and only removes him from the "Would like to play" group.
- Association page showing year-on-year player counts per club.
