# Android Player Slack audit — 22 December 2026

## Scope and evidence

Read through Willem's Slack connection: complete public `squashhub-player-android-public` history, complete private `squashhub-player-android` history, and all 20 available messages in the Daniel DM. Each history response reported `has_more=false`; no thread replies were advertised. Compared the copied 15-item release report with the sent handovers and the held batch. This is an audit of communication/completion claims, not a source-code, Play Console or physical-device verification.

The public channel is active and the supplied URL is correct. The previous private Android channel still exists and points to the public channel; it was not deleted. The earlier Nelspruit batch was found in Daniel's DM, timestamp `1797921194.567199`.

## Fifteen-item channel report

Daniel reports Android 1.4.61 / version code 102 released to production. This audit has not independently verified the release.

| Item | Reported status | Remaining evidence/work |
| --- | --- | --- |
| Next booking | Done; terminal/expired bookings filtered | No independent phone test in this audit |
| Door shown only for configured doors | Done in code | Does not cover grouped named buttons or Nelspruit command failure |
| Remove nearby-door panel from Home | Done | Underlying proximity retained |
| Logout in profile menu | Done | No independent phone test |
| Multi-court calendar | Implemented/released | Physical layout check pending |
| Member booking window/minute arithmetic | Deployed; production policy check reported | Phone UI untested |
| Event occurrence attendance | Fields deployed; counts/lists reported displayed | Not a sign-off of all organiser/visitor handovers |
| Tournament links | Done | Does not establish Uitsig all-member fixture/marking visibility |
| Association fixtures/past filtering | Done in projection | Phone checks not independently verified |
| Results | Implemented, 5–9 source identified | Rendered card needs phone check |
| Club ranking source | Partly done | Pyramid ladder presentation not built |
| Association/national/SportyHQ rankings | API/fields deployed | Source stale; refresh/display check pending |
| Challenge eligibility/start | Deployed | No independent phone test |
| Cancel running booking/light OFF | Server path deployed | Real phone/session/relay behavior unverified |
| Offline message/existing-booking BLE | Partly done | Fully offline phone/relay check pending |

## Reissued batch

No explicit completion was found for these three existing requests:
1. Nelspruit Main door / Bar door / gadget command failures despite working PWA setup; compare actual context and responses, preserve identity/access/age/location safeguards and verify online/Bluetooth paths.
2. Grouped visible dashboard controls labelled with each club's saved names (Main door, Bar door, Geyser), replacing ambiguous scattered/unnamed controls; Daniel proposes placement to Willem.
3. Past slot wording for ended court cells only, preserving bookings/history and all other refusal reasons.

Sent these together, plus an item-by-item reconciliation request, to the authorised public channel. Slack returned `ok=true` and message `1797940894.863999`. Verified permalink:
https://stratus-software.slack.com/archives/C0CUMGWL1CK/p1797940894863999

## Previously sent handovers without explicit sign-off in the channel report

These are unconfirmed, not asserted broken or unimplemented:
- Uitsig club-wide Champs/fixtures/marking visibility (owner retested missing on 22 Dec), account-warning source and Courts/Account navigation.
- My Account debit/credit colours and full-history running balances.
- Tap-own-booking Move/Cancel, penalty preview, slot-open envelope and message-channel behavior. The earlier DM described an SMS/WhatsApp server gap; the web issue log records its later owner-approved activation, so do not treat that old gap as current.
- New-booking Member/shared-light defaults and solo/visitor/partner changes.
- Event joining versus invitation, removed invitees staying removed, occurrence-specific replies, visiting players and payer, one-date court release/restore and equivalent card clarity.
- Monthly-payment setup reminder, finished-booking cancel refusal and international-currency applicability.
- Missing DOB completion, annual league-interest answer, team-driven active status/year rollover, available-to-spend wording.
- Device-specific Bluetooth addresses/overrides; attendance-only observation; QR court transfer/order-of-light switching and 409 handling; current-but-unfinished booking behavior.
- Play Store introduction describing the Bluetooth companion/PWA distinction and owner wording review.

Requested existing issue/PR, app version, test evidence and remaining work for these, avoiding duplicate issues and blanket completion claims. Implementation and physical verification await Daniel; nothing continues automatically from this audit.

## Latest collected batch — subsequently authorised and sent

Willem authorised adding the latest collected batch at 12:02 UTC on 22 Dec. Updated the same public message, without a duplicate post, to include items 4–6: booking-card activity labels, removal of redundant end time, and full organiser management through the existing PWA event pages. The initial update exceeded Slack's text limit and was not applied; shortening notification text while retaining all complete section blocks succeeded (`ok=true`, same message `1797940894.863999`). This latest batch is no longer held. Its implementation, tournament metadata support and physical Android checks remain with Daniel; no native/server change was made here.

## Changes made here

Communication, project memory and audit documentation only. No native/web screens, settings, live data, permissions, functions, device commands or releases changed. Future Android handovers go to the public channel, with consolidated batches and explicit owner holds retained.
