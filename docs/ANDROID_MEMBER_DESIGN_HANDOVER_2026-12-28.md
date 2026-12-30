# Android Player handover for Daniel: member design and functions, 23 to 28 December 2026

Status: SENT 28 December 2026 after Willem's approval via Willem's Slack to #squashhub-player-android-public. Slack confirmed ok=true; message timestamp 1798442726.720419. Android implementation and verification await Daniel.

From Willem. Repo `Stratus-1/squashhub`, branch `main`. Release reference: the reviewed Home/notifications/Courts work was merged into `main`; the previous deployment check confirmed Vercel through `23c367be6`. This send does not constitute a fresh deployment check. The QR addendum below is preview-only, not published. Associations, zones and provincial bodies keep their old screens.

Aim: the Android Player must look and behave like the PWA member screens. Please do not add native-only rules, prices or settings. Reuse the server functions named below, and where the Player service has no route for one, add a thin authenticated route to the same function instead of a second writer.

Please reply per item: done / not applicable / question.

---

## 0. What did NOT change (do not rebuild)

- Booking rules, limits, peak rules, fees, light charging, GoBook, door and device rules, permissions, payments.
- Menu item names. Every name stays exactly as in the existing app (e.g. Tournaments, never Club champs). No shortcut or function may be dropped or hidden.
- No database changes came with the design work (PRs #21 to #30). The only server changes in this period are in sections 8 and 9.

## 1. Look and feel (reference: `src/index.css` block `.member-pilot`, `src/lib/club-theme.ts`)

- Dark is the default for every member; light is the member's own choice and is remembered.
- SquashHub colours (HSL): navy `223 74% 12%`, raised navy `219 55% 19%`, ivory `42 50% 97%`, soft `207 22% 80%`, pink (attention) `342 75% 57%`, amber (the Yes / main action) `44 91% 58%`. No green in the SquashHub theme.
- Club colours: a club may have its own colours, colour only, never layout or rules. Today Uitsig has a green theme and every other club uses SquashHub's. Read the values from `CLUB_THEMES` in `src/lib/club-theme.ts`; do not hardcode a second copy.
- Phone first: over 90% of use is members on phones. Compact text, nothing cut off by the bottom bar.
- Buttons: amber = yes / go on; soft red = stop / cancel; plain = back / leave it.

## 2. Member Home (reference: `src/components/RiversideMemberHome.tsx`, `MemberHomeOrder.tsx`, `MemberHomeNotices.tsx`, `MemberHomeLists.tsx`)

Order from the top:
1. Date and time, and how many courts are open.
2. Club controls (doors, geyser and so on), equal-sized buttons, always visible to those who may use them. Existing location and PIN rules unchanged.
3. Notices: at most TWO short notices above the courts. Each is one title plus one line, and can be hidden with one tap. The rest wait in one closed line below the courts. No cards or banners over the page.
4. Four parts the member can reorder or hide: **Court bookings**, **Coming up for you**, **At the club**, **Account**. A part the club does not use is left out. At least one part always shows.

Details:
- Courts on Home: two courts per phone row (Willem's decision, 27 Dec). Court squares size themselves for 3 to 8 courts.
- "Change home order" sits at the bottom of Home. The order is saved per login in `user_menu_preferences` under the key `member-home` (display only). Android should read and write the same record so a member's order is the same on both.
- Coming up for you and At the club only INFORM: what is on and what the member answered. They have no Yes/No buttons. A tap on a row opens the place where the answer can be changed. Event rows show how many were invited and how many confirmed for that day.
- Help & support is under More, not a floating bubble.
- Club Admin shows in the menu only for members who really have Club Admin access. On desktop, More is the last menu item.

## 3. One pop-up for every question (reference: `MemberInvitePopup.tsx`, `FamilyQuestions.tsx`, `src/lib/member-invites.ts`, `src/hooks/use-person-questions.ts`)

Rule: in the member design only a QUESTION may pop up. Messages never pop up; they go to the bell.

- The pop-up shows at every opening of the app until each question has a Yes or a No. Closing it ("Answer later") only postpones.
- Questions collected in the one pop-up:
  - Event invitation: Yes / No per event day. Read `my_event_invitations`, answer with `my_event_invitation_reply`. A repeating event asks again for each date, from four days before.
  - Tournament invitation: button **Enter here**, which opens the member's entry link (`/club-champs/<tournament id>` or the personal invite link). Shown only while entries are open and the entry is not confirmed.
  - League, this week and next week: "can you play?" Yes / No, one question per week. Saved with `respond_league_week_availability`.
  - Yearly league interest, from 1 January: "Would you like to play league in <year>?" Yes / No. Saved with `set_league_interest(_club_member_id, _interested)`. It records interest only: no team placement, league number or fee. Due state comes from the member's league status (`interest_confirmation_due`, `interest_season`).
- A question is left out when the club does not use that module, when the member is a pending applicant, or when a suspension blocks that area.
- Family on one login: every person on the login gets their questions in the SAME pop-up, each with the person's first name on it, and each answer is saved for that person's member ID. The selected person comes first. Nobody is asked on behalf of someone who has a login of their own, and an administrator viewing another member answers for nobody (buttons visible but disabled).
- The only other pop-up left is a doubles partner request.
- Once an event day is confirmed, show "You have confirmed" with Withdraw, not Confirm again (unchanged from 21 Dec).

## 4. The bell (reference: `MemberNotifications.tsx`, `QuestionRows.tsx`, `src/lib/notification-actions.ts`)

- The bell opens one panel: every open question first (also the postponed ones, with the same Yes/No as the pop-up), then the messages.
- A message that asks the same thing as a question above it is not shown twice.
- The dot stays until everything is read AND answered.
- A raw web address is never shown as text in a message: a link becomes a button. The tournament invitation button says **Enter here**, not View.
- Known small gap: the unread count can be off for some older invitations.
- Push permission is asked once as a Home notice row, never as a card over the page.

## 5. "Complete your profile" reminder (reference: `ProfileCompletionMeter.tsx`)

- Ask only for what the member can fix in the profile form: name, mobile number, gender group. Say which one is missing ("Missing: mobile number").
- Read name and mobile from the member record (`club_members`), with the login profile only as a fallback, the same as the form.
- Do NOT ask for member number or fee category (the club sets those), address or ID number.
- Where the club requires face enrolment and nothing else is missing, the reminder becomes "Enrol your face. Needed for court access".
- It disappears once saved. Date of birth keeps its own separate prompt.

## 6. Courts page (reference: `MemberCourtsDay.tsx`, `MemberBookingSheet.tsx`, `MemberBookingDetails.tsx`, `src/lib/bookings/court-day.ts`, `WindowMessages.tsx`)

Look only. Who may book, limits, fees, lights and GoBook are unchanged and stay with the existing server functions.

Day view:
- Day tabs for as many days ahead as the club's booking window. Titles: Today, Tomorrow, then the weekday.
- Top of the page: your own games that day, where the free times are, and the day chooser.
- All courts side by side in ONE row that fits a phone, also with six courts. The whole day scrolls down.
- Two bookings on one court that overlap stand beside each other, never one hiding the other.
- Names on a block: an event, league or tournament shows its own name ("Thursday Socials – Event", "2nd League R1 · A vs B"), never the person who created it; an ordinary game shows the two players. Court names as the club calls them. No end time on the booked card.
- A championship evening hold shows only where no game has taken its place.
- An envelope on a taken slot means players are waiting for it (count only, never names).
- A link to one court and time carries `?date=…&court=…&time=…` and opens that day.

Booking window (tap a free time):
- Heading: the time; under it "<Court>, until <end>" and ", peak time" when it applies. "Booking as <name>" when several people share the login.
- "Booking for" (only for those allowed to book for others): "Their account pays, and their own booking limits apply."
- "How long?": the lengths the club offers; a longer one that does not fit says why.
- "Who are you playing?": Decide later (hidden where the club requires a partner) / up to three people last played with / Another member (search by name or surname) / Visitor (name, with the visitor fee line).
- "Who pays for the lights?" (only with a member partner and a light fee): **Half each** / **I'll pay**.
- "Messages": the confirmation and reminder choices of section 8, closed by default, with the price beside it when the member pays.
- Lights line: "Lights: about R… from your account. You only pay for the minutes used." For a slot already in progress it says "up to", because the fee is pro-rata for the minutes left, not the full slot. The outside court link (QR) says the same.
- Buttons: Back, and amber "Book <Court>".

Booking details window (tap a booking):
- Who plays or what the event is, the kind of game, who booked it.
- Actions as the member is allowed: Add / Change / Remove partner, Share, "Yes, email me when it opens" (waiting for a taken court), Switch off lights / Move to another court (own lights), administrator's Switch on / off lights, link or unlink a Club Champs match, Enter your result, Move, Cancel.
- Cancel asks once more inside the same window: "Keep it" or the red cancel button, with the note of what happens.
- What happened, or why not, is said INSIDE the open window beside the button, not as a message over the page. Only the newest message shows.

Tested: one real GoBook booking and immediate cancellation at Durbanville through these windows worked. Not tested: Android, real lights hardware and fees, legacy GoBook website mode.

## 7. Landing, sign-in and wording

- Club landing and sign-in are compact on a phone: navy sign-in, squash background kept, no NSA league promotion.
- Nobody signs in from the main SquashHub page: the button says **Login** and takes the person to find their club (or register an international club). Only SquashHub/association administrators keep a sign-in there.
- Landing: OFFICE BEARERS and SCAN CODES are the same closed dropdowns as Fees and Rules; **Log in / register** and **Sign up as a new member** are amber; the SquashHub logo sits beside "Powered by".
- Wording: the member account receipt is called **Top-up**. (Admin screens: Member Billing is now Member Transactions.)
- Event on the court grid: "Event name – Event", never with the club name in front.

## 8. Booking message choices (held since 23 Dec; server live, migrations 0786 to 0789)

- Normal and outside-link bookings offer separate ticks for **confirmation** and **reminder**: in-app, email, SMS, WhatsApp.
- Email and in-app are free. For SMS and WhatsApp the CLUB chooses whether the club or the member pays.
- Where the member pays: show the price, the booking holder pays for both players' messages at the club's rate, even if his account goes negative. A paid channel needs an explicit tick. A message charge never blocks the booking. A failed send is not charged, and a repeated job cannot charge twice.
- Hide both choices for a booking now or within the next three court slots (use the club's slot interval), and send explicit empty choices then.
- Android: read the club's options and rates from the server; never hardcode prices or debit the account from the app. `mobile_booking_create` has NO message-choice parameter yet, so today's Player bookings keep the old default messages and are not charged to the member. Let us agree an additive parameter before you forward choices.
- Not tested: real provider sends, real debits, delayed reminders, the native app.

## 9. Server changes that need no native work (for your information)

- Office bearers: choosing a Chairman, Secretary, Manager and so on in club setup now gives that person the permission role set for the office, and removes it when they leave office; hand-given permissions are kept (migrations 0801 to 0803). The Player app should simply follow the permissions the server returns.
- Tournament setup, fees and member finance fixes (0791 to 0800) are admin/web only.

## 10. Open points, not built, please do not act yet

- **"split" versus "shared" light fee.** The Player app's booking functions and the court QR function save a shared booking as `split`; the website saves `shared`, and only `shared` is halved when the lights are charged. So a Player-app "shared" booking leaves the booker paying everything. Checked against the live functions, not on a device. Nothing has been changed. Please confirm what the app sends, so we fix it in one place.
- Proposal under discussion (Willem has not approved it): the other player must say Yes before half the light fee goes on his account. If approved, the Player app will need to ask the same question. Events stay as they are.
- Still waiting for your answer on: Cloudflare Turnstile in place of reCAPTCHA, and the report of a possibly public Android signing key and member details (sent 24 Dec).

## 11. Checked and not checked

- Each change was reviewed file by file before merging; the full web test suite passes (5,760 passed, 495 skipped) and the build is clean.
- Screens were checked on simulated phone and desktop sizes with made-up members.
- NOT checked: anything in the native Android app, saving of answers with real member accounts for the yearly league question and the Home order, real lights hardware, and whether the Player service already has routes for sections 2 to 5.


## 12. Latest court QR parity — SENT in day-end batch, now live

The external court QR page now defaults to the same member day summary, day chooser and six-court grid, using the club-local clock. Now view and its one-minute idle return remain available. QR sign-in and booking/change/cancel run in a member-themed window over the courts; confirmations and the latest success/error appear inside that window.

Preserve the special QR contract: member number + last four saved cell digits, court-booking-only session, no persistent login and no access to accounts or payments. Public browsing stays today plus seven days, while the authenticated member's own booking window still decides what they may book. Only public board data is displayed before sign-in; never query private member booking history from the QR screen. No anonymous waiting-list offer, no assumption that the viewer has no bookings.

Reference commit ca2e910ab; src/pages/CourtsDisplay.tsx, src/pages/CourtQrBooking.tsx and src/components/MemberCourtsDay.tsx. Existing QR RPCs, fees, sharing, lights, GoBook eligibility and Bookings.tsx were not changed. This does NOT implement the proposed light-sharing consent change.

Checks: 38 focused web tests; fictional six-court phone/desktop slot selection, court-only sign-in, confirmation/Not now and cancellation feedback passed; build OK. Not tested on native Android, real member bookings, live GoBook or light hardware. Not published yet.

Android action: retain the native member Courts contract in section 6. If Android opens the external QR court link, verify its new window/date/court deep links and back/close behaviour without replacing QR identity with a broader app session. No separate Android QR booking writer or settings.

## 13. SENT in day-end batch — automatic event lights, 28 December

Willem removed the organiser's automatic-light choice. PWA Create/Edit Event no longer offers that switch; integrated clubs display the automatic-start note. The live server now forces automatic lighting on new active event bookings and event saves, scoped to the club's lighting integration. Cancelled bookings, manual switch-off and event light-fee sharing keep their existing behaviour. Maandae squash's active CSIR bookings from today onward were corrected without altering its manual light sessions.

Android check: continue opening the PWA for organiser event management; do not offer an independent auto-lights setting or create a second lighting controller. Verify cancelled event courts do not request switch-on. Web phone/desktop and 16 focused tests passed; native Android and physical Shelly actuation untested. Server rule and data correction are live; UI release will be recorded once publication is requested. HOLD for Willem's consolidated end-of-day Slack batch, not sent separately.

## 14. SENT in day-end batch — organiser actions from Home event shortcuts

The PWA event-detail page reached from Home now offers the same existing organiser controls as More → Events: Edit event, Skip a date, Change courts for one date, Pause/Resume, Re-send invitation and Delete. It reuses the existing card, dialogs and writers; current-club organiser/admin checks and invitee/inspection restrictions stay unchanged. Pause/delete/skip refresh the detail view too.

Android check: an organiser opening a Home event shortcut should reach the full existing PWA detail page, not an invitation-only/native editing substitute; preserve the event and occurrence link parameters. Do not grant additional permissions or duplicate event management. Actual CSIR Home shortcut and phone/desktop menu parity tested; 34 focused web tests pass, native Android untested. HOLD for the consolidated end-of-day Slack batch.

## 15. SENT in day-end batch — two-second court-booking light handover

LIVE server change: when separate bookings hand over one court, the existing controller now sends OFF, confirms the reachable relay reports OFF and keeps it off for at least two seconds before starting the next booking. The previous session stays open during confirmation/gap, allowing failed OFF/readback to retry without starting or billing a new session. One extended booking stays uninterrupted; each booking retains its own captured fees and end timer.

Android check: keep the existing single server lighting authority; do not pre-empt the handover with a second automatic ON. Direct turn_on may return 409 asking the player to wait for the previous booking's light handover, or 500 on a failed session read; these are not relay_unreachable/Bluetooth fallback signals. No native API fields or independent settings added. Physical Android/Bluetooth, concurrent production runs and actual Shelly off/on timing remain untested. 53 focused checks including real-controller fictional-relay order and fake-clock two-second minimum passed; controller deployed. HOLD for Willem's consolidated end-of-day Slack batch.


## 16. Day-end consolidated Slack batch — SENT 28 December 2026

Sent via Willem's Slack to #squashhub-player-android-public, Slack ok=true, message timestamp 1798472165.972179. Covered sections 12–15 plus PR #32–#35 (Home lists and You're playing in), the saved days-ahead booking check (0804), automatic tournament link, device light/dark default and the still-open points. Release check at send time: main = published commit f749fa423 (15:11 UTC), no unpublished changes; shared member screens apply to every club, associations excluded. Android implementation and device checks await Daniel.

## 17. HELD for the next batch — club logo (PRs #36–#39), 28 December

- A club's `logo_url` may now end with `?back=white` or `?back=none` (what stands behind the logo on the dark top bar) and new uploads are named `logo-<time>.<ext>` instead of `logo.<ext>`. Load the address exactly as returned; do not add a second `?` and do not rebuild the address from the club id.
- PWA shows the whole logo, never cropped: white behind it for `white` or no choice, the bar's own colour for `none` (Uitsig defaults to `none`). Match this where the Player app shows a club logo on a dark bar.
- Browser tab icon and home-screen icons are web/PWA only; no native change.
- Not tested: anything in the native app.

## 18. HELD for the next batch — tournament winners on Home (PR #40), 28 December
- Web/PWA Home only, display only: club members no longer get the "Championship round-up" pop-up. Entrants see "Won yesterday: …" (from 22:00 "Won today") under You're playing in; others one hideable line under At the club. Knocked-out names are no longer listed on Home; fixtures unchanged. Associations keep the pop-up.
- Android: no API or data change. Only relevant if the Player app mirrors Home or shows its own round-up pop-up: then match this (one line, no pop-up). Not tested natively or with a live tournament.

## 19. HELD for the next batch — End game (PR #41, migration 0808), 28 December
- LIVE server rule: once an ordinary SquashHub game has started (source `squashhub`, no `external_id`, no `event_id`, `booking_type = match`, not linked to a tournament game), a member can no longer cancel it. `mobile_booking_cancel_preview` answers `canCancel: false` with reason "This game has already started and can no longer be cancelled. End it in SquashHub instead"; `mobile_booking_cancel` raises "This game has already started and can no longer be cancelled. End the game instead" (from `cancel_booking_checked`). Admins / booking managers still cancel. Show the reason; do not treat it as a connection error.
- New web RPC `end_booking_game(_booking_id, _confirm)` (signed-in booker or partner only): without `_confirm` it returns the cost preview; with it the booking's `end_time` becomes the current minute, the booking stays `active`, `lights_requested` becomes false. There is no `mobile_` wrapper yet: the Player app has no End game. Say if one is wanted.
- A booking's `end_time` may now be any minute (e.g. 18:17), not only a slot boundary: check the native grid, booked cards and "Past slot" logic cope. The rest of that slot cannot be rebooked; the web shows "Game ended" there.
- Bluetooth light stop: `terminate` is unchanged; after End game the server closes an open session within about a minute.
- Dormant: ending before anyone was seen is a no-show (club penalty to the booker, no grace wait) only on courts with arrival checks on; no court has that today.
- Not tested: real lights, a real game in progress, anything natively.

## 20. HELD for next consolidated batch — PRs #42/#43, 28 December
- All-club web/PWA: own booking/lights is a card only on Home/Courts, not a fixed bar over every page. Door, Change court, Lights on/off and End game retain existing service calls; associations keep the banner. Home reserves one of its two notices. Native Bluetooth watcher remains mounted globally, independent of where the card appears.
- Narrow web fixes: relay court cache isolated; lights-off prompt after two minutes; door opening does not hide lights/end-game; terminating another court’s session cannot shorten the current booking; bookings refresh after transfer/off. Full booking end is displayed. No server contract, migration or native code changed.
- Own header/menu/profile without a photo uses a gender-based person outline (selected family member); uploaded photo wins; unknown gender uses man; other-player lists and associations retain initials. No additional data query.
- Android: mirror presentation if applicable, preserve current caller/permission/fee authority; verify real light/door commands and Bluetooth, including card absent on other pages. Screen checks used fictional intercepted data on phone/desktop; physical hardware/native paths not tested. PRs #42/#43 merged into review branch; tested source saved on main. Full suite 5,871 passed, build OK; all-club publication requested, completion unconfirmed. Review branch refresh from main has a conflict; no work overwritten.

## 21. HELD for next consolidated batch — PRs #44/#45/#46 (migration 0809), 28 December
- **Play again after End game (live database, all clubs):** a game that was ended early no longer blocks the same players from a new web booking for the running time (`guard_player_double_booking`). Two games at the same time are still refused; the ended game's court stays taken until its next time.
- **Android check needed:** `mobile_booking_assert_ready` still has its own overlap check ("You already have a booking that overlaps this time") and was NOT changed. A member who ends a game on the web cannot rebook the running time from the Player app until the original time passes. Decide with Willem whether the server check should follow the web rule; no native code change is needed either way.
- **Web only, no Android work:** "Court N is free until HH:MM. You pay only for the lights you use." above Play now; "Customize Home" (was "Change home order") with a Simple courts choice saved in the existing menu preferences; monthly card payment prompt as one Home notice row.
- **Not tested:** native app; rebooking after End game on a real court; Play now line and monthly row with live data.

## 22. HELD for next consolidated batch — PR #47 (migration 0810), 28 December
- **Rest of an ended game (web/PWA, all clubs that book in SquashHub):** once an ordinary game is ended early, Courts and Home show that court free again and anyone can book from the minute it stopped to the end of that time (a booking with an off-grid start, e.g. 20:52–21:30). The played minutes stay with the ended game; it is never merged.
- **Live database (0810):** at clubs without back-to-back bookings, a booking that starts between two of the club's times is the same slot as the game before it; the slot after still counts. No other rule changed.
- **Android check needed:** the Player app and the QR court board still show that time as taken, and `mobile_booking_assert_ready` is unchanged. Bookings with an off-grid start now exist: check that lists, cards and the court grid draw them correctly.
- **Not tested:** native app; real court, lights or door with a booking that starts partway through a time.
