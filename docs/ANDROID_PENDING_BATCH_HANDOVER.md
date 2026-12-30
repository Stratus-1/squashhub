# Android Player — latest collected batch for Daniel (SENT)

Status: Willem authorised inclusion with the reissued Nelspruit batch on 22 Dec 2026 at 12:02 UTC. Sent as items 4–6 in the same public-channel message; Slack update accepted. Link: https://stratus-software.slack.com/archives/C0CUMGWL1CK/p1797940894863999. Android implementation, release and physical checks await Daniel.

## 1. Courts schedule: name the event, tournament or league — not the person who created it
Seen on CSIR, Thu 24 Dec, 17:00, both courts: the card reads "Willem Pretorius / 18:00 · vs CSIR Squash — Thursday Socials · match".
Saved booking (checked): `source = club_event`, `guest_name = "CSIR Squash — Thursday Socials"`, `booking_type = match`, `club_member_id` = the organiser, 17:00–18:00.

Required (same as the PWA court grid, `src/lib/bookings/booking-presentation.ts` and `src/pages/Bookings.tsx`):
- Club event (`source = club_event`): title line = event name + " – Event", e.g. **Thursday Socials – Event**. Take the text after " — " in `guest_name` (drops the club name in front); do not add "– Event" twice when the name already ends in "Event". Never show the organiser's name, "vs" or "match".
- Tournament (`external_id` starts with `champ:`): title = the tournament game (competitors), tournament/category name as the second line; never the booking's member name.
- League (`guest_name` contains "league" or "round N"): title = league label, e.g. "1st League R3 · Home v Away".
- Ordinary member bookings stay as they are.

Server: `guest_name`, `source`, `external_id` are already in `mobile_booking_row_payload`. The tournament name and competitors are NOT in that live payload yet (the PWA adds them from the game). On 22 Dec an additive server patch was prepared and isolated-tested in `supabase/tests/mobile-booking-tournament-titles/migration.sql`, adding `champ_compact_title`, `champ_title` and `champ_context` to the existing row and home builders. It is NOT applied or deployed; external GCP/Firebase relay pass-through remains unconfirmed.

## 2. Courts schedule: remove the time from the booked card
The "18:00 ·" on the card (the booking's end time) is not wanted. The row already shows the slot; remove the time from the card text.

## 3. Events: full creation and management for the organiser, as the PWA does
Android must let an event organiser do everything the PWA does. PWA behaviour to match:
- Create: 3-step wizard (what/when, courts and slots from the club's court setup, who is invited); once-off or weekly with a number of occurrences; open-to-join or invited members; light-fee choice (organiser pays / shared among attendees / club pays — club pays only for club management).
- Ordinary members may create events within the club's limits (standard 1 a month, at most 4 occurrences), enforced on save by `guard_member_club_event`.
- Open and edit an event: title, times, courts, invited members; adding ticks invites, unticking removes through `event_invitations_remove` (past days kept).
- Invitations: send / resend, reminder per event day (`event_instance_reminder`), reset (`reset_event_invites`), join / leave (`join_club_event`, `leave_club_event`), replies per event day (`event_instance_rsvp`).
- Visiting players: search and add (`event_guest_search`, `event_guest_add`, `event_guest_add_new`), remove (`event_guest_remove`), choose who pays (`event_guest_set_payer`), invite by email (`event-guest-invite`), status (`event_guest_invite_status`).
- One date's courts: `event_court_release_options`, `event_release_courts`, `event_restore_court`.
- After each event day, fee distribution: `event_lights_pending` → organiser confirms who attended (`event_lights_attendance`) → `event_lights_settle` shares all the event's courts equally among those ticked (nobody ticked = organiser pays). A negative member account never blocks this.
- Visiting players' record book (organiser only): `event_guest_ledger`, `event_guest_payment_add`, `event_guest_payment_remove`, `event_guest_pay_link`.

Decision confirmed by Willem, 22 Dec 2026: **Open the existing event page**. Do not recreate organiser management as native screens or add parallel Player organiser APIs.
- Android's Events entry opens the club's existing `/events` page for listing and creation; opening a specific event goes to `/events/:id`.
- Use the organiser's own club/member identity and existing web permissions. Never substitute an admin identity or weaken sign-in to make the page open.
- Daniel must verify the Android-to-web sign-in transition; a native session is not assumed to be a web session. If sign-in is needed, use the existing web sign-in and return to the intended event page.
- On a phone, verify creation, opening, Edit event, recipient additions/removals, visiting players, one-date court changes, weekly attendance and fee distribution, and the organiser's visiting-player record book. Return to Android and refresh the event list after changes.

Server status: the existing PWA screens use the organiser's own SquashHub login and existing saves/RPCs. No new organiser API is requested by this choice. Android implementation and phone checks remain with Daniel; this is a sent handover, not an implemented Android change.

Untested: nothing here was changed or tested on Android; no server change made for items 1–3.

## Held addition — 30 Dec: play-by tournament blocks and free slots
Collect for Willem's consolidated end-of-day message; do not send separately.
- Main web: Stages & scheduling can reserve tournament-only player blocks with normal court-slot or independent 30/40/etc intervals; no timed draw allocation. Embedded organiser PWA pages inherit it.
- Courts PWA: explicit Free tournament slot / No light fee labels, original day/court retained on opening the fixture picker; other ordinary paid times remain available. New block booking uses its encoded interval, not the normal slot length. Unused later holds remain available.
- Lovable Cloud migration 0831 is live: existing lighting-rate function returns zero only for a real match-linked booking consuming its exact tournament-owned player block. Native callers must keep existing match/club identity and self_schedule_champ_match authorization. No general free-light setting, no old charge reversal.
- Daniel: native grid/picker must distinguish empty `sbs:<plan>:player-block:...:<minutes>` holds from taken match bookings; use that interval inside these holds, keep normal court slots outside, open the participant's existing fixture, refresh after booking. Do not create ordinary/free bookings or bypass permissions. Verify payload availability before implementation.
- Tests: 86 web checks and isolated live-function SQL pass; synthetic desktop/phone booking request used 40 minutes. No native code changed; native payload, physical lights, real member charge and concurrent booking paths untested. Web not published; no real blocks created.

## Held addition — 30 Dec: CSIR first-use opponent contact choice
Collect only; do not send separately. Web Settings pre-ticks sharing only for current CSIR members with available=true, age_known=true, minor=false and updated_at=null from get_contact_sharing. No sharing until explicit Save; saving No must remain possible and preserve the unticked choice on reopen. Existing choices, minors, unknown ages, other clubs and activation unchanged. The saved choice remains person-wide. No API/schema/permission changes; native code untouched. Twelve web tests pass; real member Save, browser and native phone checks untested; not published. Daniel should retain these same rules if native offers this preference, not auto-enable contacts.

## Held addition — 30 Dec: normal-slot selection for play-by block windows
Web Stages & scheduling now chooses First slot / Last slot (included) from normal club court slots, showing each full range, instead of typed times. Last slot saves its end; the independent game interval remains. Embedded PWA inherits it. Existing saved off-grid values stay intact until an organiser changes them. No API/schema/native code changes. Sixteen focused tests and synthetic unsaved desktop/phone editor checks pass; live saving/physical Android untested, web not published. Collect only for the authorised consolidated batch.

## Held addition — 30 Dec: per-block Book now / Remove
Embedded organiser PWA now has per-block Book now (save setup first) and Remove (confirmed, persists grouped-stage removal and releases unused holds). Book targets only the block from the canonical shared grid, keeping other bookings. Remove protects player/started/shared independent reservations; failure keeps row for retry. No native/API changes; 24 web tests and intercepted desktop/phone removal pass. Real booking, physical Android and charges untested; web not published. Collect only.


## Held addition — 30 Dec: club league captain visibility
Collect only, do not send separately. Web Club Admin Members now filters Club league captains and shows a labelled crown. Member Communications offers League captains only with a named recipient preview. Captain status follows the club’s current/future unarchived team appointments (leagues.captain_member_id or registration is_captain), never old role labels or another club. No new permission, native API or appointment changes. Existing embedded PWA inherits these controls; if native later exposes them it must share the same projection, not maintain a separate captain flag. Sender deployed; web not published. 53 focused tests and synthetic signed-in desktop/phone checks pass. Real sending and native/physical phone checks untested; no messages sent.


## Held addition — 30 Dec: free court slots name their tournament
Collect only, do not send separately. The embedded Courts PWA now labels an empty tournament block with the tournament's own name ("Free Club Champs 2027 slot") instead of "Free tournament slot", read from the hold's saved external_booker_name. Wording only: no new field, API or charge rule, and a hold without a name keeps the generic wording. 38 web tests and intercepted signed-in desktop/phone checks pass. Physical Android and real bookings untested; web not published.

## Held addition — 30 Dec: selected court-block feedback
Collect only, do not send separately. Embedded tournament setup now shows Book/Remove progress and completion/error only inside the selected court block. No native API, booking authority, light fee or reservation-selection change. 18 focused web tests pass; desktop/phone browser checks use synthetic blocks and a deferred callback. Real booking and physical Android untested; web not published.

## Held addition — 30 Dec: direct tournament setup card shortcut
Collect only, do not send separately. Embedded Club/Association tournament list places Manage and Edit tournament setup in a separate coloured row below main actions. Edit uses saved Step-by-Step setup and keeps the entered-player warning. Existing legacy/Diamond/completed-card behaviour unchanged; no native API or data rule change. 13 focused tests and intercepted signed-in CSIR desktop/phone checks pass. Web not published; real saves and physical Android untested.

## Held addition — 30 Dec: court block booking state
Collect only, do not send separately. Web tournament setup shows each court block's live booking state and releases all unused plan reservations when a block is removed. No native API, booking authority or light-fee change. Real booking and physical Android untested; web not published.

## Held addition — 30 Dec: independent category main rounds
Collect only, do not send separately. Embedded organiser PWA adds New round for and preserves independent equal-number category stages through explicit roundGroupId in saved answers; legacy groups stay unchanged. Stage/timeline badges use actual round names. No native API, scoring, booking or fee changes; native setup editors, if any, must preserve the additive roundGroupId rather than merge by name. Desktop/phone preview checks passed without saving; real persistence and physical Android untested. Web not published.

- (Held, 30 Dec 2026) Category renames: web now shows the organiser's current category name ("Mens A") instead of the stored key ("Mens A 2 · Singles") via `answers.categoryLabels` + `originalStructure._unit_keys` (same rule as SQL `tournament_group_display_label`). Android should apply the same display rule where it shows `group_labels`; identity stays the stored key. Play-by rounds are no longer given times by the web draw; no API change. Untested on Android.

- (30 Dec 2026, collect only) Free tournament slot tapped on Courts: the web now always asks which game the booking is for, naming both players, even with one unbooked game. Web only, in preview, not published. Check: if the Player app lets a member tap a free tournament slot, it should ask the same question. Untested on Android.
