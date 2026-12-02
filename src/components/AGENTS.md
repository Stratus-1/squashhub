# Shared component rules

- One-time feature notices use a code-defined notice key plus server-side `feature_notice_dismissals` per user, with eligibility from a security-definer RPC; why: closed once means closed on every device, and audience rules stay server-side.
- A member suspended by the club (`committeeSuspended` in `useMemberAccessGate`: status suspended or manual hold, not resigned or automatic arrears) is limited by `SuspendedMemberGate` to the pages in `src/lib/suspended-access.ts` (own account, paying it, profile/settings/support); club admins and admin "view as" are exempt, and server triggers stay the authority for bookings/doors/lights; why: suspended members may only see and pay their account.
