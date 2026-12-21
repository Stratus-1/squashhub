# Android Player handover — finished bookings can no longer be cancelled

Prepared 19 Dec 2026. Sent to Daniel via Willem’s Slack on 21 December 2026 in the consolidated batch Willem authorised; Slack confirmed delivery. Native implementation and device checks remain pending.

## What changed

- The server function the Player app uses to cancel a booking (`mobile_booking_cancel`) now refuses a booking whose game has already ended, with the message: "This booking has already ended and can no longer be cancelled".
- The web booking details screen no longer offers Cancel or Move for a booking whose game has finished.

## Live status

- Migration `0756_no_cancel_after_booking_ends` is applied to the shared database, so the rule is live for every club.
- No new API, no new field and no app code change is required.

## What the Player app should do

- Show the server's refusal message when a cancel is attempted on a finished booking.
- Hide or disable the cancel control for a booking whose date plus end time has passed, so members are not offered an action the server will refuse.

## Checks needed

- Cancel a booking that has not finished yet: still succeeds.
- Cancel a booking that ended a few minutes ago: refused with the message above, and the booking stays active.
- Confirm the no-show and enter-result paths still work for finished games.

## Not tested

- Physical Android and iOS devices.
- The cancel path at clubs that book through GoBook.
