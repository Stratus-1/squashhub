# Daniel — Shelly attendance-only trial (19 Dec 2026)

Sent to Daniel through Willem’s Slack; Slack confirmed delivery on 19 Dec 2026.

## Live status
- Migration 0755 is live. Six current qualifying clubs are enabled from 19 Dec 2026 18:09:22 UTC: CSIR, Uitsig, Gordons Bay, Riverside, Durbanville and Nelspruit.
- Willem chose **until I stop it**. `attendance_observation_started_at` set + `attendance_observation_until = null` means open-ended. Clearing the start stops observation; do not treat null end as disabled.
- Qualification is private `_club_shelly_attendance_capable`: legacy active Shelly door integration, enabled light integration with a configured court relay, or enabled configured Shelly registry access/light device. Gadgets, disabled devices and an unconfigured light switch alone do not qualify.
- All six clubs retain court `arrival_check_enabled=false`. No booking, light, penalty or door-geofence setting changed. No notification/email sent.

## Player work/checks
- Reuse `mobile_my_observation_bookings` / `mobile_record_booking_observation` with the existing trusted club/member/internal-secret guards; do not create a second attendance writer. They delegate to the updated authoritative functions.
- Phone location requires a saved valid club pin/radius; opening SquashHub with location permitted starts attendance checking ten minutes into an ordinary SquashHub booking. Either booked active member can supply positive evidence; no location means unknown, not absent.
- Successful existing app door events count for the booker or opponent from 60 minutes before start through the booking end, including clubs without a GPS pin. Preserve existing success-event categories; never count failed commands or unrelated members.
- Door-only clubs are now eligible without light fees. Do not require lights integration in the Player client to invoke the observation adapter.
- Preserve positive-only observation: do not stop lights, release courts, charge no-show penalties or bypass door distance checks. Events/competition/external bookings remain outside this ordinary-booking observation path.
- Durbanville and Nelspruit have no shared club GPS pin yet; only the door path is available until Willem supplies pins. Other saved pins/radii are unchanged (50 m); only CSIR's supplied pin has been confirmed this conversation.

## Verification / untested
- 17 focused tests pass: six real SQL tests on disposable PostgreSQL plus eleven existing web observation/UI checks. Tests cover door-only/disabled/non-Shelly/gadget eligibility, no expiry and stop, either player door evidence, no pin false-positive refusal, authorised GPS write, outsiders and excluded bookings.
- Live settings readback confirms all six starts, null ends and zero enforced courts. Private helper remains inaccessible to anon/authenticated.
- The web attendance-review helper accepting a null end is preview-only; no website publication during this request.
- Actual GPS at the clubs, physical door commands, Android/iOS and end-user published observation flows have not been exercised. Detection is not passive tracking of every person or a closed app.
