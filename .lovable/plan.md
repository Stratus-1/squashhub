# Players from other clubs in an event

## What you asked for
Misfits Doubles invites players from other clubs. The organiser must be able to add them to the event, and their share of the court lights must be recorded and paid by the organiser, shown per visiting player.

## How it will work

### 1. Adding a player from another club
- On Create Event and Edit Event, under the member list, a switch: **Include players from other clubs**.
- Switched on, a search box appears. The organiser types a name (at least 3 letters) and any player registered on SquashHub at another club comes up as **Name – Club**, for example "Jan Smit – Durbanville Squash Club". Tapping adds him to the event.
- I chose the "type the name" route over ticking clubs first: it is one step, and the club next to the name is enough to pick the right person.
- Added players show in the invited list with their club name and a "Visiting player" label, and can be removed again.
- The search shows only the name and the club. No phone number, email, ID or balance of another club's member is shown to the organiser.

### 2. Invitations and replies
- A visiting player with an email address gets the same event invitation email, with the existing accept/decline link that works without logging in. His reply counts for that event day only, like everyone else's.
- A visiting player without an email address is simply on the list; the organiser ticks him afterwards.
- Visiting players appear only inside that event. They do not show in court booking lists or anywhere else in the host club (your visitor rule stays intact).

### 3. Light fees
- Nothing changes at lights-off: nothing is charged until the organiser confirms who played.
- The "Who played?" screen lists members and visiting players together, visiting players marked with their club.
- The total for all the event's courts is shared equally among everyone ticked, members and visiting players alike.
- Each member's share goes to his own member account, as now.
- Each visiting player's share goes to the organiser's member account, as a separate line per player, for example: "Court lights – Misfits Doubles (18 Dec 2026) – for Jan Smit (Durbanville)".
- Before submitting, the screen shows the organiser exactly what he will carry: "You will be charged R63.00 for 2 visiting players (R31.50 each)".
- Nobody ticked: the organiser pays everything, as now.

Example: 3 courts, R189 total, 6 played (4 members, 2 visiting). Each share R31.50. Four members pay R31.50 each; the organiser is charged 2 × R31.50 = R63.00 for the visiting players (plus his own R31.50 if he played).

### 4. The record per visiting player
- On the event, a **Visiting players' light fees** list: per event day, each visiting player, his club and his share, plus a running total per player across the event's days. The organiser can use it to collect from them himself.
- Club admins see the same list.

## Choices I made (say if you want them different)
- The host club's normal visitor fee is **not** charged for event visiting players; only the lights are shared. 
- Any organiser may add visiting players, including an ordinary member running his own event, because he is the one who pays for them.
- The other club's books are not touched: nothing is charged at the visiting player's own club.
- A visiting player who later joins the host club is not converted automatically; the organiser removes him and adds him as a member.

## Not included
- Visiting players paying their own share by card. This can follow later (a pay link per player), once you have seen how the record works.
- Players who are not on SquashHub at all. They must first be loaded at their own club, as you planned.

## Technical details
- Current state (confirmed): invitations live in `club_event_rsvps` / `club_event_instance_rsvps`, both keyed to `club_members`; `event_lights_attendance` and `event_lights_settle` join invitees with `m.club_id = ce.club_id`, so another club's member can neither be listed nor ticked today. `club_event_light_settlements` stores `attended_member_ids` / `payer_member_ids` only.
- New table `club_event_guests` (event_id, club_id of host, guest_member_id → the player's home `club_members` row, person_id, name and home club name snapshots, added_by); RLS: readable by the organiser, host club admins and the guest himself; written only through RPCs.
- New table `club_event_instance_guest_rsvps` (instance_id, guest_id, status) for per-occurrence replies, keeping weekly attendance occurrence-scoped.
- New table `club_event_light_guest_shares` (settlement_id, instance_id, guest_id, amount, charged_to_member_id) as the per-visitor record.
- RPC `event_guest_search(_club_id, _q)`: SECURITY DEFINER, caller must be an active member of the host club allowed to create events; min 3 characters, max 15 rows, active members of other clubs only, returns id, name, club name; excludes visitor-role and billing-exempt rows.
- RPCs `event_guest_add` / `event_guest_remove`: organiser, host club admin or Events permission; refuses a member of the host club.
- `event_lights_attendance`: adds a `guests` array. `event_lights_settle`: new `_attended_guests uuid[]`; split to the cent over members + guests; one `member_credit_transactions` line per guest on the organiser's account (same `event-lights:<instance>` reference); refuses guests when the organiser has no member account at the club; writes guest share rows and the audit entry. Chairman guard, once-only rule and 11 Dec cutoff unchanged.
- Extend `src/lib/events/light-fee-split.ts` and its test with the mixed member/guest case (R189, 6 players, organiser carries 2 shares); add a rolled-back database trial for the settle path.
- UI: `CreateClubEvent.tsx` (switch, search, guest chips), `EventLightsAttendance.tsx` (guest rows, organiser total), event detail list for the per-visitor record. Invitation email reuses the Communications engine and `event_invitation_links`, extended to carry a guest id.
- Shared web UI; no native sync, hardware, GoBook or payment-gateway changes. Add AGENTS rule, issue-log entry and memory line when built.
