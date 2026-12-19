Daniel — international club registration (19 December 2026)

Web/PWA now has /register-international-club, separate from Find your club for South African clubs. It uses email confirmation before an explicit Create action. The existing create-club service accepts international=true with clubName, subdomain, country, currency, userName and consent=true; server-confirmed caller identity supplies the owner, never client user IDs/emails. It atomically creates the club, club-scoped admin and default-plan trial, preserving trials on repeat submissions. No platform administrator role.

The create-club service now requires confirmed email for all creation calls and validates input; any native caller of this service must handle confirmation required, invalid input and address-conflict responses. Do not recreate provisioning or add native overrides. No native signup screen is required by this request; a link may open the web form if requested later.

Live: service and database writer deployed. Web: preview only, publication not confirmed. Verified: isolated provisioning tests, mocked signup/confirmation-return form tests, desktop/phone form and live invalid-consent rejection. Untested: real email-confirmation round trip, actual new club setup, native handoff and Android/iOS device behaviour. No live club/member created during testing. Handover prepared, not sent.
