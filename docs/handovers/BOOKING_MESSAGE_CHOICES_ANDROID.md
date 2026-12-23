# Booking message choices — Daniel handover, 23 December 2026

Status: collected for the next consolidated #squashhub-player-android-public batch; NOT sent. Wait for Willem to say the batch is complete.

## Owner decisions

Normal web and outside court-link bookings now offer separate confirmation and reminder channel choices. Email/in-app are free. The club chooses club/member payer per SMS and WhatsApp. Where member-paid, the booking holder pays for both recipients, at the same rate charged to the club, even if his balance becomes negative. No message charge may block the booking itself. Failed sends do not charge; duplicate sent records cannot charge twice.

## Live and preview status

Cloud migrations 0786–0789 are live. booking-confirmation, reminders, send-sms and send-whatsapp have been deployed. The web controls are preview-only until publication. No real booking, member charge or test message was made for this change. Existing clubs keep club-paid settings; no club was changed to member-paid.

## Native work/checks

- Native Player UI/service source is external to this repository. It still has no new per-booking message choice contract in mobile_booking_create; its legacy default messages remain unchanged and are NOT silently charged to a member.
- Read the club's canonical options/rates; do not maintain native-only payer settings or hardcoded prices.
- Add separate confirmation/reminder ticks, show the combined two-player price and the negative-credit notice. Paid channels must require an explicit tick, not auto-consent.
- Coordinate an additive authenticated Player service/writer parameter with the existing mobile_booking_create before forwarding choices. Preserve secret/member/club validation, normal booking rules and existing clients. Do not write prices/payers from Android or add a second billing authority.
- The web saves message_choices with booking creation; the QR overload passes it transaction-locally to the same canonical writer. The server resolves allowed channels and snapshots payer/rate values; confirmations/reminders read selected arrays only when present, otherwise legacy settings.
- Trusted senders attach booking_id/booking_message_kind to provider logs. A service-only, unique booking/recipient/channel/kind record creates the balanced audited debtor charge after a sent log. Native must NEVER debit the account itself or send a duplicate notification.
- Regressions: two recipients charged to holder only, negative credit, opted-out or missing contact, failed sends, repeated jobs, club switches off, email-only/in-app-only, existing no-choice bookings and native booking/lighting rules.

## Checked / untested

24 focused web/rule/persistence tests plus 8 isolated PostgreSQL charging tests passed. QR phone/desktop checks used intercepted data and simulated writes. Signed-in Riverside setup and CSIR normal booking dialog checked without saving. Deno check passed for all four deployed functions. Actual provider acceptance, real account debits, delayed reminders, phone notifications and native Player are not exercised.

## Added 23 December — Quick booking simplicity (still held)
- Hide both confirmation and reminder channel choices for bookings now or within the next three court slots. Use the club's saved slot interval, not the selected booking duration; recheck at submission and send explicit empty choices so stale ticks cannot send or charge messages.
- Later bookings retain separate choices. Web and external QR changes are in preview; desktop/phone simulation and focused tests pass. Native implementation and real delivery remain untested. Do not send this collected batch until Willem authorises completion.
