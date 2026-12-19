# Daniel — QR court-only changes (19 December 2026)

## Live
- Migrations 0753/0754: `court_qr_booking_change_options(_token, _booking_id)` returns `{courtId, courts:[{id,name}]}`; `court_qr_booking_change_court(_token, _booking_id, _court_id, _from_court_id)` revalidates and atomically updates the original court only.
- QR token is the existing 15-minute member-number booking-only session. Do not pass Firebase tokens or expose internal platform credentials. Native changes must use existing authenticated booking authority; no native API/screen was added.
- The court-lights controller processes moved-from courts first, verifies old relay online/OFF, closes actual-use charges and starts target with the unchanged booking-end timer. Old-off failure waits/retries; new-on failure creates no paid target session. Existing split/category/sponsorship accounting is retained.
- Web/Player `turn_on` returns 409 while the same booking still has an old-court session. Show wait/retry, not Bluetooth or a parallel legacy transfer in this interval.

## Preview only
- Web QR Change court, destination choice and Confirm court change. No website publish. Date, time, players and payer unchanged; rejected moves leave the original booking.

## Verification and gaps
- 55 focused tests: isolated SQL; actual controller with fictional relays; old-off refusal, new-on failure, off/read/on order, split charges and unchanged timer.
- 384px/1280px QR flows checked using intercepted fictional writes, including failed move preservation.
- Untested: physical Shelly/Android/iOS, real QR move, concurrent production sweeps and published screen. CSIR requires working saved Shelly authorization; nothing here bypasses invalid keys. No real booking/charge/relay was changed for testing.

Sent to Daniel via Willem’s Slack on 19 December 2026; Slack confirmed delivery.

## CSIR follow-up — 19 December 2026
- A real Court 1→3 QR move was blocked on old-OFF confirmation while Shelly reported both devices online/OFF. Status reads now share the controller's per-account command spacing and retry HTTP 429; the strict old-OFF guard remains.
- Controller deployed; 18 focused tests passed. Real Court 3 session started 16:14 Johannesburg and relay confirmed ON at 16:15 after old-session closure. No Android API or setting change; keep the existing 409 wait/retry behavior. Android/iOS remain untested.
