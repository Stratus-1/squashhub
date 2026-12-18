# Daniel — mandatory birth-date completion

Willem requested 18 December 2026: members with no saved DOB must complete it after their next login before continuing. At South African rand clubs, offer Date of birth or First 6 digits of SA ID (YYMMDD); other currencies get Date of birth only.

## Required Player app changes
- Use the existing authenticated member birth-date read/save authority through the approved Player bridge, never direct database access or a separate person record. If the bridge does not expose it, add an authenticated owned-member bridge path before implementing the screen.
- Check the selected owned member after login/member switch; no Later or dismiss action. Permit sign-out. Do not require dates for records the server says cannot store them, or edit a player during admin inspection.
- Save only the converted private DOB, not the ID prefix; do not replace an existing saved date. A derived age alone is not a saved DOB.
- Use saved club currency settings (ZAR/R), not separate Android settings. Keep public payment/invitation/QR links unchanged.
- Release the gate only after successful save and a fresh read confirms DOB on record. Read/save failures must permit retry and never imply completion.

## Status and checks
Web preview implemented; not published. Existing read/save RPCs unchanged; no migration or new API deployed. Eleven focused web tests passed. No real member login/save or Android device test was performed. Test member switching/shared family identities, missing and existing DOB, invalid prefix, date-only non-rand clubs, offline/read/save failure, sign-out, returning to the requested page, and no duplicate person creation.

Sent to Daniel via Willem’s Slack on 18 December 2026, alongside league/year-rollover and court-light spending wording. Native implementation and release remain pending.
