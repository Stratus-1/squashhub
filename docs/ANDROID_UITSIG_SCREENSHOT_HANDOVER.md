# Uitsig Android screenshot investigation — Daniel batch item

Prepared 21 December 2026. Willem authorised sending this consolidated Uitsig batch on 21 December 2026; sent successfully to Daniel via Willem’s Slack. Slack accepted the direct message at 11:14 UTC (message 1797851666.260559); recipient reading unconfirmed.

## Slack-ready message

Uitsig Android Home/Events: Willem reported missing club draws, Account attention and Courts/Account navigation. Please check the native app and its actual service responses; those screens are not in the web repository.

1. **Owner requirement — all club members may view tournament fixtures, whether entered or not.** Keep **Club draws** club-wide and **My draws** personal; do not grant editing/organiser rights or bypass daily-release rules. Test with an entered member and a non-entered member in the same club, plus a member of another club to confirm isolation.

   **Club draws findings:** Live Uitsig Club Champs 2026 has 205 fixtures, 21 unfinished, end date 8 Jan 2027, saved status `planning`. No Frills is completed. Neither Uitsig Willem record is registered in Club Champs. The current `mobile_player_competition_payload` returns registered tournaments and only the selected player's fixtures; it cannot be the sole source for **Club draws**. Separate club-wide authorized tournament visibility from **My draws**, and inspect any status/date filtering. Do not alter tournament status, draws, results or bookings just to make a card appear. Preserve daily-release visibility and club/member authorization.

2. **Account attention:** Both Uitsig Willem records have net zero ledger debt. Uitsig standard booking buffer is R20. Identify the exact active club-member ID and the response driving the banner. Credit required to book is not the same as unpaid fees. Check effective category rules, approved credit, invoices not yet due, recurring coverage and free-light exemptions against the current shared `mobile_booking_balance_gate`; do not invent independent native rules. The older finance response derives `bookingShortfall` separately, so compare before choosing a scoped fix. The effective gate could not be executed by the read-only investigation role; no exact shortfall or native cause has been verified.

3. **Courts / Account tabs:** Both supplied screenshots show Home/Events with no bottom navigation within the capture. Check the full device screen, scroll behaviour, navigation visibility, system insets, font/display scaling and club-switch cache invalidation. Confirm Courts opens Uitsig's saved 45-minute grid and Account uses the same selected Uitsig member. The screenshots alone do not prove whether tabs are missing, below the capture or hidden by layout.

**Status:** Investigation only. No web/native code, live data, permissions, bookings, fees or device commands changed; nothing published. No physical Android test performed. Native service requests and app version not available here. Await Android source/service evidence to fix and verify these screens.

Separate iPhone report: screenshot shows a Browser Isolation unsupported-browser notice. Exact opened URL is pending; do not attribute it to SquashHub or change authentication/browser protection without evidence.