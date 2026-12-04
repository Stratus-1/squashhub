# Proposal: automatic court lights with arrival check (geofencing)

## What exists today (checked)

- Each member chooses "Lights on" per booking in the booking window; the lights are then scheduled on the Shelly relay for the booking's start and end.
- Location is already used for doors: the club's main door has its own saved coordinates and distances, and every extra Access device has its own separate coordinates. Lights have no location setting at all.
- Location is read by the member's phone while SquashHub is open. Shelly itself cannot see a phone; it only switches the relay.
- A peak no-show penalty setting exists separately and is not touched by this proposal.

## Proposed behaviour

### 1. One club location for everything
- New "Club location" card at the top of IoT / Shelly: coordinates (with a "Use my current position" button when standing at the club) and one default distance, 50 m.
- Doors, lights and all other Shelly devices of that club read this one location. Existing door coordinates are copied in as the starting value, so nothing changes for clubs already using door location.
- A device can still keep its own distance (e.g. door button 150 m, auto-unlock 30 m); only the coordinates are shared.

### 2. Lights always automatic (admin switch, Court rules)
- New switch "Lights go on automatically with every booking" (off by default, only shown for clubs using SquashHub Shelly lights).
- When on, the "Lights on" choice disappears from the member's booking window; every ordinary member booking gets lights. The fee-split choice (booker / shared) stays.
- Admin, event, tournament and maintenance bookings keep their own existing lights choice.

### 3. Arrival check, switched on per court (Booking rules)
- Under Booking rules, a list of the club's courts, each with its own tick: "Check that players arrive (geofence)". Court 1, 2, 3, 4 can each be on or off.
- A court that is not ticked works exactly as today: lights follow the booking, no location is needed, nothing is ever released. If no court is ticked, the club does not need a saved location at all.
- Club-wide settings for the ticked courts:
  - Minutes to wait after start time (default 10, admin sets 5–30).
  - "Switch lights off if nobody arrives" (yes/no).
  - "Open the slot for other members" (yes/no).
- The lights go on at start time as normal. A booking counts as "arrived" as soon as ANY ONE of its two players is recorded at the club, by any of:
  1. Phone inside the club distance with SquashHub open (automatic).
  2. That player opened the club door through SquashHub (button or auto-unlock).
  3. That player taps "I'm here" on the booking (only works inside the club distance).
  4. An admin marks the booking as arrived.
- If nobody has arrived when the minutes run out: lights off, the booking is released as "No-show – released", and the remaining part of the slot shows as free on the grid. Whoever books it gets lights for the remaining time under the normal rules.
- If someone arrives, nothing further happens; lights follow the booking to its end.

### 3a. What the two players get on a release (decided)
- Lights fee: only for the minutes the lights were actually on.
- A notice inside SquashHub to both players: "Your booking was released at 18:10 because nobody had arrived." No email or WhatsApp.
- No-show penalty: the club's existing no-show penalty is raised for that booking, once only, under the club's existing penalty settings (so only where the club has penalties switched on and a fee set; today that rule covers peak-time bookings). Today an admin confirms each no-show by hand; with a release it is charged automatically, and an admin can cancel it afterwards.

### 4. Safety rules
- If the club has no saved location, or a player has no way to be detected (guest bookings, visitor without login), the booking is never released; the check is skipped.
- If the lights relay or internet is offline, the booking is not released (no arrival information can be trusted).
- Every release is logged with time, booking, minutes waited and who was expected; admin can restore a released booking if the slot is still free.
- Tournament, league, club event and maintenance bookings are never released (GoBook bookings: see "Still to confirm").

## Important limitation to accept

A phone does not report its position when SquashHub is closed and the phone is in a pocket. So "arrived" is only automatic if the member has the app open at the club or opens the door with it. That is why the door-open and "I'm here" routes are included. True background detection is only possible in the installed Android/iPhone app and would be a later, separate step.

## What changes on the day this goes live: nothing
- Every new switch is off for every club and every court, including "Lights go on automatically with every booking". Members keep their own lights choice until a club admin switches that on.
- No court is ticked for the arrival check, so no booking is released, no lights are switched off early and no penalty is raised anywhere.
- The shared club location starts as a copy of each club's existing door coordinates, with the same distances, so doors behave exactly as today.
- A club only sees a difference after its own admin switches something on, and each switch can be turned off again.

## Rollout (decided)
- Built for all clubs, everything off by default; each club and each court is switched on separately.
- First test at Gordons Bay (already on SquashHub Shelly lights), with the settings on and off. Then ready for Uitsig's installation.

## Still to confirm
1. Uitsig: most ordinary bookings there are made through GoBook. Should the arrival check and release also apply to GoBook-made bookings at Uitsig, or only to bookings made in SquashHub? Proposed: SquashHub bookings only at first, because releasing a GoBook booking means cancelling it in GoBook too.
2. Penalty outside peak time: the existing penalty only covers peak-time bookings. Keep it so (proposed), or charge a no-show penalty at any time of day?

## Technical details

- Schema (additive): `clubs.geo_latitude`, `geo_longitude`, `geo_radius_m` (backfilled from `door_latitude/longitude`); `clubs.lights_auto_with_booking`, `courts.arrival_check_enabled` (per court), `clubs.arrival_grace_minutes`, `arrival_lights_off`, `arrival_release_slot`; new `booking_arrivals` (booking, member, source, time; club-scoped RLS, insert via RPC only); `bookings.released_at`, `released_reason`.
- Door and device code (`use-door-proximity`, `use-geofence-auto-unlock`, `device-control`, `shelly-door-trigger`, `DevicesTab`) resolve coordinates from the club location first, falling back to existing per-device values; distances unchanged.
- Server-side: a trigger sets `lights_requested` for ordinary member bookings when the club switch is on (no client trust). `record_booking_arrival` RPC verifies the caller is a player of the booking and re-checks the distance server-side from the submitted fix; door-open events write an arrival for any current booking of that member.
- Release: a per-minute check inside the existing court-lights cron path finds started bookings past the grace time with no arrival, calls the existing lights `terminate`, removes the Shelly off-schedule, and releases via one audited security-definer function (idempotent, club-scoped, skips excluded booking types and offline devices).
- Booking grid treats a released booking's remaining time as free; availability/assert RPCs updated in the same migration; no-back-to-back and court age rules still apply to the new booker.
- Penalty: the release function inserts one `booking_penalties` no-show row through the existing penalty writer (same once-per-booking, not-backdated and enabled-since guards), reversible by admin; lights fee closes the `light_sessions` row at the switch-off time.
- Tests: unticked court never checked or released, arrival state rules, release eligibility (each exclusion), idempotent release, shared-location fallback for doors, and regression on existing door auto-unlock tests.
- Web/PWA/Android/iOS: same foreground behaviour everywhere; no native changes in this step.
