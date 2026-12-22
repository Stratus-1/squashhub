# Android Player — next batch for Daniel (COLLECTING, NOT SENT)

Status: being collected at Willem's request (22 Dec 2026). Send as one Slack message only when Willem says the list is complete.

## 1. Courts schedule: name the event, tournament or league — not the person who created it
Seen on CSIR, Thu 24 Dec, 17:00, both courts: the card reads "Willem Pretorius / 18:00 · vs CSIR Squash — Thursday Socials · match".
Saved booking (checked): `source = club_event`, `guest_name = "CSIR Squash — Thursday Socials"`, `booking_type = match`, `club_member_id` = the organiser, 17:00–18:00.

Required (same as the PWA court grid, `src/lib/bookings/booking-presentation.ts` and `src/pages/Bookings.tsx`):
- Club event (`source = club_event`): title line = event name + " – Event", e.g. **Thursday Socials – Event**. Take the text after " — " in `guest_name` (drops the club name in front); do not add "– Event" twice when the name already ends in "Event". Never show the organiser's name, "vs" or "match".
- Tournament (`external_id` starts with `champ:`): title = the tournament game (competitors), tournament/category name as the second line; never the booking's member name.
- League (`guest_name` contains "league" or "round N"): title = league label, e.g. "1st League R3 · Home v Away".
- Ordinary member bookings stay as they are.

Server: `guest_name`, `source`, `external_id` are already in `mobile_booking_row_payload`. The tournament name and competitors are NOT in that payload yet (the PWA adds them from the game). Server addition pending Willem's decision.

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

Server status: all of the above are live for the PWA and run under the organiser's own SquashHub login; several steps (create, edit, courts, bookings) are direct saves checked by database rules, not single service calls. The Player service today only has the event list with attendance and the attendance reply (`events[].attendance` on `mobile_player_home_payload`). Organiser routes for the Player service do not exist yet — pending Willem's decision whether SquashHub adds them or the app opens the existing event page.

Untested: nothing here was changed or tested on Android; no server change made for items 1–3.
