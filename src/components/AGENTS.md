# Shared component rules

- My Account monthly-payment visibility uses the club recurring gate and `hasMonthlyMembershipFee`; a saved zero-fee category never inherits unrelated debt, and the section follows Top-up. Why: complimentary members must not be offered fee setup or see unavailable club payment options.

- Authorised door controls remain visible; main and registry activation use `doorLocationMessage` before cloud/Bluetooth commands when geofencing is enabled, preserving admin remote access. A tap that is not already inside takes a fresh one-off fix via `checkDoorLocation` instead of trusting the background watch. Why: missing GPS or distance must explain a refused tap, not hide the button, and a watch that died while GPS was off must not keep refusing.

- Temporary maintenance uses `club_control_notices` and server `is_club_admin`; expiry/removal ends the optional new-booking guard, preserving active bookings and GoBook imports. Why: notes must not silently cancel play or override external authority.

- Dashboard free-light spending uses the existing member-status RPC, separately from cash/credit spending; why: sponsorship must not inflate money available for bar/shop purchases.

- One-time feature notices use a code-defined notice key plus server-side `feature_notice_dismissals` per user, with eligibility from a security-definer RPC; why: closed once means closed on every device, and audience rules stay server-side.
- A member suspended by the club (`committeeSuspended` in `useMemberAccessGate`: status suspended or manual hold, not resigned or automatic arrears) is limited by `SuspendedMemberGate` to the pages in `src/lib/suspended-access.ts` (own account, paying it, profile/settings/support); club admins and admin "view as" are exempt, and server triggers stay the authority for bookings/doors/lights; why: suspended members may only see and pay their account.
- The manual suspension letter body is editable text resolved as this send's edit, then `clubs.suspension_rules.manual_notice_message`, then the standard wording (`src/lib/member-suspension-notice.ts`, mirrored in `supabase/functions/_shared/`); the rule/reason opening stays fixed in the email template and sending stays an explicit tick in the suspend dialog; why: admins approve each letter, and wording changes must not need a code change.
- Dates of birth are entered with `BirthDateInput` (Day/Month/Year lists), never a native date input; why: phone calendars only step back month by month.
- Event time selection and the booking grid share `src/lib/bookings/court-slots.ts`; events select first/last inclusive slots and show the complete range, while saved events never auto-align on viewing. Why: court setup is the time authority and viewing must not reschedule events.
- "Lights Active" lookups (`LiveSessionBanner`, Courts page) filter `light_sessions` by the club in view as well as the login; why: a login with memberships at several clubs must not see or end another club's lights.

- Dashboard event cards use the shared pure visibility helper with the selected club member and effective user; open self-join, non-left invitations and organiser ownership qualify, never admin status. Why: personal dashboards must not inherit the club-wide Events management audience.

- Installed access/light relays stay hidden from member dashboards, booking banners and outage warnings while their feature capability is off; saving hardware activates only the IoT setup area, never Door Access or Court Lights. Admin device setup/testing remains available. Why: installation is not consent to use a member-facing feature.

- The visiting players' record book (`EventGuestRecordBook`, `club_event_guest_payments`, `event_guest_ledger`/`event_guest_payment_add`/`_remove`) is keyed by organiser login + visiting player across that organiser's events at the club, read by the organiser and (view-only) platform admins, written only by the organiser, and never posts to a member account or ledger; why: it records money between organiser and visitor, which is not club money.
