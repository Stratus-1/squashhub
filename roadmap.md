- [x] Court QR one-time low-credit grace: one warned successful QR booking per club member, then the normal low-credit block returns; failed attempts do not consume it. Server migrations 0835/0836, 11 UI tests, 13 isolated PostgreSQL tests and mocked real-page checks pass. Preview only; no real booking or balance changed.
- [ ] BLOCKED — December GoBook lights reconciliation: needs the Accounts Receivable opening balance at 30 September 2026 from Willem before the October/November lights-only receipts can be compared with the GoBook balances transferred. Do not calculate or post anything until that figure is supplied.
- [x] Stages & scheduling layout: settings left and timeline/recommendations/checks/bookings right on wide screens; Settings / Results & bookings tabs on phones. Existing controls and setup rules unchanged. 25 focused tests and build pass; signed-in CSIR desktop/phone checks passed with writes blocked. Not published; physical phones untested.
- [x] Club league captains: Members filter/crowns and captain-only campaign audience from current/future unarchived team appointments. 53 focused tests and build pass; synthetic signed-in desktop/phone filter/crown and campaign list verified. Sender deployed; no appointments changed or messages sent. Web not published, real delivery/native phones untested.
- [x] PR #76 Bar in the member style: both files reviewed, applied to main; page name kept "Bar / POS" and the wrap rule limited to the Bar; merged into riverside-ui fa7f62875ce2. 62 focused tests and build OK; made-up 30-item menu checked at 390×844 and 1280×1800 (one/two columns, R20 prices, plus/minus, My Tab and confirm button in view while scrolled, QR at the bottom opens) with every save blocked. Confirm button not pressed in the browser; real menu with pictures/size options/specials, low-account notice, order mode, real payment and physical phones untested. Not published.
- [x] PR #72 merged into riverside-ui 844774e161a0; same phone-only compact heading styles on main, 390px title size/desktop checks pass; not published.
- [x] PR #73 corrected and merged into riverside-ui 445e98d6b3af; same source/tests on main. Five Bells regressions plus related suite: 61 pass, build OK. Phone/desktop signed-in legal light/dark and anonymous dark checks, synthetic last-point/failed-save/retry and notification checks pass. No real scoring/data changed. Browser/system Back, multi-marker concurrency, timer expiry and physical devices untested; not published.
- [x] PR #74 merged into riverside-ui 1a05b0c27ad6; same member dialog layout on main, simulated phone/desktop list/detail/Back/read/remove checks pass without touching real notices; not published.
- [ ] Match Tracker: table absent; leave untouched pending Willem’s keep/retire decision.
- [x] PR #71: both files reviewed and applied after #70; save mutation byte-identical. 28 tests pass, build OK; signed-in own CSIR profile phone full-screen/desktop 900px two-column view, date detail, Edit/Cancel/Done checked. Simulated missing skill/address and Add your skills checked without hosted writes. Face scan, physical phones and parent/admin profile inspection untested. Web not published, no server/native Android changes.
- [x] PR #70: reviewed all five files; merged into riverside-ui 798f7fd89ee3, same four source/test changes on main. 43 focused tests and build OK. Signed-in CSIR admin inspection: Home/Courts/Account/More phone+desktop bell/account controls reachable, Courts sticky row and Back to me checked. Parent switching, Door list and physical phones untested; browser reported existing remote 404 resources. Web not published; no server/native Android changes.
- [x] PR #68 club colours: reviewed and merged into riverside-ui b62cb134e356; same source on main, 71 focused tests pass, desktop/phone preview + intercepted Save/Cancel verified. Migration 0828 live (ledger 835), optional clubs.theme and guarded admin write, public lookup includes theme; no existing club colour changed. Web not published; Android handover collected.
- [x] PR #67 (More grouped as Play / Club / You, unanswered Events count): reviewed, existing menu names kept, merged into riverside-ui 89ef7afe063f; 51 related tests and signed-in phone check pass; same reviewed source on main, not yet published.
- [x] PR #69 (phone Super Admin shield no longer covers member pages): reviewed and merged into riverside-ui 0b909aeb47c6; picture menu retains Super Admin/clubs, Club Admin and moderators unchanged; same reviewed source on main, not yet published. No Android code impact.
- [x] PR #57 (clearer note about the club's icon in Club Admin): reviewed, merged into riverside-ui, same change on main, published.
- [x] PR #59 (club logo inside the downloaded QR code): reviewed, merged into riverside-ui, same change on main, published.
- [x] PR #55 (iPhone clock) and PR #56 (install row on Home, film of the taps): reviewed, merged into riverside-ui, same changes on main, published. Willem to check on his iPhone: add the icon again, then the sign-in puzzle.
- [ ] Player app bridge migrations (100000, 110000, 140000, 160000, 170000): audited, NOT applied. 160000 needs 150000 (not on the list); 100000 changes web `end_booking_game` by one line. Waiting for Willem: add 150000 and accept the end_booking_game line?
- [x] My Account: Monthly payments hidden once the membership fee is paid in full; "This month" statement keeps the 1 January fee line. Tests pass; not seen on screen as the member.
- [ ] Uitsig 2027 fees: saved guest R55, peak cancel R2, peak no-show R56, SSA R315, Registration R100 lights credit (migration 0816). Waiting on Willem: no-show R56 vs R26, Northerns League R780 timing, Business category, visitors R105.
- [x] PR #54 club page and login in club colours: reviewed, merged into riverside-ui, same source on main, preview walk-through OK. Published on Willem's go and verified live at https://squashhub.lovable.app: new bundle serves, Uitsig green on a phone, CSIR navy with the club panel on a computer, sign-in pages show every button. Open: Willem's one sign-in and sign-up with the picture puzzle on the live site.
- [x] PR #75 merged into riverside-ui 4b5d5a845; current main including #71–74 preserved with three branch additions, comparison behind 0; #60 closed. Nothing published.
# Roadmap
- [x] Failed monthly payments: status sweep no longer limited to arrangements younger than 90 days; panel shows "Stopped collecting" with a one-tap restart link and "Never started" separately. 5 new tests, signed-in Gordons Bay desktop/phone verified. No member message sent, no payment taken. Not published.
- [x] Stitch duplicate fee receipts: permanently deleted Alexander Frow's CSIR R2,650 and Zelda Coetzee's Uitsig R2,580 duplicate pairs, their reversal pairs and all related audit traces at Willem's request; zero remaining journal/audit rows verified. Real receipts/bonuses retained. Alexander R348.01 credit; Zelda R69.88 credit after a separate real R300 Stitch top-up at 11:31 UTC. Prevention deployed and 10 related tests pass; saved on main 625b6f07e. No test/live purchase made by the agent.
- [x] PR #52 (committee message is one Home row) and PR #53 (Door button on Courts): reviewed, merged into riverside-ui, same source on main for every club; 72 focused tests and build OK. Open: Courts hides Door for a person without a member row at the club (Super Admin), unlike Home — awaiting Willem's choice.
- [x] PR #51 Home club fee: reviewed both files/all seven commits; merged into riverside-ui 3d2ba4d6 and applied the same source to main for every club. Home now names the invoice payment due date, becomes overdue only afterwards, and asks only for the member's uncovered eligible fee. Full suite 5,972 passed / 529 skipped; isolated production build OK; physical devices untested; publication requested at https://squashhub.lovable.app (completion unconfirmed); Daniel note held for the batch.
- [ ] Player app: visitor name on booking change and End game wrapper written as source only (`20261229140000_mobile_booking_update_visitor_and_end_game.sql`); not applied, tested, deployed or published. Release after 20261229100000; Daniel handover held for the batch.
- [x] Chris Muller, CSIR: existing R1,325 EFT explicitly confirmed against his 2027 renewal on owner instruction; existing bonus trigger granted R132.50 once. Readback verifies R355.32 net credit including the renewal, original Bank R1,325 and membership income unchanged, balanced bonus expense/member credit, dates unchanged and owner audit. Income Statement label is “Early payment bonus (club sponsored)”; no UI/settings/code change or publication.
- [ ] CSIR new-member forms: private link on application, both signed PDFs for the applicant, committee-only delivery held for Willem's approval. A full 13-digit SA ID or a passport is required; a saved six-digit birth-date prefix is not enough. Migrations 0814/0815 applied and function deployed; 0815 qualifies the token helpers. Test invitation sent to Willem at 10:50 UTC using a temporary zero-fee CSIR Form Test applicant; production private link verified. No applicant/committee delivery, fees or application notices; live switch remains false. Await Willem's approval, then remove the temporary test applicant and enable delivery.
- [x] Home accepted tournament invitation and current Home tournament block share protected Withdraw. Signed-in CSIR desktop/phone confirmation and cancel verified; no real withdrawal submitted. 99 focused tests passed / 4 optional DB tests skipped; build OK and basic security scan clear. Saved on main 8d7fa4f64; publication requested for all clubs at https://squashhub.lovable.app, completion unconfirmed. Physical native devices untested.
- [x] Renewal dates verified live: all 102 CSIR and 215 Uitsig 2027 invoices due 31 January are dated 1 January. Corrected CSIR Student setting, ten invoices and twenty assessment lines with audit; amounts, deadlines, sending history and spending unchanged. No emails resent.
- [x] Issued future-due invoices visible on shared My Account (CSIR and Uitsig included): 57 focused tests pass / 4 DB tests skipped, build OK, basic security scan clear; Sonja’s real CSIR invoice verified on desktop/phone and both themes, available balance stays R140. Uitsig real dates queried; member screen unavailable without a linked account. No hosted data or native API changes; Daniel note held. Saved on main ac750f00e; publication requested for all clubs, completion unconfirmed.
- [x] PR #50: reviewed/applied on main; 5,928 tests passed / 522 skipped, build OK; desktop/phone member frame, tabs, event windows and excluded Club Admin verified. Merged into riverside-ui 8b135629b; same source on main 6504862ca; publication requested for all clubs (completion unconfirmed); physical devices untested; Daniel note held.
- [ ] Refresh riverside-ui with latest main: GitHub preserving merge returned 409 on 29 Dec; both PRs are merged and contributor work retained. Requires conflict review; not overwritten. Refresh retried after #50 and still returned 409.
- [x] PRs #48/#49 reviewed and merged in order into riverside-ui (97a747113 / b80006846); phone image-loading correction included. Full suite 5,925 passed / 522 skipped, 25 focused checks pass; desktop/phone browser navigation and shared desktop pop-up verified; same fixes on main 513b9a435. Publication requested at https://squashhub.lovable.app (completion unconfirmed). Daniel handover held for end-of-day batch.
- [x] Event light-fee attendance is organiser + Super Admin only: migration 0813 live; focused access tests and signed-in prompt/dialog check pass; full suite 5,922 passed / 522 skipped; final typecheck passed. Publication requested for every club at https://squashhub.lovable.app; deployment completion not yet confirmed.
- [x] Previous tournament builder retired except Diamond League (29 Dec): Manage / Set up / Copy / Template in Club Admin and Association open the step-by-step builder or a notice; hidden old address removed. 6 new tests, full suite 5,922 passed / 512 skipped, build OK; signed-in desktop check on the Caledon tournament. Phone check blocked by an unrelated membership prompt. Not published.
- [ ] Super Admin platform tournaments list still offers the previous builder (no step-by-step builder there): waits on Willem.
- [x] CSIR auto-entered players on the draw list (28 Dec): migration 0811 applied live, CSIR list 3/3/1 → 20/22/9 with audit; 3 isolated DB tests + 9 related tests pass. Not opened on screen.
- [ ] Other ways of entering a tournament still do not add the player to the draw list before Generate draw (organiser Confirm all / Invite player, members entering in the app, payments): waits on Willem's yes.
- [x] PR #47 rest of an ended game (28 Dec): all 14 files reviewed; rule change for clubs without back-to-back bookings. Migration 0810 applied live identical to the PR file (function patched, definer/search path kept, 36 booking triggers on); 5 isolated DB tests, full suite 5,916 passed / 509 skipped. Daniel note held (handover section 22). Not tried on a real court/lights; QR board and Player app still show the time as taken.
- [x] Swiss draw follows the organiser's saved round hints (28 Dec): `resolveHintRound` feeds both the new engine's Generate draw (`swissFirstRound`/`nextSwissRound` via `loadEntrants`) and the legacy "Pair round" button (`hintedPairProposals` in `swiss-pairing.ts`, which is what CSIR's 2027 Club Champs uses). An unusable hint leaves the standard pairing. 13 new tests, full suite 5,912 passed / 507 skipped, build OK; checked against CSIR's own saved hints. No fixtures/results/bookings changed; not published.
- [x] CSIR 2027 Club Champs A/B: audited live count correction 5→3 matches saved Structure; actual phone/desktop log has only R1–R3 (20/22 entrants), no games generated; 44 focused tests pass, build OK. Real completion untested (no games yet); no runtime code/publication needed.
- [x] PRs #44/#45/#46 (28 Dec): reviewed; #44 rule change approved under owner delegation, corrected migration 0809 applied live and pushed to the PR branch (6a2ebba5d); full suite 5,880 passed / 507 skipped, build OK; signed-in phone/desktop check. Merged into riverside-ui (#44 272e4f9c5, #45 36e06b85a, #46 4a1e642da), on main f1014b7b9, publication requested. Daniel note held (handover section 21).
- [ ] Player app still refuses rebooking the running time after End game (`mobile_booking_assert_ready` unchanged): waits on Willem/Daniel.
- [x] PRs #42/#43: all 15 files reviewed; 42 focused checks including extra booking/notice guards; full suite 5,871 passed / 504 skipped, build OK; signed-in fictional phone/desktop checks pass. Merged into riverside-ui (6109fd846, 603aa4cf3), source saved on main 7d20779b4; Daniel handover collected in held section 20.
- [ ] PRs #42/#43 publication requested for https://squashhub.lovable.app; completion and real lights/doors/native Android unverified.
- [x] PR #41 End game (28 Dec): reviewed (rule change, not display only), migration 0808 applied live, merged into riverside-ui (8a242c2b4), publication requested. Daniel note held (handover section 19).
- [ ] End game no-show: decide on a grace wait / who is charged before any club switches arrival checks on for a court (waits on Willem). Try End game once on a real court.
- [x] PR #40 tournament winners on Home (28 Dec): reviewed, display only; full suite 5,849 passed / 496 skipped; merged into riverside-ui (33cc048b2), on main 55d6c5e34, publication requested. Daniel note held (handover section 18). Not seen with live results.
- [ ] Daniel follow-up request sent 28 Dec 15:40 UTC to #squashhub-player-android-public (Slack ok=true, 1798472422.341109): signed 1.4.62 test build + Play date, security report (issue #8), Nelspruit Android doors, Turnstile, split vs shared light fee, build/phone-test plan for today's Android work. Awaits Daniel's answers.
- [x] Two-second light handover (28 Dec): OFF confirmed then minimum two-second gap before next booking ON; failed/unknown/offline confirmation retains old session, direct switch-on cannot bypass it. Extended bookings, separate charges and court-move safeguards verified; 53 tests pass, build OK, court-lights deployed. Physical Shelly/native timing untested; Daniel handover collected, not sent.
- [x] Home event organiser parity (28 Dec): detail uses the existing Events actions for the opened event only, same club/organiser/admin checks and unchanged writers. 34 tests, actual CSIR Home shortcut and phone/desktop populated skip-dialog checks pass; build OK. Native Android untested; collected for Daniel's held batch.
- [x] Event automatic lights (28 Dec): organiser switch removed, server save/insert guards applied; Maandae today/future active bookings and old integrated-event flags corrected with audits. 16 tests and signed-in desktop/phone checks pass, build OK; physical relay/native Android untested, collected for Daniel's held end-of-day batch.
- [x] All-club release check 28 Dec 14:40 UTC: main = origin/main = 9813d5cd3; the published site serves that commit (has_unpublished_changes false) and its live build was crawled (321 files), confirming "You're playing in", the auto-entry wording and the saved ranking order are all live at every club.
- [ ] Riverside pilot branch refresh blocked (28 Dec 20:08 retry returned 409 Merge conflict after PRs #42/#43; all reviewed source is saved on main): GitHub refuses the fast-forward to 9813d5cd3 (422 "Update is not a fast forward") and merge-upstream returns 404, although its own compare reports main as a descendant. The pilot branch holds no commit main lacks, so nothing is lost; needs a manual branch update or GitHub investigation.
- [x] Ryno PR #35 (Tournaments & league "You're playing in" on club Home): all 18 files reviewed, read-only/display-only on club Home, associations/bookings/payments/scoring/permissions/DB unchanged; merged into riverside-ui (34b6d0105) and applied to main with PR #34 test-mock compatibility fix. 43 focused tests (7 files) and build OK; collected for Daniel's end-of-day Android Slack update; live scoring at a real club untested. Published live 28 Dec 14:40 UTC and verified in the live build.
- [x] Ryno PR #34 (Home day rollover and ended partner bookings): all 3 files reviewed, display-only on club Home, associations/bookings/payments/DB unchanged; 24 focused tests and build OK. Merged on GitHub into riverside-ui, applied to main for all-club release; collected for Daniel's end-of-day Android Slack update; overnight sleeping-phone check untested.
- [x] PR #31: all original six files reviewed; corrected association phone taps on ui/messages (shared Sonner unchanged). Five final files match tested review, 30 focused tests and six fictional phone/desktop message checks pass; platform build OK. Merged into riverside-ui only as 52653341f; main app source restored unchanged, not published. Daniel Slack update delivered 1798444806.823729. Full suite cancelled without final result; physical Android awaits Daniel.
- [x] Project monitoring tournament invitation failure confirmed in live schema/logs. Shared invitation read now gets entry closing dates from club_champs; 39 focused tests and fictional phone/desktop popup checks pass. No stored data, permissions, sent messages or payments changed; not published.
- [x] QR booking window: compact visible confirmation and normal court schedule replace separate time lists. 42 focused tests pass; fictional 384px phone, 1198×676 and 1280×1800 checks verify bottom-row selection, visible confirmation, Not now recovery, booking success and cancellation. No live bookings/provider/hardware tests; not published.
- [x] External court QR page matches member Courts day grid, date navigation and themed booking windows; court-only sign-in and existing writers retained. 38 focused checks and fictional phone/desktop sign-in, confirmation and cancellation pass; no real booking or hardware/GoBook check, not published.
- [x] Daniel Android handover (member design + functions 23–28 Dec plus preview-only QR parity) sent with Willem's approval via Willem's Slack to #squashhub-player-android-public; Slack ok=true, message 1798442726.720419. Full specification saved in docs/ANDROID_MEMBER_DESIGN_HANDOVER_2026-12-28.md.
- [ ] Daniel's Android implementation and physical-device checks await his reply to the full handover; unapproved fee-sharing consent and unresolved security/CAPTCHA matters remain clearly separated.
- [x] Ryno PR #30 Courts: all 27 merged files match tested source; 5,760 full-suite tests pass (495 skipped), production build OK, fictional phone/desktop checks and one owner-approved real Durbanville GoBook booking/immediate cancellation pass. Six-court width and chained-overlap display fixes included. Normal main merge 23c367be6; riverside-ui refreshed as f0317019e. Associations and booking rules unchanged; Daniel handover held. Physical Android, hardware/fees and legacy GoBook website mode untested.
- [ ] PR #30 deployment: Vercel confirms successful main deployment of 23c367be6; Lovable publication requested for https://squashhub.lovable.app, completion unconfirmed.
- [x] Ryno PR #29: six files reviewed and match tested main copy; 25 focused and 5,729 full-suite tests pass (495 skipped), fictional phone/desktop reminder checks pass, build OK. Normal main merge 616211c43; riverside-ui refreshed preserving history as 4823e377c. Bookings.tsx untouched; Daniel handover held; real-account saves/physical Android untested.
- [ ] PR #29 deployment: merged main release deploying; Lovable publication requested, completion unconfirmed.
- [x] Ryno PR #28: all 21 files reviewed and match tested main copy; 69 focused and 5,719 full-suite tests pass (495 skipped), fictional phone/desktop named-family pop-up/bell checks pass, build OK. Normal main merge 7f3f1bd93; riverside-ui refreshed preserving history as 5e83e3fa7. Bookings.tsx untouched; Android handover held; real-account saving and physical Android untested.
- [ ] PR #28 deployment: Vercel confirms successful main deployment; Lovable publication requested for https://squashhub.lovable.app, completion unconfirmed.
- [x] Ryno PR #27: all fourteen files reviewed; 48 focused and 5,711 full-suite tests pass (495 skipped), phone/desktop fictional bell and preview annual-answer checks pass, build OK. Normal main merge 70e70f967; riverside-ui refreshed preserving work as 6a6512a87. Courts page untouched; Android handover held until Willem completes the batch. Real-account saving and physical Android untested.
- [ ] PR #27 deployment: Vercel confirms successful deployment of 70e70f967; Lovable publication requested, completion unconfirmed.
- [x] Courts editing hold lifted by Willem: PR #30 complete and verified; keep future Courts changes visual-only unless explicitly requested.
- [x] Ryno PR #25 reviewed across all eight files and merged into main as ec3e25dcf with a merge commit; riverside-ui refreshed preserving history. Home order/visibility and shared preference regressions: 36 focused and 5,670 full-suite tests pass (495 skipped); typecheck and platform build OK. Real-account preference saving not exercised; deployment pending at last check.
- [x] Ryno PRs #22/#23/#24 reviewed and merged into main with merge commits; riverside-ui refreshed after each. All changed files checked, 13 focused tests and full suite 5,650 tests pass (495 skipped), court-square fit measured for 3–8 courts at phone/desktop widths; signed-in CSIR Home checked on phone/desktop. Build OK; final main Vercel deployment successful. Real-device notification permission not exercised.
- [x] Office Bearers and Scan codes now match Fees/Rules standard dropdowns with right-hand arrows; phone/desktop expansion checks and build pass, existing contents and destinations unchanged.
- [x] Club landing refinements: uppercase Office bearers and Scan headings, official SquashHub logo beside Powered by, and yellow Log in / register and Sign up as a new member buttons. CSIR phone/desktop browser checks pass for colours, loaded logo and both expandable sections; destinations unchanged. Build OK; saved on main, deployment unconfirmed.
- [x] Compact new-member registration: navy/background retained, inline field labels and wider desktop card; CSIR checked at 390×780, 360×740 and 1280×1800 after CAPTCHA loaded. Register remains in view; footer/longer options may scroll. Fees/rules, editable fields, terms, required validation and return to sign-in checked; 27 membership tests pass. No application submitted or member created; localhost CAPTCHA rejects its domain.
- [x] Compact club landing and sign-in: phone 390×780/360×740 and desktop 1280×1800 initial pages fit; navy sign-in, existing backgrounds, expandable office/QR details, no NSA promotions. 25 membership checks pass; CAPTCHA kept, real sign-in untested (localhost domain refused).
- [x] All-club release authorised 26 Dec: shared member design enabled for every club, associations keep their own screens (record passed to the design check; signed-in Uitsig and NSA browser check pass). GitHub access connected (Willem’s GitHub API). PR #21 (riverside-ui → main) reviewed file by file, full suite 5,643 passed / 0 failed against the branch code, merged as a merge commit a4764641b; riverside-ui refreshed to match main; website published.
- [x] Phone Home stays at two courts per row, explicitly approved by Willem on 27 Dec 2026; no layout change required.
- [x] All-club release 26 Dec: PR #16 (riverside-ui → main) reviewed and merged by the agent through Willem’s GitHub API as 2c03571c6. Shared member design at every club, associations unchanged; full suite passes, signed-in Riverside/Uitsig/NSA browser checks pass. Phone Home two courts per row approved by Willem on 27 Dec 2026.
- [x] Riverside menu: Club Admin hidden for members without actual Club Admin access; More is the far-right desktop item. Shared visibility rule covers menus, dashboard, direct page access and member inspection; 36 focused checks and signed-in Riverside browser verification pass. Not published.
- [x] Office-bearer access: saved office changes synchronise current appointments and remove stale automatic roles while preserving custom permissions/history. Migrations 0801/0802 live; stale Riverside/Gordons Bay/Nelspruit records reconciled. Permission caches refresh after saves; Riverside notification pop-up matches the pilot. Focused checks and signed-in browser verification pass; not published.
- [ ] Daniel security follow-up SENT through Willem’s Slack to #squashhub-player-android-public (24 Dec, delivery confirmed): screenshot report of possibly public Android signing key and member/payment details. Await Daniel’s verification, containment, signing-key remediation preserving app updates, and confirmation. No key or private records opened/shared; exposure not independently verified.
- [x] Category/approval loop fixed: scoped audited category writer and protected approval context live; selected category verified before fees/approval. Deon phone flow checked with intercepted writes; no applicant, category, permission or fee changed. 67 focused checks and build pass; website publication requested, deployment not yet confirmed.
- [x] Cayden has one existing unpaid R300 registration fee (created before this fix), no membership fee, still pending with no category. Tests verify registration not duplicated, no current-year membership fee, and one next-year renewal invoice at approval when others already invoiced. Deon remains responsible for choosing his category and approving him.
- [x] Cayden remains pending with no category, approval date or fees; Willem says Deon will allocate his junior category.
- [x] Deon Groenewald granted Uitsig members.approve only on Willem’s explicit approval, existing rights preserved and change audited.
- [x] Pending membership visibility: missing join_source/join_kind read grants fixed (0794), in-app prompts before category selection (0793); restored 12 Uitsig notices to six approvers. Read-only viewers/error/retry UI in preview, existing approval actions unchanged; 18 UI + 6 isolated DB tests and real Deon desktop/phone review pass. No membership/fee changes.
- [x] Project monitoring Riverside root-address phone menu: More now uses the dashboard’s resolved club; existing Help opens from More. Root/hydration/tenant/other-club regressions and simulated phone check verified; no permissions or native changes.
- [x] Louis Kock, Uitsig: directly approved pending ordinary membership on Willem’s instruction, with owner-labelled audit and in-app confirmation; atomic financial comparison preserves all fees/top-up/journals. Actual Deon member screen not reproduced; no UI or permission changes.
- [x] Uitsig: owner-confirmed R11,592.64 D/O Dec Membership receipt reclassified from membership income to accounts receivable; bank R11,592.64 and 15 December receipt date unchanged. Live readback verifies balanced receipt, owner audit, December member income R1,465. Aggregate correction only; individual member allocations/payment statuses unchanged.
- [x] Louis Kock, Uitsig: approved duplicate R2,580 2026 fee and its two journal lines removed with audit; valid R2,580 income deferred through balanced advance-income journals to 1 January 2027. Live readback: December member income R13,057.64, registration remainder/member debt R80, valid 2027 fee paid, original EFT receipt unchanged. No general fee logic or UI changed; root cause not investigated.
- [x] Riverside home: date/availability then confirmations and upcoming tournament/league actions, equal club controls, then compact courts. Existing action destinations/rules preserved; 40 tests and simulated desktop/phone home checks pass. Preview only; real signed-in/hardware checks untested.
- [x] External QR phone courts fit four per row with day arrows, no lower day slider; desktop/390px browser checks pass. Riverside Bar shortcut restored to phone and desktop using the existing enabled flag; Club Admin checks retained. Navigation tests pass; publication pending.
- [x] All-club external QR court presentation matches Riverside: shared illustrated courts, Barlow navy/yellow/pink styling, compact phone cards, previous/next day arrows beside the selected time, and availability-square time strip. Existing booking/sign-in/fees untouched. 25 focused tests and simulated desktop/phone navigation/sign-in checks pass; publication pending.
- [x] Ryno Coetzee Riverside access: active Full member RSS0038 with club admin access (including Finance), existing Uitsig login/person identity linked, no fees or platform Super Admin role. Willem approved the sign-in email; Riverside's saved Google login rejected it, so the existing SquashHub platform-to-admin route sent it successfully (one recipient, zero failures), with club email settings unchanged.
- [x] Riverside member pilot: Club Admin restored to desktop navigation and the phone More menu using the existing admin/permission visibility check. Ten focused tests pass; signed-in desktop/phone visibility and navigation to the existing admin page verified. No permissions or admin functionality changed; preview only.
- [x] Booking message choices: separate confirmation/reminder channels on normal and QR bookings; club/member payer per paid channel; current rates; booking holder pays both recipients, even with negative credit; successful sends charged once. 24 focused tests and 8 isolated SQL tests pass; simulated QR and signed-in setup/normal-dialog checks passed, no real booking/message/charge. Migrations and senders live; website needs publishing. Android handover collected, not sent pending completed-batch authorisation.
- [x] External court booking: effective solo-rule tooltip, default shared-light-fee tick with member partner, optional booker-pays, and pre-selection explanation. Migration 0782 live; isolated and simulated phone checks pass; no real booking or charge. Web publication pending.
- [x] Court-display Now view (navy/amber cards, time selection, See whole day) rolled out to every club on Willem's instruction, 22 Dec 2026; booking, sign-in and rules unchanged. Needs publishing to go live.
- [x] Court-booking video: owner-approved 27-second 1080x1920 vertical edit delivered in Files with large captions, six original screen excerpts and upbeat generated instrumental music. All-step frame grid reviewed; H.264 High/yuv420p/AAC, 27.000s, safe -2.1dB true peak and faded ending verified. Static screen pauses intentionally retained for reading; music-only loudness -16.5 LUFS. Matching cover and editable layered archive saved. No app, booking or publication changed.
- [x] External court bookings: migration 0779 live, verified unregistered members retain normal booking/account rules; own balance and top-up-in-app warning in preview. Nine isolated tests and simulated browser checks pass; live function definitions verified. No real booking made. Web publication remains held alongside unrelated pending preview changes; Android shared-writer regression handover collected in issue log, not sent.
- [x] Prepared the additive Player championship-booking title patch without applying/deploying it: existing row and home payloads gain web-compatible compact/full competitor titles and tournament/category context. Nineteen isolated SQL check groups pass; live anchors/wrapper chain verified read-only. GCP/Firebase relay source is external and its pass-through remains unconfirmed; no production schema, UI, settings or API changed.
- [x] CSIR invoice 10060 draft v3: four Shelly 1 Gen3 at owner-confirmed R495 each, mouse R199 and A3 poster R35; total R2,214. Unit/amount columns and totals right-aligned; one-page visual and arithmetic checks pass. Preview only, not sent.
- [x] Latest collected Android batch authorised 22 Dec at 12:02 UTC and sent as items 4–6 in the same public-channel message as the reissued Nelspruit batch (1797940894.863999, Slack update ok=true): activity labels not creator, remove booked-card end time, full organiser management via existing PWA pages. docs/ANDROID_PENDING_BATCH_HANDOVER.md now records SENT. Daniel's native implementation/sign-in/phone checks and any existing-contract tournament metadata support remain open; no native/server/UI change here.
- [x] Sent Daniel the approved Android My Account display parity request through Willem’s Slack (22 Dec, ok=true, message 1797923083.318989): green credits, red charges/owing, running balance per transaction and PWA statement-period behaviour. Native implementation/release and same-member comparison await Daniel; no PWA/server changes.
- [x] Player app cancel and move now follow the club's late-cancel rule and penalty (0770, 0771, live in Cloud), with a cancel check before confirming and server routes for the slot-open envelope. 7 isolated tests pass; no real booking cancelled or penalty charged, no device test. Android screens (tap own booking, move/cancel, envelope) await Daniel. Sent to Daniel on Slack 22 Dec (ok=true, message 1797922126.151759).
- [x] Server-side SMS/WhatsApp booking confirmations for Player app, court QR and counter bookings enabled on 22 Dec after Willem confirmed receipt of the CSIR test SMS and approved activation. Live switch readback is true; club switches/channels and web sender unchanged. No real booking created during activation. Unverified: booking-reminder SMS/WhatsApp in `reminders` may be refused the same way the first test was; separate investigation not requested.
- [x] Sent Daniel one Slack handover via Willem’s Slack (22 Dec 2026, confirmed ok=true, message 1797921194.567199): Nelspruit main/registry device failures with screenshot error text, clearly named grouped dashboard controls and proposed placement, and Uitsig “Past slot” wording only for ended slots. Native diagnosis/implementation and hardware checks await Daniel; no PWA or production changes made.
- [x] Prepared UNAPPLIED docs/sql/booking_hours_no_midnight_wrap.sql: two existing RPCs, three guarded expressions, 16 isolated SQL tests passed. No production data/functions or web UI changed. Deployment awaits explicit authorisation; Android/physical midnight paths untested.
- [x] Latest Events/Courts follow-up sent as one owner-approved Slack DM to Daniel: invitation edits/self-join, card clarity/invitee names, one-date court release/restore, Courts display and fallback notice. Slack confirmed delivery; Android applicability, implementation and physical-device checks await Daniel.
- [x] Lost-connection notice on the home page now opens with the Android app + Bluetooth message and Play Store link, above the court/door lines. Tests and simulated desktop/phone check pass; real outage not observed; preview only.
- [x] Confirmed event replies no longer show a second Confirm action: the PWA says "You have confirmed" and keeps Withdraw for changed plans; unanswered/declined replies retain their existing choices. Android handover sent to Daniel via Slack 21 Dec; native implementation/device checks pending Daniel.
- [x] Investigated Uitsig Android screenshots: Club Champs has 21 unfinished games and planning status; personal competition response excludes both unregistered Willem records. Both ledger balances zero; standard booking buffer R20, exact native warning unconfirmed. Native screens absent here; Daniel consolidated handover sent via Slack on 21 Dec at 11:14 UTC, including all-member tournament visibility. No live data/app changes.
- [ ] Uitsig Android fixes/verification await Daniel’s native screens and actual service responses: club vs personal draw filtering, effective account-warning source and full-screen Courts/Account navigation. Willem retested 22 Dec: current Club Champs and fixtures still absent, preventing game marking; follow-up Slack confirmed delivered to Daniel (1797921244.815109), asking for tournament → fixture → marking-screen verification with existing permissions. Cause unconfirmed; no PWA/production changes. Separate iPhone Browser Isolation report awaits the opened link.
- [x] Member poster Bluetooth note now uses owner-provided current-slot-only offline booking wording, automatic supported lights and door fallback where offered. Twenty-five focused tests, build and sample PDF paragraph layout pass; no hardware/offline booking verified or behaviour changed. Unpublished for review.
- [x] Public Membership Fees now shows saved annual renewal date(s) and a conditional pro-rata note naming applicable categories, excluding once-off joining registration. Read-only public terms function live; four tests and anonymous CSIR desktop/phone checks pass. CSIR saved date is 31 January; no fees or dates changed. Screen unpublished.
- [x] Poster court-screen upload now sits in a dedicated right-hand box beside At the club today in preview and colour PDF, preserving image proportions; no unrelated bottom image. Signed-in CSIR example-upload check, four PDF downloads, five QR codes per version and 25 tests pass. Unpublished for review.
- [x] Added the saved court-display / PitchUp and Play QR to the member booking poster, using the club’s production address with no new access or booking-rule changes. CSIR signed-in check, 25 tests, all four PDF downloads and five decoded QR codes per version pass. Owner image still pending; unpublished for review.
- [x] Poster layout refinement: centred bottom QR row, justified instructions/contact and top-right SquashHub logo. CSIR preview and all four PDF formats verified, four QR codes decoded in each, 24 tests pass. Awaiting owner review before publication; Android unchanged.
- [x] Reusable member booking poster in first Club setup page: CSIR signed-in desktop/phone review, A4/A3 colour/black-and-white PDF downloads and all four QR destinations decoded; public fees link opens fees and old QR tools retained. Bold qualified Bluetooth notice; editable saved club contact. No publication before Willem reviews; iOS availability unverified, no iOS link printed.
- [x] Added expandable Shelly app directions to the club-wide Cloud account card: three-dot menu → Settings → Home settings → Cloud Key → generate a key and copy the server URL. Willem confirmed no per-device account override is needed now; every device continues using the club key. Fifteen focused tests and signed-in Riverside desktop/phone checks pass; no key, device, setting or hardware changed. Website preview only; Android Player unaffected.
- [x] Finished court bookings can no longer be cancelled: the web and Player app cancel paths now refuse a booking whose game has ended (migration 0756), and the booking details dialog hides Cancel/Move for it. Three isolated PostgreSQL tests and build pass; no booking rows or messages changed. The dialog was not opened against a real finished booking in the preview. Daniel handover prepared in docs/ANDROID_PAST_BOOKING_CANCEL_HANDOVER.md, not sent.
- [x] Uitsig Champs: all 21 outstanding games including finals/third-place now play by 8 January 2027; saved setup/stage/builder deadlines aligned. All 184 completed games verified unchanged, no bookings or messages changed. Live data-only; refreshed web/native display untested. Daniel Slack-ready handover prepared in issue log, not sent.
- [x] Open-ended attendance-only trial live at six active Shelly door/light clubs; all court enforcement remains off. Seventeen tests and live settings readback pass. Durbanville/Nelspruit need pins for GPS (door evidence can count); physical GPS/door/native untested. Daniel Slack handover delivered; web review null-end support preview-only.
- [x] QR Change court: atomic original-booking move with normal rules and unchanged time/players/payer; existing controller confirms old OFF before target ON and retains charges/end timer. Migrations and controller live; 55 focused tests and intercepted phone/desktop QR checks passed. Daniel Slack handover delivered. Controls preview-only; physical Shelly/native, real QR move and concurrent production sweeps untested; CSIR needs working saved credentials.
- [x] Renewal invoice resource-limit safeguard: five PDF attempts per request and request-local encoded-logo templates; 34 focused tests, PDF/member-isolation checks and build pass. Function deployed; unsigned live request refused (403), no mail sent. Historical 546 logs unavailable on fresh lookup, next scheduled send unverified; 15 existing failed invoices unchanged.
- [x] Club Admin ladder on phones: names were squeezed to 8px by Leagues / Move / Unrank; controls now use a separate small-screen row. Signed-in Nelspruit checks show short and long names fully at 390px in light mode and unchanged inline desktop actions; 37 focused ladder/rating tests and build pass. No member data changed; website preview only.
- [x] Court-booking SMS/WhatsApp confirmations now name the club before the court, date and time. No booking or test message sent; build OK; website preview only.
- [x] Same-time court bookings moved to Courts → Booking rules above the membership matrices, sharing their Edit/Save lock. The separate club-wide peak young-pair age rule and its enforcement are removed; category “May book in peak” controls Scholars/Students, while the per-court age rule stays. Migration 0750 live; no club had the old age value and Durbanville/Uitsig same-time settings remain on. Nineteen focused tests and signed-in CSIR screen/Edit/Cancel checks pass; no setting saved. Website preview only; Android behaviour unchanged.
- [x] Court QR booking (Willem, CSIR, 18 Dec 2026): his booking never reached the server (no row, audit event or error); on-page Confirm booking dialog replaces the browser pop-up, "Booking made" then automatic log-out and return to the schedule after 5 seconds, log-out now really ends the session. Stubbed browser check passes; no real booking made; preview only.
- [x] Compact court QR desktop sign-in: labels left, entry boxes right, separate smaller keypad below. Browser checks cover desktop alignment, mouse entry, hide/show and phone view; no real login or booking submitted. Preview only.
- [x] New ordinary integrated-light bookings default to Member and Split 50/50, with immediate partner selection and explicit not-sharing/Visitor choices; 23 focused tests and signed-in Uitsig phone check pass. No booking saved; preview only. Separate Daniel Android handover prepared in issue log; Android untested.
- [x] Court QR page "Make a booking" (Willem, 17 Dec 2026, for CSIR, SquashHub-only bookings): member number + last four cell digits, booking-only session, normal booking rules; club switch. Tapping an open slot on the schedule opens the same login with court and time prefilled. Built, off at every club; 7 isolated SQL tests + stubbed on-screen flow pass; real sign-in/booking untested until a club switches it on. CSIR needs GoBook off and member logins activated (47 of 109) before it is useful.
- [x] Shelly ID Bluetooth autofill/save unified for court lights, main/registry doors and gadgets/geysers, preserving explicit overrides. 32 focused tests and signed-in intercepted court/main-door/geyser saves pass; no real settings or hardware changed. Preview only; physical BLE/Android Player untested, separate Daniel handover prepared in issue log.
- [x] Visiting-player home invitations and secure occurrence replies/notification actions built. Eight isolated SQL tests + eighteen regressions pass; real Martin PCC home, existing in-app notice and Uitsig detail show reply controls. No real reply/messages sent; backend live, web preview only. Separate Daniel handover recorded; native Player changes/checks remain outside this web request.
- [x] Simplified event entry to calendar + Open, removing the separate card pencil. Event detail offers the same permission-checked Edit event dialog alongside the visiting-player record book. Signed-in Misfits phone check opened and cancelled the editor with zero page errors; no event/payment changes. Preview only.
- [x] Confirmed Martin Banda remains `invited` on both Misfits events through the ordinary member list. Martin Rolfe is currently a visiting guest on the older event only; guest removals are not audited, so the saved data cannot establish whether he was removed from the newer event or never added. No invitations changed.
- [x] Event editing now lists cross-club guests and already-invited visitor-type members together; search stays on with saved visitors, consecutive selections accumulate, switching search off preserves the list, and each removal updates the correct invitation source. Real newer-event check shows Banda – Pretoria Country Club; ten focused tests pass, no save/send. Rolfe was not copied to the newer event.
- [x] Member-home event cards now show a calendar icon and Open label instead of the small chevron. Signed-in phone-sized Misfits view verified the control and navigation to the correct event with zero page errors; eleven focused visibility/navigation tests pass. Preview only unless Willem explicitly requests publication.
- [x] Martin Banda's Uitsig visitor record is linked to his existing Pretoria Country Club person/home club; both Misfits history and future visitor-type settlements use that saved club instead of generic "Visitor". Live signed-in record-book readback shows Pretoria Country Club and unchanged R31.44 owing; ten focused tests pass. Android Player unchanged.
- [x] Restored visitor-type invitees to the record book shared by both Misfits-created doubles events (other organisers stay separate). Martin Banda shows 11 Dec R15.69 + 16 Dec R15.75 = R31.44 and Martin Rolfe R15.75 on both real signed-in event pages; ten focused tests pass. Historical statement charges are deduplicated, future settlements save the member link, and no charges/balances changed. Android Player unchanged.
- [x] Home event titles open their event page; signed-in Misfits phone test opened MisFits Doubles and Martin's R15.75 record book without changing RSVP/organiser actions or event data.
- [x] Direct member-booking grid names increased from 10px to 11px only; full-name wrapping and event/other labels unchanged. Signed-in Uitsig grid verified with computed 11px member labels and zero page errors; screen needs publishing, Android Player unchanged.
- [x] Android finance invoice issue date: migration 0721 adds nullable `invoiceIssuedAt` to existing `fees` and `payerFees` only. Five isolated SQL tests cover timestamps/nulls, old fields/calculations, metadata and authorization. No UI, API, payment or fee-row changes; Android/Firebase consumption remains untested.
- [x] Android persistent GoBook sync payloads: migration 0716 adds only status/error to both existing builders. Eight isolated SQL tests pass (both payloads, nulls, all old values/definitions, grants and authorization/filters); live readback confirms both fields and no retry counts/timestamps. No UI/new API or Android app changes; physical Android untested.
- [ ] All-club browser certificate incident: screenshot shows ERR_ECH_FALLBACK_CERTIFICATE_INVALID; fresh Chromium loads nsc/uit/csi sign-in screens over verified HTTPS (200), and curl verifies root/nsc/uit. Public DNS is Cloudflare-proxied; the exact ECH/network cause is unconfirmed. Willem reports Daniel may have installed Cloudflare; check available Cloudflare connection and give Daniel the ECH/certificate/DNS checks. Await another browser/device/network comparison; no auth, DNS or TLS settings changed.
- [x] Subtle booking matrix colours: Yes green, No red, cancellation choices green/amber/red and differing amounts/limits amber. Eight matrix tests and signed-in Uitsig locked/editing desktop, phone and both-theme checks pass; no settings saved. Screens pending publishing; Android Player unchanged (admin presentation only).
- [x] Renamed peak "No peak limit on the day" to "No limit same day" and added the independent normal-hours same-day exception to the total daily cap, inherited per membership type and enforced on web, GoBook, Player app and counter paths. Migration 0715 and GoBook function live; 36 focused checks and signed-in Uitsig screen pass. All clubs/categories remain unchanged (off/inherit); screens pending publishing and physical Android/GoBook sends untested.
- [x] Light fees per slot: setup and new-booking prices use each club's slot length; Uitsig's stored R40/hour displays as R30 per 45 minutes and the R42 standard as R31.50. Saving converts back to hourly; actual-duration charging and active-session hourly wording are unchanged. Four conversion checks, eight matrix checks and signed-in Uitsig admin verification pass; no real booking/light operated. Screens pending publishing.
- [x] Uitsig Temporary Premium and application first page: live active categories are exactly 1 day R100, 3 days R200 and 30 days R400, with R40/hour light rates displayed as R30/slot. Full/Temporary choice appears only where active options exist; period, start date, full-calendar-month dates, fee and rules pop-ups verified on real Uitsig/Riverside public pages at phone/desktop sizes. Forty-four focused tests pass; no real applicant submitted and no emails sent. Screens pending publishing.
- [ ] Remaining approved temporary-membership flow: admin approval/decline with editable start date, member payment and later period-request screens, visitor pass chosen start date, and applicant/committee emails (Willem test copies and approval before any real send). Database foundation is live; these screens/messages are not built or published.
- [x] Prepared Willem's Slack-ready handover for 14 Dec 11:43–15 Dec 11:43 UTC: explicit native work for GoBook pending/failed display and Uitsig observation, verification of shared booking/light/account rules, and no-action items. Backend live status and physical-device gaps stated; standing Android handover preference saved.
- [x] Veer David (Uitsig): added Willem-confirmed R334.70 GoBook lights credit and deleted only the temporary R100 manual journal through authorised functions. Both actions audited; his separate R0.70 light charge leaves R334.00 net available. No GoBook link, new income or replacement bank movement created.
- [x] Verify booking-matrix authority for different membership types at SquashHub/Shelly clubs: 30 focused checks pass, including six isolated SQL booking/rate trials; live shared enforcement paths confirmed. No live bookings, settings, charges or relays changed. Physical phone/Shelly activation remains a field check.
- [x] Add per-membership-type minimum booking balance to NORMAL HOURS and solo-booking permission to both PEAK HOURS and NORMAL HOURS, inheriting existing club standards and enforcing the resolved rules consistently on web, Player app and counter bookings. Migration 0705 live; rolled-back Riverside gate/solo booking trial and signed-in four-category screen pass; no trial data remains. Needs publishing; physical phone not exercised.
- [x] Present the existing per-court young-pair age rule as a third COURT-SPECIFIC RULES matrix beneath PEAK HOURS and NORMAL HOURS; presentation only, preserving each court's saved age and booking enforcement. Seven focused tests and signed-in CSIR visual verification (four court rows/age inputs, no page errors) pass; no settings changed. Needs publishing.
- [x] Simplify Fees: Dual Principle offers only Dual Second; package edits are isolated and the configured Family partner fee is selected only below. Fifteen focused tests and signed-in Durbanville choices/duplicate-label checks pass; no saved settings changed. Screens need publishing.
- [x] Families / Dual linking prompts: protected-address lookup corrected using the existing private-field RPC; all unlinked package members shown even without a confident surname match, with explicit Choose link and visible load errors. Eight focused tests and real signed-in Durbanville review/selection checks pass; no links, fees or permissions changed. UI needs publishing.
- [x] Sent Willem-approved note to Theo Engelbrecht about Vanessa Solomon's password-reset email, without any reset/account link; delivery record confirms one sent at 11:22:58 UTC, zero failed/skipped.
- [x] Theo follow-up superseded by Willem's request to remove Vanessa's login so she can register again; no second email or account link sent.
- [x] Removed only Vanessa Solomon's Durbanville login (auth user 18fc4d48-8042-4f4a-968e-a59f577f3e96); member d432ff7b-d338-4fc0-b023-28a1126cc329 remains active with person, email and number 13260, automatically unlinked and audit a4d5e846-14b5-43aa-9a87-066806abff9a. Auth/profile absent and her email matches only this unclaimed member; she must complete registration herself.
- [x] Durbanville inactive Shelly features: member home, booking banner and offline-warning API now hide door controls/warnings when Door Access is off and court-light warnings when Court Lights is off; relay saves no longer reactivate those features. Migration 0686 live; 33 focused tests and signed-in Durbanville home/admin setup checks pass. Installed devices/settings unchanged; no hardware operated; screens need publishing.
- [x] Staff & service providers: separate staff role and Club Admin list beside Members/Visitors; staff registration waits for approval, approved staff get door and maintenance/cleaning slots with work lights, additional duties remain separate. Berdina approved at Uitsig with devices/ops_booking, no playing membership/category/number. 47 focused checks and real Uitsig staff-list/signup browser checks pass; live migrations applied. Web screens need publishing; physical hardware and separate Android Player app untested.
- [x] Added the optional plain imported-number series in Member numbering and enabled it for Durbanville and Uitsig like CSIR. Existing member numbers are untouched; live read-only allocation returns Durbanville 14632, Uitsig 7504 and CSIR 3560. Five focused tests, build and signed-in Durbanville switch/prefix/edit/cancel checks pass. The extra disposable database suite could not start because the local PostgreSQL package could not load dict_snowball; no live member was created. UI needs publishing.
- [x] Add exact GoBook membership-number matching to automatic member links; live read-only lookups proved two additional Durbanville matches. Fifty focused tests and signed-in preview candidate display pass; duplicates remain manual. No member links changed; backend deployment, publishing and optional full dry-run counts remain.
- [x] Authorised main/registry door buttons remain visible with tap-time GPS/range feedback; 47 focused tests pass including rendered controls and command refusals. Non-geofenced doors and admin remote access preserved. No live door operated; full phone/browser layout not checked. Needs publishing.
- [x] My Account defaults to This month, with Previous month and Show full statement choices. Six period/balance tests pass and build OK; full phone layout not visually checked. Needs publishing.
- [x] My Account Monthly payments moved below Top-up and hidden for zero-fee memberships or unavailable club recurring payments. Seventeen focused tests pass and build OK. Full phone/desktop page check could not verify member layout because the signed-in preview showed Unknown member; no live fees, payments or settings changed. Needs publishing.
- [x] Temporary Club Controls note and optional new-booking stop: 24 tests plus signed-in desktop/phone intercepted save/reload/remove and Courts display passed. No real note, booking, light or fee changed; UI needs publishing and Google hosting refresh.
- [x] Personal dashboard event visibility: open-to-join events for all club members; private events for the selected invitee or organiser only. Ten rule tests and three invitation regressions pass; desktop/phone mocked-read browser checks pass. Events management and live data unchanged; needs publishing.
- [x] Optional simultaneous-court booking rule added, off at every club. Twelve isolated rule tests plus nine booking regressions pass; Riverside signed-in checkbox/Edit/Cancel and intercepted Save/reopen verified. No real setting, booking, fee or light changed; screen needs publishing.
- [x] Added the MisFits-only in-app attendance reminder once per occurrence when its last court lights switch off; removed the unintended MF Fridays reminder. Eight isolated tests pass; the organiser's real R188.30 notification remains unread, and no attendance or charges were submitted.
- [x] Verified the real 11 Dec MisFits attendance prompt under the organiser's own login: R188.30, all 12 invited players listed and selectable, only Johann du Rand pre-ticked, and the non-playing creator excluded. Willem clarified the organiser will make the final selection; no attendance or charges submitted.
- [x] Correct club-event court pop-up/details to Event and attendee-shared lights, preserving all booking and charging rules; real MisFits preview verified.
- [x] Confirmed event light-fee statement lines already read “Court lights – [event name] ([event date])”; no wording change needed.
- [x] CSIR list of 10 Dec 2026: 105 members given list numbers, categories and missing details (done, verified). Life Members Elydia Mulder / John McLachlan and Contracted Player Brian Mncube stay without a fee category by Willem's choice; he sets it later.
- [x] Added Jessica Trytsman (Premium), Reynsrdt Breet (Scholar) and Garry van Staden (Day) to Uitsig from the approved 11 Dec 2026 list; Jessica kept her login, Reynsrdt shares Pieter's login with a separate person record, and all three were found in the signed-in member roster with their original member numbers/join dates. Standard automatic 2026 club-fee records were retained (roster balances owed: R2,580 / R1,045 / R1,850 despite the automatic paid flags); no bank receipts, invoices or messages were created.
- [x] Corrected Jessica Trytsman (R2,580 Premium, INV-2027-00289), Reynsrdt Breet (R1,045 Scholar, INV-2027-00290) and Garry van Staden (R1,850 Day, INV-2027-00291) to 2027 renewal invoices in the existing batch, due 1 Jan 2027; the six incorrect 2026 ledger lines were removed with three audit records, and no duplicate fee rows remain. All three include monthly instructions (R235 / R95 / R168); Jessica and Reynsrdt also have private recurring-setup links, Garry has no login so no private link. Three test emails to Willem were logged sent at 12:16. Willem approved sending all three; the existing invoice sender returned checked 3, sent 3, failed 0, skipped 0 at 12:37 on 11 Dec 2026, and all three rows are issued/sent for 2027.
- [x] GoBook cancel by permission holders: holders of the others'-bookings permission can cancel/move other members' GoBook bookings (function deployed); inside GoBook's last hour they get Clear in SquashHub (migration 0651, rolled-back trial passed). 23 tests pass. Screen buttons not clicked against a real booking; lights already on not checked; needs publishing.
- [x] Uitsig Court 1: cancelled the current 18:00–18:45 booking with history preserved; deployed stale light-session handover/closing. The live sweep closed the previous session at 17:15 with 45 minutes / R31.50, no current-booking charge/session, no open Court 1 session, and signed-in Shelly status is online/off. Eighteen focused tests pass; ready for Willem's new booking.
- [x] Uitsig Court 1 final-minute booking: diagnosed 15:44:52 save for a 15:00–15:45 slot; the 15:45 sweep already treated it as ended. Booking-save hook now immediately reuses the main light controller for any active in-progress booking with lights requested. 12 focused tests pass; function deployed. Existing booking and real relays untouched.
- [x] Uitsig imported bookings: all 17 current/upcoming non-SquashHub bookings request automatic lights; future imports default on at Uitsig only. Existing every-minute controller verified active and succeeding; 3 focused tests passed before removing the unnecessary schedule-retry experiment. No light operated.
- [x] Manual Switch on lights / Switch off lights in court booking details (admins, Shelly-lit clubs): the admin who switches on pays on his own member account until switch-off or booking end; only while the booking is in progress; admins may switch off any session. court-lights deployed, 7 rule tests pass, build OK. Not exercised against the live service or a real relay; preview only until published.
- [x] Uitsig Shelly court-test permission: legacy court relays recognize existing server-side club/Super Admin authority. Deployed device-control; 20 focused tests pass; signed-in Willem's real Court 1 Test returned 200, online/off, displayed correctly. No switching command sent.
- [x] Shop shoes: signed-in in-app orders reuse member-account/card checkout and restore its tab on navigation. Guest card path and server limits unchanged. 44 focused tests pass; CSIR phone test with synthetic shoes/mocked order writes confirms both payment buttons. No real order/payment; Vian not accessed. Preview only.
- [x] Single help entry: large home ticket section removed; compact Help & support labelled, hidden while panel is open. CSIR phone-sized opening/help-tab/support-page checks pass; no ticket or message created. Preview only.
- [x] Gordons Bay account investigation: Willem is visitor + resigned, suspension status active/manual false/outstanding zero; debtor credit R96.13. R40 day pass requested 22 Oct 13:13 UTC, unpaid; no creator/test marker or matching audit found. Explained conflicting balance/access wording; no membership, pass or balance changed.
- [x] Simplify booking reminders: toggle opens compact hours-before and method dropdowns. CSIR phone-sized toggle, timing, multiple methods, reopen/off checks pass; eight existing booking tests pass. No booking saved or messages sent; preview only.
- [x] Simplify Book Court: Friendly Match/member-lights/Setup auto-lights switches removed. Automatic lights enforced for new ordinary SquashHub bookings at integrated clubs (0619); CSIR mobile booking/Setup and 10 focused tests pass. Existing bookings/external imports/arrival/manual-off protections unchanged; screen update not published.
- [x] Highveld: Hein Hoft back to visitor; R45 bar items on his open QR tab "Heinrich"; his R100 Myburg 7's entry fee recorded as cash paid on 31 Oct 2026 (audited).
- [x] Highveld: all Myburg 7's entry fees (Hein + eleven others) recorded as cash paid on 31 Oct 2026, audited, no notices sent.
- [x] Highveld: Gerrit Oosthuizen's R235 and R40 tabs moved to his member account through signed-in confirmation; both settled with payment-event audit and readback.
- [x] Highveld: Hein Hoft changed from visitor to member with explicit approval and audit; current R45 tab charged through signed-in confirmation and verified settled, R500 allowance retained.
- [x] Highveld: card-machine payments enabled with approval; Hein's older R265 settled as card-swiped through authorised action. Seven journal groups dated 31 October 2026, balanced R265 sales/bank gross plus configured R8.24 estimated fees; historical-payment audit added, actual confirmation retained as 5 December (Closed tabs displays confirmation day). No duplicate member charge; no Hein tabs remain open.
- [x] Bar sales: authorised bar.cashup / finance.enter management can correct a closed card-machine tab to its linked member account, with reviewed preview, reason, balanced adjustments, audit and cash-up method totals. Twenty isolated eligibility/accounting/permission/retry tests pass; signed-in Riverside temporary R100 sale corrected and reopened, debtor R100 / bank R0 / fee R0 / income R100 verified, then test records removed. Phone report checked. Tips, online payments and ambiguous journals require separate review. Deon's real sale untouched; UI preview only, not published.
- [x] Junior family email: Complete the registration now appears directly below the registration instructions and above Vian's contacts; rendered order verified, function deployed and Willem's revised email-only test sent at 21:28 UTC on 3 Dec. No parent contacted.
- [x] Brett / authorised organisers can confirm a winner-changing pool-result correction after later games: hard stop replaced by an impact warning; play-off/stale/audit guards retained. Exact 31–25 preview passed as Brett with zero blockers and the 20-later-game warning; saved 25–31 unchanged. Browser check stopped at the existing identity-confirmation prompt; no identity or result changed.
- [x] Tournament player unavailability: switch on the invitation step, one day+time on the player's entry (link and in-app), organiser list in Manage, "Assign courts & times" avoids it (migration 0583, 2 tests). Not done: fixed-round bell planner and manual drag do not check it; signed-in screens and a real save not exercised. Preview only.
- [x] Limpopo family test invitation: one email and one WhatsApp with the same real clickable family link sent only to Willem at 21:20 UTC on 3 Dec; email dispatch and zero-charge WhatsApp verified. No family send stamps or registrations changed.
- [x] Add small club name/logo in the top-right corner of printed standings logs (PDF/Excel) and fixture schedules (list/calendar); signed-in Riverside downloads verified, nine print/export tests pass, saved games unchanged. Preview only.
- [x] Tournament day schedule as a shareable PDF (court-by-time grid like Brett's Excel), for one selected day or every day.
- [x] Tournament standings: per-team "Winner" badge reads "Top position" until that group is finished (category winner separate).
- [x] Standings log download: compact PDF and formatted Excel for Classic Log and Round-Robin Progression (log only), with current champion / Wooden Spooner at the top.
- [x] Uitsig No Frills Saturday 5 Dec 2026: all 36 games allocated per the revised CA tab and released; no messages sent.
- [x] Limpopo family rollout: Willem approved "Send 17, include Julize" on 6 Dec; 17 families sent at 17:41 UTC (17 emails, 16 WhatsApps; Refilwe Mokwele email only, no cell). Tharina already registered. Still open: Peta family (Ngoato, Phenyo) has no email or cell, not contacted.
- [x] Limpopo: Louis Trichardt Tennis Club added to Limpopo Junior Squash list; Richter Myburgh tied to his existing record (19 of 26 now pre-linked).
- [x] Junior family link logins: parent login holds the children; a child can be given their own email/login; parent stays on record (0582). Not built: a parent screen for children who moved to their own login (only shown on the family link while it is valid).
- [x] Audit all 151 No Frills fixtures: 150 allocated, one pending Bradley clash choice; no existing court/player overlaps, results/releases/messages unchanged.
- [x] Position-first upset rating = defeated player + 0.1, losing challenger unchanged; future writer and pure tests updated, no historical recalculation.
- [x] Compact ranking settings overview: tighter matrix, inline approval and expandable explanations; preserve every rule and save action.
- [x] Separate Club Rankings into Ladder & Rating Settings, Ladder, Ratings and Seed & activate tabs for every club; matrix/settings removed from player-list views and step links updated.
- [x] Ranking matrix available to all clubs; remove both Ladder/Rating pilot gates, preserving saved settings and ratings until explicit administrator action.
- [x] Riverside ranking rules: move the per-game matrix above other ladder settings, with visible side-by-side ranking-follows-rating / rating-follows-ranking / no-effect choices; existing pilot scope and saved rules unchanged.
- [x] AFS: club logo on the cover page and in every page header (preview and PDF); verified signed-in for Nelspruit.
- [x] Annual Financial Statements (Finance → Reports, all clubs in preview): Compact / Detailed formats, editable template per club, figures from GL/TB, prior-year screen, note 5 tax confirmation for every club, approve & publish to Documents → Financial reports (migration 0576). Nelspruit 2026 comparatives seeded and its 2026 PDF filed for members. 10 tests pass; signed-in Nelspruit preview, tabs and draft PDF verified; publishing itself not exercised (year not ended). Not published to the live app.
- [x] AFS Committee's Report: added editable paragraph on SquashHub accounting records and financial controls (finance rights limited to Treasurer, bank reconciliations).
- [x] Standard rating seeding: read-only shared scale, consistent settings writes/preview and fixed sandbox formula controls; existing ratings and proposals untouched.
- [x] Standard live rating formula — reviewed score-based-1.0 adopted for future eligible 3-0/3-1/3-2 results via migration 0575; exact two-decimal storage, category/forfeit/tenant/dedup guards, saved challenge trigger. 29 focused tests and disposable SQL result flow pass; signed-in calculator verified. All 250 existing ratings and Nelspruit pending proposal unchanged; UI preview-only, shared-person activation remains off.
- [x] Extended court hours: Riverside provisional capacity uses the same saved-day category allocator and duration as generation; old round dates no longer pin 20 games to Thursday. Focused tests and signed-in verification; no hosted writes.
- [x] Playoffs step: Tournament structure is the single source for whether/which play-off rounds; the step shows each category's choice read-only with a link back, no second yes/no question. 15 focused tests pass; signed-in screen not rechecked. Preview only.
- [x] Consolidate tournament start/end and entry opening/closing dates in Basics, omit the separate Dates step in the Riverside management pilot; saved playing days retained, invitation preview and tournament save use the chosen range. Signed-in desktop/390px fields and invalid-range refusal verified; 12 tests pass. Preview only; no hosted saves.
- [x] Remove duplicate court/time setup controls where the Manage allocation page is available (Riverside pilot); tournament dates retained for invitations, saved allocations preserved. Signed-in Dates and management court/time editor verified; 9 focused tests pass, preview only.
- [x] Consider start/end dates in setup with playing days, courts and times in Manage: recommended separating invitation date range from actual playing days; proposed only, no date-model changes requested or applied.
- [x] Daily schedule: Switch with opens the selected day's candidate games, clears stale list filters, excludes the original game and shows the target slot; signed-in swap confirmation verified without saving.
- [x] Daily schedule: separate day-wide player search, narrower filter column and compact court text; display only, no schedule writes.
- [x] Full-schedule import: all configured days from dated tables or selected Excel/CSV sheets/files, one reviewed undoable allocation with existing release/messaging safeguards. Signed-in No Frills two-day no-op readback, explicit missing-date resolution, duplicate refusal, template and phone checks verified; no live allocations changed, preview only.
- [x] Day-schedule Excel/CSV import: court-grid or fixture-ID template, explicit unmatched-name resolution, final-plan clash validation and reviewed undoable allocation. Signed-in Uitsig three-game import saved and reimported as a no-op; phone/template checks and 30 tests pass. Screen preview-only; no automatic releases/messages.
- [x] Supplied Friday Court 4 XB 6 / MB 7 swap: Mixed Neill/Bernice v Riaan/Lisa at 18:45 Court 4, Men Kelsey/Kirsten-Lee v Riaan/AJ at 19:10 Court 4; Ladies Adele/Jeanine v Bernice/Michelle placed at 19:10 Court 2. All other fixture fields, games, releases and messaging settings verified unchanged.
- [x] Friday’s Bernice clash resolved by the owner's Court 4 swap; both previously unassigned games now placed, Friday remains released.
- [x] Uitsig ordinary tournament programme now shows only released days even for organizers; full planning games remain in Manage → Daily schedule. Signed-in No Frills shows Wednesday/Thursday/Friday, no Saturday; 18 tests pass. Display fix preview-only.
- [x] No Frills Thursday 3 December: updated to the owner’s 27-game XLSX through stale-checked organizer actions and released only Thursday; two omitted Thursday games returned to unassigned and two Friday games moved per the sheet. Results/players unchanged; no court/player clashes; public QR shows 27 Thursday games.
- [x] Court print/download: defaults to viewed tournament; tournament/date/court selection shared by print and CSV. Signed-in No Frills 2 Dec Court 1 output excluded other tournaments; five focused tests pass.
- [x] Doubles print/CSV detection now uses saved partners as well as match type; initial real print check exposed the legacy singles flag. Final browser recheck blocked by existing Google membership-confirmation prompt; no identity changes made.
- [x] Fix Brett's Bells result correction and verify his own signed-in Edit result / Save correction: approved 37–22 → 39–22 saved and read back after reload; 40 focused regressions pass.
- [x] Requested publication of verified Bells correction after build OK, 40 tests and current database/security checks without findings; deployment completion not yet confirmed.
- [x] Confirmed Willem's choices: both Thursday 20:05 conflicts and both Friday 17:55 conflicts remain unscheduled for Brett to place; all four saved games have no date, time or court, with players preserved. No fixture changes or messages needed.
- [x] No Frills inferred bye labels: Bells round headers use Not scheduled for absent teams; draw and explicit bye records unchanged.
- [x] Admin past-fixture Reset: reviewed confirmation + audit; result/timer clears, players/slots stay; scorer/downstream/history effects protected. SQL rollback checks and signed-in phone review verified; Cancel means dismiss unsaved edits, renamed Close. Feature not published; no existing game reset.
- [x] No Frills visiting names: signed-in Men A/Mixed and public QR verified without Unknown entries; both partners visible using authorised tournament names, no privacy-policy changes.
- [x] No Frills Brett test: only 0–0 test reset with audit; still 1 Dec 18:00 Court 2, scheduled, score cleared, no history mirror found.
- [x] No Frills Bells standings: actual side-point totals and accumulated-point ranks, no set-win scores; 27–19 response-only preview verified without saving test points; standard RR regressions pass.
- [x] No Frills QR visibility: released 1–2 December; real QR list/detail verified with 32 games each evening, 87 unplaced games hidden; zero court/player clashes and no notices sent. Fixed timing-out nested profile joins.
- [x] Approved payroll expense Nov / Bank Dec: corrected only Uitsig's R12,418.90 run with November expenses and creditors accrual/December settlement; original Bank credits and staff payouts unchanged. Future month-worked review and 22 passing tests; signed-in November report downloaded and totals/payment date verified. No real test payout.
- [x] Chairman full member admin: must see suspended/resigned/all statuses, and see stats and other information when viewing another member (Susan, Nelspruit). — fixed in app (banner + stats when viewing a member); not yet confirmed on Susan's own login.
- [x] Check whether the Chairman can delete members and visitors; they must be able to. Fix if blocked.
- [x] Unified Club Rankings: audit, merged admin screen, provisional rating engine + sandbox + tests, seed preview; live recalculation stays behind an off switch pending approval. — built; open decisions reported to Willem.
- [x] Nelspruit test: proposed ratings from the 3 September ladder + games since, waiting for admin approval in Club Rankings → Seed & activate.
- [x] Nelspruit internal league games added to member stats: 581 name-only Singles/Doubles results linked to member records (audited); ladder, points, scores and league tables verified unchanged.
- [x] Make the ladder rating label smaller and a contrasting colour; signed-in check confirms 11px amber ratings beside 14px names, values unchanged and preview build OK.
- [x] Display existing active club ratings beside players on the member pyramid/list and admin ladder, without overwriting earned points or ladder positions; 23 focused tests and preview build pass.
- [x] Nelspruit ranked eligibility: past-12-month completed competition history; 119 qualifying ranks/points preserved, 67 unranked at 0 points below. Audited correction and focused/local SQL tests verified; member/admin groups checked signed-in.
- [x] Member ladder: explicitly labelled ranked pyramid/list and separate Unranked players group below, including zero count; saved positions unchanged.
- [x] Daily schedule: full-period fixture list, drag/drop and cross-day swap previews, confirmed removal/Remove all and Restore default; atomic writer and 9 tests. Signed-in dragging and 151-game removal preview verified; no fixtures/messages changed.
- [ ] Daily planner successful save/restore readback — existing Uitsig court booking blocked the rollback-only swap test; needs an available verified slot, with no permission to displace external bookings.
- [x] Uitsig Ladies pair display: six saved pairs shown in the one-pool board in final order; verified signed-in, 12 focused tests pass. No hosted writes.
- [x] Uitsig Men A no play-offs: saved empty planned rounds and No playoffs for all three categories through the existing authorized setup writer; reopened UI has no Semifinal/Final cards and summary says No playoffs. Zero games; pairs, fee/scoring settings and pool/seed order preserved.
- [x] No-playoff/no-follow-up save: explicit empty play-off selections now clear stale draft stages and choices; no-playoff saves skip old play-off fixture/slot refresh, and explicit no-follow-up removes later draft plans. Focused tests pass; real Riverside save verification is blocked by the existing Google identity-confirmation prompt. No hosted data changed.
- [x] Removed erroneous Bells-only single-category restriction shown in image-537; real signed-in board has zero false timed-format blockers and Next enabled. Approved multi-category entries/pairs retained; no fixture/fee writes.
- [x] Fixed No Frills player board names after failed lookup: retryable club/tournament/user-scoped query never caches Member placeholders. Real signed-in verification injected one temporary failure and recovered all Open/Mixed pairs and Ladies names, zero placeholders, saved order intact. 20 focused tests and preview build pass; no hosted writes.
- [x] No Frills standings: reproduced wrong Open 10/7 split caused by old entry allocation plus provisional pairs defaulting to A. Read-only saved-pool projection now shows approved A8/B9 with exact pair order and pair count labels; signed-in real standings verified, 12 focused tests/build pass. No entries, games or fees changed. Additional category click check was blocked by the existing Google identity prompt; no identity action taken. Preview fix saved, not published.
- [x] No Frills structure: all three categories now Bells, 20 minutes play + 5 minutes break (25-minute total slot). Setup snapshot, draw plan, live scoring rules and pool durations agree. Signed-in reopened structure shows Bells 20′ per category and 25-minute total; 41 focused tests pass. Transaction asserts entries, pairs, pool/seed order and finance unchanged; zero games generated. Generate draw remains locked until earlier workflow steps finish, so draw-page visual verification is outstanding.
- [x] No Frills final list (30 Nov): all supplied lists reviewed (Men A 8/B 9, Ladies 6, Mixed A/B 9 each); saved pool counts 2/1/2 in setup/draw/tournament, withdrew Ebert and Tiaan with no linked fees. No fixtures or messages generated.
- [x] No Frills approved final-list reconciliation: Open entry checks aligned; Starla/Jordin and Kelsey/Kirsten-Lee moved to Open; Mulder set Men and paired with Karla; Wynand paired with Marli; Marnus withdrawn with only his approved unpaid R210 removed. Owner confirmed Kevin/Kasavan and Marizelle/Marli aliases. Reciprocal entries and exact pool positions saved (Open 8/9, Ladies 6, Mixed 9/9); other fees/payments asserted unchanged, no games/messages generated. Signed-in player board verifies all numbered Open/Mixed pairs and Ladies seed order; draw screen remains workflow-locked and was not advanced.
- [x] Sent Willem-approved No Frills Men's Doubles partner confirmations through Communications at 13:10 UTC: Brett Cousins received the copies first (campaign `de559b7e-b617-4186-a1a3-669a13db2773`), then Duane Rossouw (`a0ae6523-fac3-4c1e-b25d-0c1135469b48`) and Neill Barnard (`b39fafb2-35fc-413b-981f-c6f08898a29c`) each received email and WhatsApp. Delivery log verifies 6 sent / 0 failed / 0 skipped in that order; handset delivery/read receipts are unverified. No entry, pair or payment records changed.
- [x] Club ladder Active players / Unranked / Rating (Club Admin → Ladder): Only-active switch, Unranked entry rule (manual / challenge / after X results; auto or admin approval), Rating on/off with admin scale (default 1000–600), provisional count and per-source Rating switches; Unranked list with Add to ladder; ratings shown on the ladder. Everything defaults off. Migration 0539, 8 rule tests. Not yet checked signed-in in the browser; Riverside pilot first.
- [x] Sent Willem-approved No Frills entry-check email and WhatsApp to Bernice Barnard through Communications campaign `255ac94b-0095-4baf-a092-41a1213574a4`: 2 sent / 0 failed / 0 skipped at 09:01 UTC; email recorded sent and WhatsApp accepted by the provider. Only the withdrawal wording was corrected to the current closed status and organiser route. No entry, partner or payment records changed; handset delivery/read receipts are unverified.
- [x] Club Admin Menu QR: saved Default open tab choice (Bar or Shop) beside the generated Menu QR; venue scans open that available division first without creating a customer tab, while explicit customer tab choices and product QR behaviour stay unchanged. Migration 0538; Nelspruit Squash Club set to Shop through the real admin control. Signed-out real-code check confirmed Shop first, Bar selectable and Shop restored on reload with no tab-creation request or page errors; 20 focused tests, typecheck and preview build pass. No payments, stock or financial records changed.
- [x] Personal tournament link: Remove / change partner clears both reciprocal partner pointers while retaining both category entries; per-category Withdraw retains other categories and leaves the former partner entered but unpaired. Paid withdrawals skip all fee refreshes/refunds/credits; unpaid partial withdrawals use the audited repricing once. Fixture-bearing categories require the organiser. Migration 0537; isolated old-fails/new-passes database scenarios, 236 focused tests and phone-sized mocked remove→replace→withdraw flow pass with no page errors. No real player submission, messages or balance changes.
- [x] Let an existing tournament entrant add another eligible category from their personal invitation link, preserving paid categories and charging only the additional amount; migration 0536, 34 focused UI tests and isolated old-fails/new-passes database tests. Phone-size mocked link saved Ladies + Mixed without page errors; no real player submission made.
- [x] Willem confirmed Michelle Schlodder's Ladies partner is Bernice Barnard: restored Bernice + Michelle and cancelled only unconfirmed Berni la Grange + Michelle. Bernice + Neill and Berni + Freddy Mixed pairs preserved. The automatic R100 additional fee was reversed through the audited fee writer; Bernice retains exactly her original two paid fees totalling R420 and the additional-fee journal nets to zero.
- [x] When a category's structure setup has play-offs selected, "Decide later" is not offered for it (structure page, Playoffs step and category overrides), and a saved "Decide later" answer under a selected play-off is corrected to play-offs; new pure rule `playoffLaterLocked` with tests, and the live Riverside Playoffs step now shows only "No playoffs · Playoffs" for Mens, Ladies and Mixed.
- [x] Play-off fixtures appear in the fixture list with descriptions and setup dates (28 Nov): the Playoffs step's per-round pairing/date/court controls now reach every category, so Generate draw creates Quarterfinal / Semifinal / 3rd place / Final games whose rows carry matchup text and their planned date. Riverside rehearsal verified signed-in: 24 play-off rows dated 2026-12-05, bracket reads "Seed 1 v Seed 8", "Winner QF1 v Winner QF2", "Loser SF1 v Loser SF2". Cause was a plain pool name ("Pool 1") being used to look up a category's format, which silently dropped the whole play-off. 3 pre-existing failures in `playoff-progression.test.ts` (tied standings must be decided before Semifinals) are unrelated to this change and remain open.
- [x] When a fixed tournament schedule cannot fit every game, show an actionable toast and stop draw generation instead of creating fixtures without court times; default preferences no longer bypass the capacity gate, self-scheduled tournaments remain available, and the live Riverside check kept all 60 games with no draw write.
- [x] Explain Riverside's missing court times (28 Nov): the warning predates regeneration. The old mixed-ID bug inflated capacity and caused clashes; the corrected scheduler sees only 16 real 40-minute slots for each 20-game round and deliberately leaves court/time unassigned rather than double-booking. No fixtures or setup changed during this explanation.
- [x] Rename the tournament fixture action "Replace" to "Switch game" without changing replacement behavior or permissions; preview build passes.
- [x] Permanently prevent duplicate-court scheduling clashes (28 Nov): normalised court IDs at every affected planner boundary, added 107 passing focused scheduler tests, and checked other clubs' saved court lists (clean). Deleted only the old unplayed Riverside draw with Willem's approval, preserving entries/setup; a later preview readback showed 60 regenerated games awaiting court assignment. No messages or settled records.
- [x] Diagnose Riverside rehearsal court clashes (28 Nov): the saved daily court lists contain duplicate court IDs, so the scheduler treated each duplicated ID as another court and allocated two matches to the same court/time. Diagnosis only at Willem's direction; no fixtures, setup, code or messages changed.
- [x] Permanent doubles-pair entry invariant (28 Nov): migrations 0534–0535 reapply the canonical pair-to-entry sync only when a category-typed tournament registration is inserted or its pairing fields change; payment-status writes are excluded. Pair-before-entry, later overwrite, legacy-partner preservation and legacy-tournament isolation tests pass; existing cross-club doubles and 49 focused draw/entry/invitation tests pass. No backfill, settled-record changes, fixtures or messages.
- [x] Riverside rehearsal draw (28 Nov): restored missing category-partner links from the 40 confirmed rehearsal pairs (James/Joubert/Megan plus Kabelo/Johan, Bryce/Anika and Michael/Sune). Database verifies 40/40 reciprocal pairs; signed-in draw shows 40 entries, 60 pool matches, four courts and no blockers. No fixtures, messages, fees or Uitsig records changed; Willem still confirms and generates explicitly.
- [x] No Frills management invitation recovery (28 Nov): fixed the legacy boolean-message blank screen, restored safe tournament-specific sample wording, and replaced the repeated Invite players step with delivery status (229 reached / 15 not reached). No resend clicked and zero deliveries created during checks. Draw/knockout entry loaders now exclude unanswered invitations while retaining real entries' named partners; remaining genuine unpaired entrants are named: Ebert Goosen and Marnus Smith (Mens), Tiaan Goosen, Linden Dale Schlodder and Karla Hunt (Mixed). No pairs, fixtures, entries, balances or messages changed.
- [x] Create No Frill Riverside Doubles rehearsal: 48 Riverside players entered in 16 Mens, 8 Ladies and 16 Mixed confirmed pairs; original categories, pools and saved scheduling windows copied onto Riverside Courts 1–4. Signed-in Manage preview confirms 60 pool games fit. No fees/messages/fixtures created; original unchanged. Willem generates fixtures explicitly.
- [x] Audit permanent tournament-entry fixes and draft the full scenario/step prevention plan: shared vs event-specific fixes, identity, singles/doubles, missing gender, pairs, host/outside fees, tests and staged rollout. Latest unpaid wording confirmed live. Planning only; no live changes.
- [x] Tournament-entry safeguards first checkpoint: separate paid/account-added/waived counts; new Riverside opt-in membership/payment checks, pairing-load retry and isolated guest/family regressions. 87 focused tests and disposable database checks passed; signed-in real count views and unchanged No Frills links checked on phone/desktop. No pilot flags, live entries, balances, pairs or messages changed; UI not published.
- [ ] Complete tournament-entry safeguards matrix — remaining identity/activation, reciprocal pair/gender/eligibility writer parity, precise additional-fee aggregation, cancellation cleanup and atomic retryable gateway settlement need the next controlled implementation/rehearsal checkpoint; current pilot stays OFF until synthetic full-flow verification and Willem sign-off. No claim of full completion or all-club rollout.
- [x] Verify No Frills counts/fees: 40 registered (38 paid, Starla/Jordin due), 326 invited. Starla R310/Jordin R210 are unpaid host-club tournament billing records, not Irene-account debits. No entries or balances changed.
- [x] Verify registered entrants only: Freddy's additional-category R100 is the unpaid fee on a registered genuine Uitsig member and already has a matching R100 debtor debit; no recharge needed. Starla/Jordin remain unpaid through links, not Irene accounts. Unanswered invitations untouched.
- [x] Correct optional-payment invitation wording: Richard's actual link verified on phone/desktop with pairing and R210 still due; fresh invitations retain explicit response; mandatory-payment policy preserved. 76 focused tests pass, build OK; corrected wording confirmed on the public custom-domain link at 17:30 UTC. No entries or balances changed.
- [x] Verify Jolinda's WhatsApp and No Frills links (28 Nov): one WhatsApp accepted by provider, delivery logs sent; nine previously problematic personal links open live, Richard's verified partner/payment view loads, Jordin/Starla missing-contact forms and searchable open-link club picker are live. Richard still sees payment-to-confirm wording with no separate confirmation control; real player completion/payment and handset receipt not verified. No entries or balances changed.
- [x] Queue Jolinda's existing tournament link by WhatsApp through Communications (owner authorised); Richard Swart matches the supplied phone and has a Uitsig tournament record. Sent successfully 28 Nov 17:19 UTC, one recipient, no failures; handset receipt not confirmed.
- [x] Existing external-player tournament links: collect missing email/cell through verified, audited own-club updates; isolated save tests and Jordin's phone/desktop form verified. Database live; screen in preview only; no activation email sent/scheduled.
- [x] Nelspruit footwear: editable special amount/end date, crossed-out normal price, server-authoritative discounted orders and checkout; default R1800 through 4 December 2026.
- [x] Removed owner-approved old orphan NSA R160 / SSA R300 preload charges: 996 journal lines at 12 clubs, R114,540; all archived in finance audit, Martin PCC now R0. Actual payments and unrelated fees preserved.
- [x] Investigate Martin's R460: old PCC NSA R160 + SSA R300 journals from 30 August, no matching fee-payment rows; activation/tournament did not create it. Kayla net R0 at Kentron/Uitsig; Jan Goosen has R110 credit. No balances changed; correction requires Willem's approval.
- [x] Email Martin his direct paid tournament entry link from Uitsig (one email sent, no failures).
- [x] Check Kayla's activation email: sent; activation button returns her to her tournament entry.
- [x] Use Willem Pretorius from the club member record on the landing page; no login profile change needed.
- [x] Show all configured office bearers on club landing pages using club member names, including Vice Chairman, Treasurer and Club Manager.
- [x] Make member credit transfers immediate, settle Vian’s saved R150 transfer to Josh, and send the in-app update to 527 active club members; tests and Vian’s actual history verified.
- [ ] Transfer to Sherique Crafford — waiting for Willem’s amount; no pending request was saved.
- [ ] Publish updated transfer/once-up screens — waiting for explicit publishing permission; immediate transfer rules and announcement delivery are already live.
- [x] Prepare the branded club Shelly setup guide: verified app/browser instructions, Stratus sharing and safe door-button configuration; Word validated and all six PDF pages inspected. Hardware commissioning is a club/installer handover step.
- [x] Bar checkout: clearly explain insufficient member-account credit before payment and within the tip confirmation; preserve balances and server rules.
- [x] Sweep other bar account-payment paths: counter sale, QR/OTP, admin open tabs and Player error responses; preserve settled records and permissions.
- [x] Invite list: real names + "No contact · share link" for cross-club players; Share open entry link.
- [x] Regional open entry link /t/:id/join, organiser claim review, outside-partner setting + picker, host-only account charge (backend + UI). Not yet tried: real sign-up/email round trip and an outside-partner entry on a live tournament.
- [ ] Optional "you've been entered" message to outside partners with contact details (plan C) — not built; waits on owner confirmation.
- [ ] Riverside YouTube pilot: use the existing Friday Round Robin test fixture Albert Erasmus vs Joubert Khumalo; add/verify the viewing link once Willem supplies it. No fixtures/results changed; stream-link feature not implemented yet.
- [x] Explain how to schedule a YouTube phone livestream and share its viewing link for the Riverside pilot.
- [x] Fix social-event email links to the invited club and allow secure accept/decline without login, scoped to the invited occurrence; 39 focused checks and synthetic signed-out phone/desktop flows passed, email function deployed. Old emails cannot be changed; real delivered-email check remains unverified.
- [x] Uitsig: Berni over Jenny 3–0 forfeit recorded and verified in results/standings; Kaylee’s own Past Fixtures correction preview verified.
- [x] Uitsig: Frans R4 already completed (Past Fixtures), R5 upcoming; Frans/Ron is saved R3. No dates or draw changed.
- [ ] Uitsig: score-entry incident needs exact failing match/error; Kayla booking failure needs authorised session or screen/error (session mint unavailable). Her next fixture waits for outstanding Ladies A R2, so no speculative opponents generated.
- [ ] Uitsig Ladies A: create chart-decided games (awaiting Willem confirmation).
- [x] Bar bridge parity: 0358 applied once, identical timestamped migration track added; player-admin-inspection deployed only, 111 focused tests pass. Live signatures/grants verified; authenticated Firebase/device flow and remote GitHub sync cannot be independently verified here.

- [x] Update and deploy only player-admin-inspection for validated native payment-checkout redirects; 37 handler regressions passed and deployed no-secret requests return 401; no financial writes or web publication. Real GCP authenticated checkout remains untested here.

- [x] Audit and apply Player booking permission-cap parity in the two existing RPCs (0355); verify live definitions/signatures/grants and isolated PostgreSQL regressions without publishing or production-row changes.

- [x] Compare Nelspruit September/October Sage reports with existing ledger and bank imports; deliver preliminary review and identify split bank lines/non-bank adjustments.
- [x] Import verified September/October original bank statement rows without ledger posting or duplicate income.
- [x] Prepare review-only Nelspruit September/October reconstruction: 125 bank movements, 51 allocation candidates, five verified payout equations and scoped existing-ledger snapshot; no ledger postings.
- [x] Post 19 clean Nelspruit Sep/Oct bank payments (R23,117.76; maintenance, prizes/events, bank charges), linked to bank lines.
- [x] Complete Nelspruit Sep/Oct bank reconciliation (3 Nov): Stitch payouts marked already-allocated (not re-posted), Yoco payouts posted as bar income, 17 missing receipts posted, matched receipts linked; opening balance entry posted — ledger bank at 31 Oct = R67,336.59 exactly. Flagged items for Willem: Karen Musica R300 over-recording, SADAQAT R1,200 payment source, Vian R40 / Jacques R300 unexplained top-ups, Wynand Klaver fees not raised, purposes of Glen Paterson R356/R2,000, "monthly" R335, "clubhemp" R570.
- [ ] Finalise and approve Nelspruit closing balances/postings — needs grouped allocation review, member opening-history verification, supplier statements, cash/stock counts and asset evidence; no August trial balance required. Snapshot is not a full or tested restore.
- [x] Verify historical Stitch payout fees separately: five September/October fees total R20.70, already recorded; no duplicate fees added.

- [x] Issued invoices not yet due must not reduce available-to-spend (gate ignores them until the due date).
- [x] Add/verify explanatory text in My Account and the dashboard: invoices not yet due are excluded from "available to spend".
- [x] Diagnose Uitsig Men's A / Ladies B placement finals missing from Upcoming Fixtures and saved dates/courts.
- [x] Check third/fourth-place finals in the progression log and keep its stage display consistent.
- [x] Refresh pending play-off fixture information after explicit saved setup changes, preserving played games and player bookings.
- [x] Uitsig hang (2026-11-02): transient issue on Manage Tournaments; recovered on its own. Backend checks healthy, club landing ~1.6s on the live site, admin finance pages slow only on first preview load.
- [ ] Watch: Google sign-in on a club where the member isn't listed shows a blocking "Is this a new membership application?" popup (GoogleIdentityCheck) — confirm whether Willem should be exempt (2026-11-02)
- [x] Nelspruit Makro payments reviewed: stay recorded as bar cost of sales (not Stock on hand), tuck-shop stays under Bar — Willem's choice, no ledger changes.

## Open tasks
- [x] Open tabs: "Put on member account" button for treasurer/bar managers (Nelspruit, Wendy Truter case — Wendy had already moved hers).
- [x] Doubles invitation: partner list always shows when a player reopens their link (incl. after paying), partner chosen before payment; fix Duane Rossouw (Uitsig No Frills Doubles). Preview-only until publish.
- [ ] Check "not linked with Stitch" pay button error on Uitsig doubles invitation (player report 17 Nov) — Uitsig's Stitch setup is present; needs the exact screen/time to trace.
- [x] Reclassify Bamanye Ntonjane's 27 October R23/R20 as direct bar sales, removing member credits without changing bank receipts.
- [x] Audit Nelspruit member credits against recorded bar charges and linked direct-sales references: no exact-reference duplicates; Francois, Gareth, Gerrie van Niekerk, Deidre and Andre have corresponding bar debits.
- [ ] Confirm before correcting ambiguous candidates: John Cussons R75 (25 Sep, labelled bar payment but no bar debit); Zach Wiid R20 (26 Oct, separate paid R20 direct sale 31 seconds later with different reference); Ruaan Naude R100 (3 Nov, separate paid R20 sale). Payment purpose/provider references do not establish duplication; requires Willem or receipt confirmation.
- [x] Review support ticket re member balances (CSIR, 29 Oct): added As-at date report + export to Member Balances dialog
- [x] Replied to and closed only the completed CSIR member-balances support ticket; verified saved reply and Closed status in the signed-in inbox.
- [x] Investigated Zach Wiid's Nelspruit R75 top-up Unauthorized ticket: active linked account, sign-in at 08:11 UTC, prior successful top-ups, no new payment session. Rejection occurs during sign-in validation before Stitch; exact failed-session cause is unconfirmed. Payment tickets remain open; no payment/code changes.
- [ ] Verify Zach's payment after signing out and back in; requires his fresh retry/error evidence, without initiating a real payment on his behalf.

## Uitsig bank reconciliation corrections (7 Nov)
- [x] Post confident bank corrections (duplicate Lights EFT, missing bank fees, Marizel second R300, Bernard/Jenny payments, 20 Oct electricity/stock/cleaning payments, rounding).
- [x] Joker Draw tickets: bar item "Joker Draw Sales" (no cost) and record PayFast ticket sales with actual fees.
- [x] Bring in GoBook Lights Account PayFast payments from the schedule.
- [x] Move the opening bank balance to the bank statement's earliest date/balance (16 Oct, R53,585.41) — Willem's instruction.
- [x] Willem's answers (8 Nov) posted: PayFast Lights R19,613.12 as Lights income, Squasha Teers / Brett credit / Mielieland to opening balance, Berdina R1,200 + R100 expenses, Yoco 16–17 Oct Champs card fees + R334, Marizel R300 confirmed wages. App bank to 6 Nov R55,254.17 vs expected R55,332.64 (−R78.47 = Yoco R31.47 + R47 cleaning not on statement).
- [x] R334 (16–17 Oct Yoco) confirmed kiosk sales: moved from Club Champs income to bar sales (8 Nov).
- [x] R47 Berdina cleaning material (26 Oct) moved from bank to bar cash; R31.47 posted once as unreconciled Yoco difference (8 Nov).

- [x] Uitsig Men's B Round 4 (Gerhard, 9 Nov): preview now follows the frozen 25 Oct chart (R4 1v3, 10v12; R5 3v5/4v6, 9v12/10v11). Display only; saved games unchanged.
- [x] Checked: frozen 24-player Swiss chart document and the game-creating rules unchanged since 25 Oct.

- [x] Nelspruit: let Leagues-permission holders (Vian) edit submitted league scores, see the Standings edit pencil and adjust bonus points (BP).

- [x] Enter Transaction: Payments out and Income account pickers include balance sheet accounts (Willem, 11 Nov).
- [x] Bar counter: sort open tabs alphabetically and add a person-name search (Willem, 11 Nov).

## Comms (11 Nov 2026)
- [x] "Members with an outstanding balance" campaign audience
- [x] Default templates (Activate account, Pay outstanding balance) seeded for every new club
- [x] Nelspruit: Rachel can't see comms templates — admins/office bearers now get full member comms access (AGM ballot admin unchanged)
- [ ] Nelspruit bank recon 31 Oct–10 Nov: findings ready (app R2,854.11 low, fully itemised); awaiting Willem's approval on fixes (opening balance, Checkers duplicate/slip, Martin/Umar R100s, Quintin R450, Jacques R300).
- [x] Explained how to switch on the Shop option for Nelspruit (Divisions & categories → add "Shop"); no changes made.
- [x] Stock purchase invoice: finance staff can add non-stock 'Other items' (e.g. cleaning materials) posted to a chosen expense account, paid the same way as the invoice. 4 tests pass; screen checked at Nelspruit without saving. Not published.
- [x] Tournament package price by number of categories (e.g. 1 = R200, 2 = R300) in Step-by-Step Fees step, charged by the server.
- [x] Doubles: a player entering two doubles categories picks a partner for each category (in-app entry window fixed; invite link already did).
- [x] Reset Willem's No Frills Doubles Week entry to unregistered + unpaid for retesting.
- [x] Partner registrations pick up categories from pairs (Paid button 'Choose an eligible category').

- [x] GoBook: auto-link more Uitsig members + sort Gerhard's cases (Richard, Rico, Barend)
- [x] GoBook: auto-link more CSIR members (preview first)
- [x] Durbanville Squash Club put on trial to 31 Jan 2027 (Willem, 13 Nov).
- [ ] Letter to trial/active clubs: Stitch card fee down from 2.95% + VAT to 2.70% + VAT from Tue 17 Nov 2026. Test copy sent to Willem (willemp75@gmail.com); real letter saved as draft campaign 79cc0df3-dc57-45ac-a214-0de2932adc55 for 47 admins/office bearers at CSIR, Durbanville, Gordons Bay, Highveld, Meyerton, Nelspruit and Uitsig. St John's excluded (Zimbabwe); Riverside has only test records (james@james.co.za, hkftservices@gmail.com) so it is left out until Willem gives a real address. Wording changed to 3.40% → 3.10% VAT incl (0.3%); Stratus logo top-left + SquashHub/Stratus signature added. Second test copy to Willem, then await go-ahead to send. App Stitch rate stays as saved; Willem will adjust it when the new rate kicks in (17 Nov).
- [x] Uitsig 12 Nov Yoco: Wynand R140 / Zelda R136 moved from member account to card (13 Nov, Willem confirmed).
- [x] Uitsig 12 Nov Yoco: R23 + R13 recorded as card bar sales; saved cash-up card now R7,678 = Yoco (13 Nov).

## Regional entries (16 Nov 2026) — planning only, awaiting approval
- [ ] Plan: player may enter + pay for an external (non-member/non-visitor) partner when the tournament allows external entries.
- [ ] Plan: general open entry link for other clubs (incl. clubs not on SquashHub, e.g. Kentron / Pierre van Ryneveld); link first sends the player to register at their own club (existing member with login / existing member without login / new member), then join the tournament and pay.
- [ ] Plan: open link "I'm a member" path — if not found on the club's list, register as an EXISTING (unlisted, never NSA-seeded) member: no new-member fees, pending club approval; separate from "new member".
- [ ] No Frills Doubles invite panel shows 'Player' instead of names and '3 of 367 reached' (16 Nov screenshot) — investigate.
- [x] Tournament join: listed member without login → send activation email (click to set up login, return to entry)
- [x] Tournament join: listed member with no email → player supplies email, saved on record, activation email sent

## No Frills Doubles payments (17 Nov 2026)
- [x] John Dyason paid R210 by card with no category: payment recorded on his invitation (17 Nov). WhatsApp with link pending below.
- [x] WhatsApp John Dyason his link: choose one category + partner (sent 17 Nov).
- [x] Stop payments before a category is chosen; hold any that still arrive and alert organisers.
- [x] WhatsApp Bernard Welters his link: choose partner and pay R210 (sent 17 Nov).

## Invitation page wording (17 Nov 2026)
- [x] Entry fee shows the one-category price (R210) until categories are ticked.
- [x] Doubles button says "Select partner & proceed to payment" instead of "Accept & pay".
- [x] Accept button disabled until a category is ticked and the cellphone digits are typed.
- [x] Reset Gerhard Fourie's test entry in Uitsig No Frills Doubles back to cancelled (no fees existed; 2 test category places removed).
- [x] Bar tab: while an online card payment is unconfirmed, hide pay options and say it's in progress (was "already settled"); server message clarified, bar-card-pay deployed. Seen with James Paterson (Nelspruit, 17 Nov).
- [x] WhatsApp JP Lategan (Nelspruit) a link to finish his stuck R48 card tab; James Paterson needs none (both tabs paid).

## Uitsig Yoco difference (17 Nov 2026)
- [x] Trace Carel Ras: R221 app payment (21:42) cleared his older account balance; R311 tab closed as "card machine" at 20:45 by Jayden with no Yoco swipe.
- [x] Carel's R311 tab moved onto his member account (approved 18 Nov); books corrected, card fee reversed, Marizel's cash-up card expected R6,626 → R6,315 with audit.
- [x] Removed the double-entered R58 Jayden walk-in tab (20:35, 17 Nov; approved 18 Nov): 3 waters + 1 Buddy back in stock, R58 card + R1.53 fee entries removed, cash-up card expected R6,315 → R6,257, audited.

## League-night slowness (18 Nov 2026)
- [x] Published the scorecard load fix and the "Taking longer than usual / Tap to retry" start screen (live bundle verified).
- [ ] Decide whether to upgrade the database from Mini — waiting on Willem.

## Member statement completeness (18 Nov 2026)
- [x] Admin Member Statement now lists card/cash bar purchases and their payments exactly as My Account does (shared helper); open-tab unpaid items stay in a separate note.

## Northern District Juniors (18 Nov 2026)
- [x] Reference document of current SSA regions/associations/leagues/clubs (docs/SQUASH_SA_STRUCTURE.md)
- [ ] Build junior districts (one per province: Limpopo, Mpumalanga, North West, maybe more) — awaiting go-ahead
- [ ] Auto-sort clubs into junior districts by province — awaiting approval
- [ ] Re-scrape SportyHQ juniors + clubs — awaiting approval (background)
- [ ] Capture date of birth from SportyHQ (private birth date + first 6 ID digits) — blocked: SportyHQ shows no birth dates publicly and now blocks the automatic reader

## Nelspruit (18 Nov 2026)
- [ ] Wendy Truter R94: EFT top-up confirmed (bank + account credit) but her R94 tab stays open — move tab onto her account (awaiting Willem yes); lasting fix: admin "Put on member account" on Open tabs (awaiting yes)

## Family package approvals (18 Nov)
- [x] Check Paul Keanly (Gordons Bay) family request: who was notified, approval status
- [x] Email all office bearers/admins when a family addition needs approval
- [x] Answer: approve from email link / in-app notification (one-tap approve)
- [x] Junior structure: Northerns Junior Squash zone + 4 provincial junior associations, Junior structure screen, Provincial/Zone entry choices, Glenwood moved to NSA, structure doc/PDF updated.
- [ ] Junior province-per-season choice: stored, but not yet enforced on tournament entry (needs a first provincial junior tournament to wire against).
- [ ] Name provincial/zone admins (waits on Willem).

- [x] NSA affiliated-clubs list: 20 out-of-area clubs removed (Riverside kept; Correctional Services kept pending confirmation)

- [ ] One club structure: association Affiliated Clubs lists follow the Super Admin tree; moves from any admin login (Super Admin, zone, provincial/regional) update the tree; old association notified — plan awaiting approval
- [x] Riaan van Reeuwyk partner step: paid entrants now see a clear partner step, both events listed (pairing still his choice)
- [x] WhatsApp paid doubles entrants without a partner (Riaan, Bernard) with their link; recurrence prevented
- [x] Partner reminders (app, email, WhatsApp) to six No Frills Doubles entrants without a partner — 20 Nov
- [x] Paid entrants who pick a partner may optionally pay only the partner amount
- [x] In-app entry path requires doubles partner before payment

## Junior workspaces (19 Nov)
- [x] Workspaces for Northerns Junior Squash + 4 provincial junior associations (Vian Crafford admin of zone + all junior provincial/regional workspaces, 22 Nov 2026)
- [x] Junior tree in those workspaces: bring in / move / remove clubs, create a new club
- [x] Separate icon colours for clubs, regional associations, provincial associations and zones (workspace switcher / left menu)

## Finance journals & credit transfers (19 Nov, plan approved)
- [x] General journal entry (balanced Dr/Cr, any account, member on AR/member-credit lines, "Member did work" template)
- [x] Member-to-member credit transfer (member or admin starts, receiver accepts/declines, 14-day expiry, admin list)
- [ ] post_journal can be called by anyone without a finance permission check (pre-existing; awaiting Willem's go-ahead to tighten)
- [x] Check doubles pairs paid on one side, unpaid on the other (Lisa/Riaan, No Frills Doubles)

## No Frills Doubles (20 Nov)
- [x] Find why new entrants did not choose partners: Mixed list showed only men (fixed)
- [x] Reinhardt Mixed fee now R100 (package less partner cover)
- [x] Mixed/Mens/Ladies partner lists filtered by gender
- [x] Check a lady's Mixed and Ladies partner lists (Mixed: men only; Ladies: ladies only; 22 with no gender show in both)
- [ ] Partner-list reminders to players: on hold until Willem has checked himself

## Uitsig No Frills Doubles – shared family logins (20 Nov)
- [x] Jan Goosen now Reinhardt's Mens partner; Ebert withdrawn, his paid R210 moved to Jan; Jan owes R100 for Mixed.
- [x] Dashboard invitation cards on a shared login must say whose invitation each is (and use clean category names, not "Mixed 2").
- [x] Dashboard "Select partner & pay" must act for the right family member, matching the personal invitation link.
- [x] Emails/notices to a shared email address must name the family member they are for.
- [x] Dashboard on a shared login: when a profile (e.g. Ebert) is selected, show only that member's own tournament invitations/entries.

- [x] Invitation page: fee line shows the price list (R210 one category, R310 two categories); amount still owed on its own separate line
- [x] Make the player name prominent at the top of tournament invitation links (Willem 20 Nov).

- [x] View-as-member (i on member page): shared-login profile tabs (e.g. Goosens: Jan/Ebert/Zelda/Tiaan) not shown while viewing as that member

- [x] Uitsig: Deon Finance hanging — ledger access check timed out; fixed (0458), verified live as Deon.
- [x] Birth-date reminders: junior tree reads 6-digit IDs + missing count, Members filter, member banner (0457).

## Doubles partner fees – second entry R100 (20 Nov)
- [x] Partner cover in package-priced tournaments = partner's next category price (R100 if partner already paid R210); unpaid "additional events" shrink automatically; reduced fees bank the full payment (0463).
- [x] Correct Zelda/Jan: Mixed cover R210→R100, remove Zelda's unpaid R100, record Jan's missing R100 bank receipt, R110 as credit on Jan's account (approved).
- [x] Card/bank payments for a partner: record the partner's entry on the payer's member account ("for <partner> (<category>)"), partner shows covered (Willem chose payer's account).
- [x] Fee lines name the tournament, player and category, e.g. "No Frills – Jan Goosen – Mens Doubles", "No Frills – Zelda Goosen – Mixed Doubles" (Willem 20 Nov).
- [x] All other No Frills entries: no other second-entry overcharge; all fee lines renamed.
- [x] Michelle Arpin (R210 charged, 2 categories = R310) and Clayton Schlodder (R210 charged while Linden is paying for him) — corrected 20 Nov with the app's own fee recalculation; audited.
- [x] Reinhardt Falk's paid Mens Doubles R210 moved onto Jan Goosen's account: fee raised R210 and payment R210 both show under Jan, zero "covered by Jan" marker left on Reinhardt (Willem approved 20 Nov). Amounts and balances unchanged; audited.
- [x] Same payer-account rule applied to Neill Barnard's paid Mixed Doubles R210 — moved onto Bernice Barnard's account with fee raised and payment shown there, zero marker left on Neill; audited.
- [x] Ebert Goosen's statement cleared of the 8 self-cancelling No Frills Doubles lines (Willem approved 20 Nov); balances unchanged, removed lines kept in the finance audit log.

## No Frills pools (20 Nov)
- [x] Explain why Ladies/Mixed doubles pairs aren't placed in pools (Willem 20 Nov).
- [x] Complete pairs now placed in pools; unpaired players listed as "Waiting for a partner".
- [x] Junior squash player tick: separate auto-tick from SportyHQ junior sections (12 months), admin tick/untick in junior tree
- [x] Count/report how many more juniors SportyHQ shows for Northern Junior Squash clubs (adding new members needs approval)
- [x] Junior clubs list: show all juniors; SportyHQ-ticked junior league players in a distinct colour
- [x] Proposal: Junior squash tab on league page (built)
- [x] Junior squash tab on Leagues page: Boys/Girls x U11–U19, auto by current age (else SportyHQ estimate), drag to move, reset; clubs + junior body admins manage

## Junior birth-date reminders (21 Nov)
- [x] Juniors with email/mobile but no birth date get automatic reminders (email, WhatsApp, in-app) with a secure link to add the date; stops once added
- [x] Publish and switch on reminders: weekdays 09:23, first run Monday 23 Nov (Willem chose Monday)
- [x] Fix: players who already paid their own fee can pay their partner's fee from the invitation

## Club documents (22 Nov 2026)
- [x] Rename "Rules & Constitution" to "Rules & Documents"; document categories (standard: Constitution & amendments, AGM documents, Financial reports; clubs add own) with member-visibility switches per category and per document; chairman and secretary can upload/share.
- [x] Copy constitutions clubs already uploaded for their Stitch application into "Constitution & amendments" (hidden from members until shared).

- [x] Finance audit trail: deleted lines struck through with who/when, reversals flagged, admins/chairman/treasurer only

## Finer permissions (22 Nov 2026)
- [x] Split Finance, Bar/POS, Members, Tournaments, Communications into main areas with sub-permissions; add Documents, AGM, Bookings for others. Existing whole-area grants keep full access.
- [x] Enforce sub-permissions in background checks (migration 0478) and on screens. Not yet tried with a real part-only login end to end.
- [x] Who may hand out permissions: unchanged (admins + office bearers; chairman not own) — Willem confirmed.

## Requests 22 Nov 2026
- [x] Club Documents tile: always visible on member home
- [~] Full admin → office-bearer roles (Willem approved 22 Nov): snapshot store + review list + apply/restore built (migrations 0479–0481, Club Admin → Permissions → "Office roles review"); Riverside snapshot of 13 people saved. AWAITING Willem's sign-off to apply roles per club (pilot Riverside → CSIR → Uitsig → rest); keep one club admin per club (Willem chooses); no member messages without approval
- [x] CSIR: removed 24 deleted test lines dated 5 Oct 2026 and earlier from the audit trail

## Club documents — AI description and dates (22 Nov 2026)
- [x] AI writes a short description of each uploaded document (editable)
- [x] Show uploaded date and document date (AI suggests the document date, editable)

## Office-role Apply at Riverside (22 Nov 2026)
- [x] Riverside templates set to defaults (owner-approved); template reset only writes when changed, so the chairman can Apply for others

## Office-role rollout status (22 Nov 2026)
- [x] Riverside, CSIR, Uitsig, Highveld done
- [x] Gordons Bay: Brad Chairman, Aam Treasurer, Daniel Mommsen Secretary — no full admins left
- [x] Durbanville: left as is — Theo Engelbrecht stays full admin until Charmaine signs up (owner decision)
- [x] St John's: left as is for now (owner decision)
- [x] Nelspruit: Susan Chairman, Rachel Treasurer, Vian Crafford Club Captain (captain rights only, booking rights kept — owner decision 22 Nov 2026)

## Committee approval requests (22 Nov 2026)
- [x] Approvals module (requests, approvers, signatures, attachments, audit) in Club Admin
- [x] In-app + email notifications from SquashHub main sender
- [x] Private email link per approver: view request, files, sign/approve or decline without logging in
- [x] One-time committee pop-up (Approvals + Club documents) for active/trial clubs, then publish
- [x] Approver list: every committee member except the requester must be selectable

## Junior association registration links (approved 23 Nov)
- [x] Club list confirmed switch per junior body; links only after confirmation.
- [x] Association leaders: zone/provincial admins add leaders to bodies below them (existing person or new with optional home club, one person record).
- [x] Junior registration link per body (create/copy/share/QR/switch off).
- [x] Public /j/:token page: club pick (body's clubs only), masked name search, existing/claim/new junior paths, missing-club request.
- [x] Junior registrations inbox (club admins or association leaders approve; DOB required; parent details + consent for under-18s).
- [ ] Live use waits on Vian: confirm each body's club list, add leaders, create links. Mpumalanga West has only 1 club and no club-list editor for regional bodies yet.
- [ ] PAUSED by Willem (23 Nov): review association office bearers and resulting permissions; suggestions only.
- [x] Junior link: automatic confirmation, full member details, parent consent on the form or via a private no-login email link (0494).
- [x] Junior consent channel: email only (Willem confirmed 23 Nov); no WhatsApp consent link.
- [ ] Association office-bearer roles/permissions review — paused by Willem.

## Visitor fee payable immediately (23 Nov)
- [x] Club switch (default off, Nelspruit on): visitor fee paid by card before booking when account credit is short.
- [x] Server rule on every booking writer; Stitch visitor-fee payment kept for that fee, not swept onto old fees.
- [x] Cancelled prepaid booking: money stays on the member account for later (Willem confirmed).
- [x] Booking screen pay prompt + resume after payment; admin switch; tests.

## Uitsig bar pictures (24 Nov)
- [x] Buddy item shows the small single-serve Coke container; brandy-plus-Buddy specials keep their existing pictures.
- [x] Checked for a Secunda Squash Club: none on the platform (nearest: Highveld Squash Club Witbank, Mpumalanga Highveld Squash Association).
- [x] Invites step: let the organiser pick which zones or districts to include in a junior tournament invite (zone/district audience selection).
- [x] Junior bodies: tournament pick list uses junior squad players, not body management

## 25 Nov 2026
- [x] Uitsig 24 Nov cash-up: added the three Yoco wallet top-ups (Ryno R211, Carel R500, Bradley R500 = R1,211) to the expected card figure (R5,720 to R6,931), listed separately, counted figures untouched, audited. Member accounts already had the top-ups correctly; no balance changes.
- [x] Shirts follow bar rules: account charge only with sufficient balance/credit

- [x] Nelspruit Teuton ST2 shoes in Club Kit: colour photos, supplier sizes, order-on-demand (no stock held)

- [x] Kayla de Jager / Reinhardt Falk Mixed Doubles: pair confirmed with Reinhardt as payer covering both fees. Server amounts checked — his link owes R310 (own R100 + her R210), her link owes R0. Offline marking or a payer switch needs Willem's go-ahead; neither screen opened as them.

- [ ] Resolve No Frills draw pairing warning: verify reciprocal pairs in the organiser view, refresh stale validation, and generate nothing without Willem’s explicit action.
- [ ] Confirm no player emails were sent during the No Frills pairing/draw checks.
- [ ] Fix No Frills invitation stage: recognise players already invited and stop Invite players opening a blank screen; reproduce before changing and verify without sending messages.

- [x] Old Player Ratings points screens retired for the new rating (data kept; tournament seeding still reads old points until moved).
- [x] Simplified Ladder and Rating cards (essentials first, extras under "More…"); Riverside check pending.

## Ratings visibility (29 Nov)
- [x] Add an admin rating-redo prompt after successfully mixing or separating ladders; both directions and Player Ratings navigation verified signed in at Riverside, original separate setting restored, ratings untouched.
- [x] Admin Ratings list on Player Ratings (name, rating, games, provisional, ladder position, search).
- [ ] Total revamp of the Ladder + Rating setup screens — awaiting Willem's layout answer (two simple cards).
- [ ] Decide how the old Player Ratings points are retired (data kept for now).
- [x] Ladder-seeded ratings final, with admin switch (Player Ratings)
- [x] No Frills draw sheets (1 Dec): Mark Schickerling replaces Jarrod Cousins with Bradley Hunt in Men A (no fee/balance change); 151 pool games created, 64 pictured games placed on Courts 1-4 for Tue 1 and Wed 2 Dec 18:00-20:55, 87 unscheduled, both days unreleased. Verified: 64 unique slots, no player double-booked, journal totals and ladder unchanged, draw notices off.
- [ ] No Frills follow-ups waiting on Willem: Jarrod paid R310 for two categories but now plays one; Mark's R210 entry fee is not raised; sheet says "Wynand & Marizelle" but the saved Mixed B pair is Wynand van den Heever & Marli Kat; 20:55 games run past the 21:00 GoBook reservation.
- [x] No Frills games page (1 Dec): day-by-day tournaments now list games by day and time (was internal "Round 1" opening at 20:55 with mostly TBD); saved times were correct. Planning court hours 3-4 Dec extended to 21:20 like 1-2 Dec. Not viewed signed in.

- [x] Stop stale No Frills draw emails despite notifications Off: 187 cancelled, zero pending, 881 prior sends retained; current-setting/cancellation checks deployed in both send functions; 8 focused tests pass. No global email or fixture changes.

## St John's stock count (1 Dec)
- [x] George's count loaded as stock on hand for 15 matched bar items (movement source `george_stock_count_2026_12_01`); no prices or money changed.
- [ ] Waiting on Willem/Rutendo: Savanna Dry 24, Mineral water 24, Sprite cans 48, Castle Light 221 are not bar items yet (need sell and cost prices); Energade, Famous Grouse, Gordon's Gin, Vodka, Mazoe and wine were not counted and still hold setup placeholders.

## Constitution as one source (2 Dec)
- [x] Suspension letter: prompted, editable wording, club default, preview (preview only until published).
- [x] Constitution under Documents as the single source: club setup points to it, Stitch application takes its copy from Documents, constitution summary (year end, suspension, committee meetings, AGM, voting) with corrections and "checked" mark, suspend dialog ticks suspension clauses or shows the upload hint. Uitsig read (23 clauses, year end December); other clubs press "Read the constitution" once. Stitch form not opened in the app.

## Tournament dates, times & courts (planning only, 2 Dec)
- [x] Plan agreed with Willem (approved 2 Dec): one "Dates, courts & times" page in Manage Tournament (before Generate draw) as the single source; covers once-off (weekend/week) and long-running tournaments. Found: No Frills setup copy says Fri 18:00-21:10 while the copy the schedule uses says 17:30-21:20.
- [x] Dates, courts & times build (Riverside pilot): shared days record + page in Manage (save checked in Riverside), extend-hours offer in import, provisional draw with per-day categories, No Frills copies aligned (17:30–21:20). Not run in the app: confirm dialog for displaced games, import extend offer, provisional draw end to end.
- [ ] Rollout reminder: Dates, courts & times + provisional draw are Riverside-only until Willem signs off, then all clubs.
- [x] Play-off option greyed out and labelled "No play-off" when the structure setup has no play-off (Willem, 2 Dec, screenshot image-564).

- [x] Manage Tournament (pilot): each collapsible section (Dates/courts/times, Daily schedule, Draw message, Player Notifications) gets its own header colour

- [x] Removed playing-day refresh (2 Dec): saved date changes immediately refresh draw validation and capacity; 1–2 December absent in signed-in Riverside check. No hosted changes; preview only.

- [x] Manage Tournament (pilot, 2 Dec): draw step always shown once the tournament reached Generate draw, in its own collapsible "Draw generation" section between Dates and Daily schedule. Preview only.

## Club Rankings: one rule per kind of game (3 Dec 2026)
- [x] Single "What each kind of game does" table replacing "What moves the club ladder" + "What changes Rating"
- [x] "Position first, rating follows" rule (pure logic + tests + server path, audited, reversible)
- [x] Clear 1-2-3 steps on the Rankings & rating page: 1 rank players on the club ladder by hand, 2 seed ratings, 3 apply – then it runs itself
- [x] Rating is the fixed SquashHub system: drop the separate "Rating formula" page, keep one short read-only sub-note on the Rankings page (Willem, 3 Dec)
- [x] My Stats: once a player is seeded, replace "provisional" with "SquashHub club rating" and show the club ranking (Willem, 3 Dec)
- [ ] Rollout reminder: "What each kind of game does" table is Riverside-only (not yet saved there); Nelspruit after its rating proposal is decided, then other clubs on Willem's approval. Not built: reversing a position adjustment when a result is reset (reset is refused instead).

## Tournament last day & availability (3 Dec 2026)
- [x] "Keep some games of every category for the last day" tick on the last day in Dates, courts & times; provisional draw holds back an even share per category. Rule tested; not run on screen.
- [x] Provisional draw, Auto-fill day and Add picked avoid players' unavailable times. Hand moves still unchecked.

## Limpopo junior family messages (3 Dec 2026)
- [x] Wording: Vian's contact details approved; WhatsApp carries the private link; explains everything runs on SquashHub, register under your club, linked to Limpopo Junior Squash; club address when known, else SquashHub. Sender built and deployed.
- [x] Test copy to Willem sent 6 Dec; families sent after his OK (see Limpopo family rollout above).

- [x] Fee category qualifying ages (pensioner default 60, Nelspruit 65, scholar under 19) + committee warning on the Members page (3 Dec 2026). Rule tested; screen not checked signed in.
- [x] Renewal age run (3 Dec 2026): per category "At the age limit, move members to"; list on Members page from one month before renewal; committee approves, audited, category change only. Rule tested and list query tried read-only; approval and screens not exercised signed in.
- [ ] Each club must pick the "move to" category per rate (none set yet, so nothing is proposed); Nelspruit: confirm Juniors → Individuals and which rates move to Pensioners.

- [x] Date of birth (4 Dec 2026): home-page reminder when missing (not a popup, returns next sign-in); can be saved without an ID number – member is linked to their existing player record or given one; visitors excluded. Rule tried on live data and undone; screens not checked signed in.
- [x] New applications (4 Dec 2026): fee category suggested from date of birth (ID only pre-fills it) using the club's own age limits; warning when the chosen rate does not fit the age. Rule tested; form not checked signed in.
- [x] Date of birth chooser (4 Dec 2026): Day / Month / Year lists replace the calendar on every date of birth field (profile, admin edit, home reminder, application, junior pages). Tested; not checked on a phone.

- [x] Court age rule moved from the court list (where the bin deletes the court) to Booking rules, under "No back-to-back slots" (4 Dec 2026). Screen not checked signed in.

## Automatic lights and arrival check (4 Dec 2026)
- [x] Built for all clubs, everything off: one Club location (IoT / Shelly), "Lights go on automatically with every booking", arrival check per court with minutes / lights off / open slot, "I'm here" banner, door opening counts, admin Mark arrived / Restore, release with in-app notice, minutes-used lights fee and existing peak no-show penalty. Rules trialled on Gordons Bay data and undone; screens not checked signed in, no real lights switched.
- [ ] Test at Gordons Bay with Willem (switch on per court), then Uitsig after its Shelly installation and move off GoBook.
- [ ] Willem to confirm: penalty stays peak-time only (as built) or any time of day.
- [ ] Uitsig R784 card swipe ~19:23: no matching record in the last 3 weeks; waiting on Willem for the date

## CSIR AGM minutes (7 Dec 2026)
- [x] Verified clause 10.3: 25% of members eligible to vote, not 10%.
- [x] Removed estimated attendance; signed register and confirmed 15-minute wait recorded in validated Word/PDF v4.

## Connection alerts by SMS and WhatsApp (7 Dec 2026)
- [x] Admin chooses Email / SMS / WhatsApp for device connection alerts; test button sends on the chosen channels.

## Junior squash district logos (7 Dec 2026)
- [x] Logos drawn in the "modern player" style for Limpopo, Mpumalanga, North West and Vaal Triangle Junior Squash.
- [x] Northern Country Districts Juniors zone logo in the same style.
- [x] All five logos saved as each body's logo (only where none existed). Not checked on screen.

## Early payment bonus (8 Dec 2026)
- [x] Club setting on Fees (off at every club): percentage, pay-by date, fee year; bonus credited to the payer's member account when the annual fee is paid in full by the date; shown as the club expense "Early payment bonus (club sponsored)"; taken back if the payment is undone; catch-up for members who paid before switch-on.
- [x] Annual fee invoice email states the bonus (percentage, date, amount) when the club has it on and the fee can still earn it.
- [x] Annual fee invoice email mentions paying monthly where the club's provider supports recurring payments and the member's fee category has Recurring switched on.
- [ ] Willem: switch on for CSIR (10%, 31 Jan 2027, fee year 2027) and send himself a test copy of an invoice email before the real send.
- [x] Uitsig 2026 history before SquashHub (1 Jan–15 Oct) and 31 Dec 2025 balances POSTED 8 Dec after Willem's approval: 27 journals `UIT-LEGACY-*`, bank and COT balances unchanged, trial balance in balance; workbook v7 sheet "Entries posted". Member accounts untouched.
- [ ] Uitsig follow-ups for Deon/Willem: Summer League fees received before SquashHub R11,006.17 (liability); Mielieland tour funds R8,752.50 (asset); 27 Oct PayFast payout booked as Lights income R18,993.97 looks mostly Summer League; 3 Nov municipal charge entered through the bank (R1,967.00 vs R1,966.02); bank reconciliation screen not checked after the posting.

## Umar / Zak R50 transfer (8 Dec 2026)
- [x] Transferred R50 from Umar's R330 payment dated 1 Dec 2026 to Zak through `admin_post_journal` (`a5002026-1201-4f32-9a6b-330000000050`). Both signed-in member statements show the lines; Umar owes R265 and Zak has R50 credit (his 8 Dec visitor fee was also paid by card). Only two debtor legs; bank/income unchanged.

## Uitsig COT Utility Account (8 Dec 2026)
- [x] Deon's municipality journal was refused with "choose the member": the club-made COT Utility Account rolled up to member Accounts Receivable. Willem approved; account made standalone (carries on Other Assets), its two entries (R392,925 opening, R1,967 3 Nov) moved with amounts/dates unchanged and logged in the ledger change history. Club-made accounts can no longer roll up to Accounts Receivable or Member Credits. Journal form checked signed in at Uitsig (not saved); Deon still to post his entry.

## Renewal invoice batches (9 Dec 2026)
- [x] Newest generation under New invoices, all earlier/existing invoices under Archive; Delete new invoices removes only that batch's unsent, unpaid rows and linked draft journal lines. Server refuses older batches; paid/sent invoices stay. Four focused tests pass; signed-in Uitsig phone check shows New 0 / Archive 85, delete unavailable in Archive. No invoice generated, sent or deleted. Preview only, not published.

## Deon fee-change error and invoice count (9 Dec 2026)
- [x] Correct scoped renewal approval so Fees holders retain the approved category; temporary-member regression covers scoped, unscoped, wrong-member and unauthorised edits and role protection. No real category changes.
- [x] Explain Uitsig’s 200 invoices from actual category counts; no generation cap. Premium Per Month (one member) not invoiced; no new invoice generated.

## Deon member eye view (9 Dec 2026)
- [x] Members view-only holders (e.g. Treasurer) can use the eye on Members; full-admin rights unchanged. Re-checked 9 Dec 15:15 UTC as Deon after fixing the view dropping back on a data reload: home and account page open as the member, Exit returns to Deon.

## Uitsig missing 2027 invoices (9 Dec 2026)
- [x] Reconciled: 242 active members; 193 invoiced; Danie Naude (Pensioner R2,100, moved after/outside the run) not invoiced because Pensioner was not in the run; 18 have no fee category; 30 on free categories (Club Subsidised 16, Club Committee 9, Honorary 4, Centurion Junior 1). The 200 include 3 suspended and 4 resigned members.
- [ ] Willem/Deon to decide: give the 18 members a fee category, run Pensioner, and whether the 7 suspended/resigned invoices should be removed. Nothing changed.
- [x] Members page: amber notice and "No fee category (N)" filter for current members with no fee category (they get no invoice and are skipped by both age checks, which read the category's rules). Checked signed in at Uitsig: 18 shown, filter lists exactly 18. Display only; preview, not published.
- [x] Edit Membership Types opened to Fees holders (Treasurer) through one audited action that changes only the fee category. Trial as Deon (undone): category saved, ordinary member refused; Deon's screen shows the button and list. No real member changed. Preview, not published.

## Invoice email: Set up recurring payment button (9 Dec 2026)
- [x] All clubs: annual fee invoice email shows Option 1 once-off and Option 2 recurring with a "Set up recurring payment" button (private 60-day link, no sign-in) plus the My Account route. Page `/setup-recurring` shows member, fee, allowed periods and day; amount and member come from the invoice on the server. Checked signed out with Lazelle's real link: page loads, tampered/extended links refused, wrong period refused, Stitch card page link returned (test setup cancelled, nothing charged).
- [ ] Real card test by Willem/Deon on Lazelle's invoice (card step, return page and activation not checked by the agent).
- [ ] Open: "Pay now online" button in the email only works at PayFast clubs; at Stitch clubs (e.g. Uitsig) it shows "Online payment unavailable". Not changed; awaiting Willem.
- [ ] Open: members without a SquashHub login get no button (a monthly arrangement must belong to a login).

## Uitsig members showing R2,580 owing (9 Dec 2026)
- [x] Deon: members (e.g. Elsie Morkel, JP Pretorius) showed R2,580 owing with an empty statement. Cause: for members with no ledger lines the Members page added up fee rows, including their own generated-but-unsent 2027 draft invoice (102 Uitsig members, 47 at R2,580); not Lazelle's data. Drafts are now left out of the member balance and the totals line. Checked signed in at Uitsig: Elsie R0, Lazelle R2,577 (matches her ledger). No account changed.

## Lazelle's test invoice with the recurring button (9 Dec 2026)
- [x] Test copy of INV-2027-00226 sent to Willem (willemp75@gmail.com) with both buttons.
- [ ] Copies to Lazelle (lazelle@live.co.za) and Deon (groenewald.deon917@gmail.com) are held: the club address (uit.squashhub.co.za) only gets the new `/setup-recurring` page after this turn's code reaches it, so the button would show "Page not found" until then. Send on Willem's word once his own copy's button opens.

## Recurring set up before the invoice is sent (9 Dec 2026)
- [x] Activation now puts an unsent membership invoice on the member account first (trial that undid itself: R2,580 → R2,820, first R235 recorded, account R2,585) and the invoice email confirms the monthly payment. Wired into all four activation routes; the automatic send itself has not fired on a real activation yet.
- [x] Goosens: invoices added to accounts (Jan R2,585, Ebert and Tiaan R1,045 each outstanding) and three invoice emails sent with the confirmation; test copy of Jan's to Willem.
- [x] Willem (9 Dec 2026): the monthly option stays open on My Account before the invoice is sent.

## Uitsig GoBook credit transfer (move to Shelly, 10 Dec 2026)
- [x] Read every linked Uitsig member's Lights balance from GoBook (9 Dec, read-only): 193 members in credit R30,788.37 (183 active R27,724.71; 10 resigned/suspended R3,063.66); 6 owe R135.12; 7 linked with no Lights account; 52 not linked. List saved in Files. GoBook's figures are mostly its 00:02 nightly snapshot.
- [x] Posted Willem's approved `Go_Book_Light_10_Dec_2026.xlsx` credits exactly as rounded: 154 members, R23,799. Excluded seven Delete rows and four debt rows, Damian Groenewald and Jarrod Cousins. Philip Earle's R12 follows the verified merge to Hendrik. Readback: 308 balanced journal lines, 154 unique references, all 154 account deltas correct; source hash/row and prior balances audited. No imported bank/income entries; GoBook untouched.

## Free-light member allowance (10 Dec 2026)
- [x] Show remaining free lights separately on member home; blank limit shows Unlimited. Browser checked limited, unlimited, exhausted and non-entitled states with mocked member/status values; 22 existing tests pass.
- [x] Uitsig visibility checked: Willem Pretorius (Test) has free lights and R100 limit, but club hourly light fee is R0. Existing status/UI requires a positive SquashHub light fee, so the allowance is hidden; not caused by GoBook. No club settings changed.
- [x] Eligible free-light members bypass zero/negative balance gates; optional yearly member limit, audited Edit/Save, usage tracking and My Account notice. Blank means unlimited; 1 January reset; partial sponsorship and exhausted-allowance normal rules tested with rolled-back SQL, including shared-game attribution and multi-charge caps. Six focused React tests pass; browser notice states checked with stubbed values. No real limits, balances, bookings or devices changed. Preview controls await publishing.

## Shared Shelly connection (10 Dec 2026)
- [x] Both Cloud settings saved from any device share across the club; court automation inherits via compatibility mirrors. Four focused tests, isolated rolled-back SQL and mocked browser court-to-court/main-door checks pass. No real settings or hardware changed; editor awaits publication.

## Book a court for another member (Willem, 10 Dec 2026)
- [x] "Book for" choice on the booking screen for club admins, every listed office bearer and anyone ticked "Book a court for another member". The member booked for pays and keeps his own limits; the booker is only recorded and may change/cancel; in-app notice always sent. Rolled-back trial at Riverside: committee booking saved under the member, fake booker and ordinary member refused, own booking unchanged; 14 focused tests pass. Not opened on screen; not offered at clubs still booking through GoBook; preview until published.

## Event light fees shared after attendance (Willem, 10 Dec 2026)
- [x] Events set to "split among attendees": nothing charged at lights-off; organiser/club admin prompted on Events and home to confirm who played; total of all the event's courts shared to the cent among those ticked; nobody ticked = organiser pays; submitted once. Rolled-back CSIR trial (two courts R100 → 33.34/33.33/33.33 with 6 ledger lines, ordinary member refused, second submit refused, organiser paid R50) and stubbed browser check pass. Event days from 11 Dec 2026 only.
- [x] Misfits Doubles (Uitsig): Willem chose sharing among who played and then proposed a normal SquashHub event instead of linking the old GoBook bookings; no extra build. Waits on Misfits creating a weekly event (3 courts, lights "Split among attendees"); the six imported bookings on 11 Dec stay on the Misfits Doubles account unless cancelled first.

## Visiting players at events (Willem, 11 Dec 2026)
- [x] Add players from other clubs to an event by name (Name – Club); "Who played?" shares light fees among members and visiting players, each visiting share charged to the organiser with a per-player record. Rolled-back trial passed.
- [x] Email invitations with a no-login Accept / Decline link per event day, sent only on the organiser's button; replies show on the event page and pre-tick "Who played?". Rolled-back trial of link, accept and decline passed; no real email sent yet. Willem to press "Send a test copy to me" first. Needs publishing.

## Event creator does not share light fees (Willem, 11 Dec 2026)
- [x] Add the Event creator shares in the fees switch, saved per event; when off, the creator is omitted from attendance and cannot be charged a player's share.
- [x] Finished the chosen visitor rule: visiting players share equally, with each visiting share charged separately to the creator's account; creator pays no share of his own. Signed-in mixed trial (2 members + 2 visitors: R47.25 each) and visitor-only trial (2 × R94.50 to creator) passed; creator tick refused, all test data removed. Ten focused tests and stubbed mixed/visitor-only browser checks passed. The Misfits account's own event is switched off; Johann's separate event is unchanged. Needs publishing.
- [x] Event light fees: an invited player whose record at the club is visitor-type is charged to the organiser (one line per visitor), not to his own visitor account; move Martin Banda's R15.69 (MisFits 11 Dec 2026) to the MisFits account.

## Automatic Bluetooth fallback for lights (Willem, 12 Dec 2026)
- [x] Lights fall back to Bluetooth when the court switch is offline; silent in the phone apps, one tap in the Android web app; session recorded for the fee.
- [ ] Test on one real court with an Android phone (waits on Willem at a club, with Bluetooth control enabled on the Shelly and the club Bluetooth backup switched on).
- [ ] Release new Android and iPhone app versions (waits on the app build and store release).

## Plain member numbers for existing members (Willem, 13 Dec 2026)
- [x] Durbanville: DSC removed from all 332 existing numbers; next new number 14632.
- [x] Uitsig: prefix removed from all 261 existing numbers; Christian Reeve, Elmien Brink and Yolandi Strydom renumbered 7504–7506; next new number 7507.
- [x] Bank statement import matches plain member numbers only as whole numbers.
- [ ] League list codes for players without a league number can clash between plain-number clubs (waits on Willem's decision; no clash today).
- [x] Compare the Uitsig club list (11 Dec 2026) with SquashHub; spreadsheet in Files.
- [x] GoBook number matching also requires a matching name; wrong Durbanville link (Christopher Rabie) removed.
- [ ] Put Christian Reeve (3894), Elmien Brink (3895), Yolandi Strydom (3896) and Johann Snijder (3876) on their club-list numbers (waits on Willem's choice for the members now holding 3894–3896).

## Durbanville list of 14 Dec 2026 (waiting on Willem)
- Done: opening balances removed (all member accounts zero, audited); 12 new members imported.
- Done: all 255 fee invoices of 14 Dec removed (audited); Theo Engelbrecht was emailed his 2027 invoice before removal.
- Done: numbers set to the club spreadsheet as the only truth (Willem, final): Eli Cox 14626, Dale Adams 14627, Hugo van Aarde 14628, Andre Smit 14629, Jarred Coppin 14630, Cameron Garvey 14631, Christopher Rabie 13342; not on the list and moved on: Richard Beck 14636, Toni-Lee van Niekerk 14637, Vanessa Rabie 14638, Morne Grove duplicate 14639.
- Waiting on Willem/club: whether Vanessa Rabie (14638, same contact details as Christopher Rabie 13342), Richard Beck and Toni-Lee van Niekerk belong on the club list; decline Morne Grove's duplicate application (14639); Cameron Garvey also has an old visitor record.
- Done 14 Dec 2026: membership renewal date (invoice date) and payment due date split; Uitsig due 31 Jan, Durbanville due end Feb; member account unaffected until the due date (My Account, member home, Player app figures).
- Open: Club Admin member balances still show a not-yet-due invoice as outstanding (books view) — ask Willem whether to hide it there too. Send Willem a test copy of the invoice email before the next real send.

## Family packages where every member pays (approved 14 Dec 2026)
- [x] Fee per kind of family member + "who pays" choice on the Family package card
- [x] Activation follows relationship and billing mode; main member gets pay access
- [x] Club Admin → Members → Families: link, remove, suggested families
- [x] Durbanville settings (Family + Dual packages, each member invoiced)
- [x] My Account: main member sees each family member's unpaid fees and pays per member account
- [ ] One card payment for the whole family (needs a tested way to land the money on each member's account; held)
- [ ] Invoice email: family breakdown with "Pay for the whole family" / "Pay my own fee"; child invoices without an email go to the main member
- [ ] Change the main member of a family (today: remove and link again)
- Not run as a signed-in admin yet: link/remove in the Families view.
- Open: reply on Nelspruit "Fees for a student?" ticket and let the help assistant read a club's fee list — waiting on Willem.

## Booking messages follow the club setup (Willem, 14 Dec 2026)
- [x] Booking pop-up: "Confirm this booking to me" / "Remind me" removed
- [x] Confirmation to both players from the database, delivery method from the club's Booking rules
- [x] Reminder sender rebuilt: club setup only, both players, once per booking; switch off at all clubs except Uitsig and Durbanville, default off
- [x] Go live (Willem's OK 14 Dec): app setting `booking_reminders_live` = true, hourly check `booking-reminders-hourly` (10 past each hour, `only: bookings`); Uitsig only for now, Durbanville's switch is off
- Not seen yet: the first real hourly reminder at Uitsig (check `bookings.reminder_sent_at` / delivery log).
- Not exercised: a real booking at a club with confirmations on (Uitsig, Durbanville).

## Counter mode bookings for barmen (Willem, 14 Dec 2026)
- [x] Server: PIN-session RPCs to list a member's upcoming bookings, see a day's open slots, book for a member and cancel a member's booking (member's own limits/balance apply, barman recorded)
- [x] Counter screen: "Court bookings" button and dialog; club switch in Bar / POS settings (off everywhere)
- [x] Tests; rolled-back live trial at Riverside (book, list, cancel, refusals)
- Not exercised: the window on a real counter tablet with a real PIN. Open: members without a login cannot be booked for at the counter (cancel works).

## Peak time not for two young players (Willem, 14 Dec 2026)
- [x] Club age setting under Courts → Booking rules (blank everywhere); checked when a booking is saved
- Open: Willem to say which club and age to switch on.

## Lights stay on when a booking is lengthened (Willem, 15 Dec 2026)
- [x] Cause found (Brian Paterson, Uitsig Court 4): switch's own timer kept the old end after the next slot was added
- [x] Lights check re-sends the switch-on with the new end; tests
- Not exercised: a real lengthened booking at a court.

- [x] Committee emails also for visitor applications and visitor pass purchases (1/3/30-day), with "please approve" when the club requires pass approval (Willem, 15 Dec 2026)
- [x] Committee emails (membership applications, visitor passes): Willem approved the test copies; switched on at all clubs 15 Dec 2026
- [x] Fees page: move "Fee changes for <year>" log to the bottom, collapsed, with an open-log control (Willem, 15 Dec 2026)
- [x] Possible peak no-shows / penalties list: show court name instead of court id, and the players of each booking (Willem, 15 Dec 2026)
- [x] Possible peak no-shows: Ignore (leaves the list, nothing charged) with Put back; Waive stays on charged penalties (Willem, 15 Dec 2026)

## Attendance-only Uitsig trial (15 Dec 2026)
- [x] Dismissed all seven currently listed Uitsig possible no-shows without charges or cancellations.
- [x] Separate attendance-only observation after ten minutes; trial scheduled until 17 Dec 09:01 SAST, court enforcement unchanged.
- [x] Recorded arrivals excluded; unknown attendance after fifteen minutes; focused logic and screen tests.
- Pending publication: new web/PWA location collector and review labels. Signed-in browser check redirected to home; screen behaviour verified with isolated tests instead.
- Open: real players to use SquashHub with location permitted during the two-day trial.
- [ ] Booking rules matrix per fee category (built 15 Dec; open: Willem to set Uitsig Premium rule, publish, then rollout reminder) (peak / normal hours): plan given 15 Dec 2026, awaiting Willem's decisions before building. Examples: Uitsig only Premium may make several peak bookings on the same day; Durbanville no peak bookings for junior categories (by category, not age). Also: GoBook clubs get one "Apply GoBook rules" tick instead of the matrix; days-ahead booking window per category. Existing club settings must carry over unchanged as the club standard row; no club sets anything up again. APPROVED 15 Dec, building: (1) table+resolver+enforcement migration, (2) two-tab screen with matrix, (3) web booking screen uses member rules, (4) tests, pilot Uitsig, remind rollout. Per-court young-pair rule stays on the screen. GoBook clubs: SquashHub applies no per-type rules; GoBook accepts or rejects.

- [x] Light fees per membership type: bold centred PEAK HOURS / NORMAL HOURS headings; separate hourly category rates; shared games charge each player half at his own rate (Willem confirmed 15 Dec 2026); existing club standard and historical charges preserved. Migrations and charging service live, 59 focused tests and rolled-back Uitsig rate lookup pass. Screen verified signed-in at CSIR; Uitsig tenant switching did not take in preview, so its rows were component-tested. Needs publishing; no real relay or account charge exercised.

## On-demand payroll (15 Dec 2026)
- [x] Replace fixed-payday blocking with explicit repeatable runs; retain prior payouts, rolling attendance cutoff, permissions and unpaid-tip cap.
- [x] Remove fixed payday setup, verify run review and repeat-run safeguards without a real payout; 28 focused checks pass, signed-in review makes no payment request.
- [x] Owner chose zero suggested fixed salary when already paid for the same month; explicit admin override retained.

## Temporary membership and dated visitor passes (approved 15 Dec 2026)
- [x] Database: temporary role, temporary fee types (off everywhere, R0), dated periods, approve-then-pay flow, booking gate (migrations 0711, 0712; date rules and booking decision in src/lib/visitor-pass.ts with 9 tests). PAUSED here on Willem's instruction to fix the GoBook booking first; not checked yet: chairman approval against the finance guard, applicant emails
- [ ] Visitor passes: database accepts a start date; the pass screen does not ask for it yet (passes without a date still run in hours as before)
- [ ] Screens: Fees, sign-up choice, approvals, member "Request another period", visitor start date
- [ ] Emails to applicant (approved please pay / declined): test copies to Willem first, nothing switched on
- [ ] Tests, Riverside signed-in check, rollout reminder

## Durbanville: Theo Engelbrecht booking missing from GoBook (15 Dec 2026)
- [x] Three routes could save a GoBook club's booking in SquashHub only (Player app, web before settings loaded, offline); all now send to GoBook or refuse. Open: Theo's 15 Dec 15:30 Court 4 booking is still SquashHub-only; needs publishing for the web part; Player app cannot book at GoBook clubs until it can send to GoBook.
- [x] (Willem 15 Dec, first priority; Theo's booking placed on GoBook, ref 3712306; retry worker, wake trigger, hourly backstop, web note built; open: publish web part, a real unreachable-GoBook case has not occurred yet, Android app does not yet display the gobookSync note) Theo's booking: say whether GoBook refused; place it on GoBook. Future: a failed GoBook send must say so, retry automatically, and the booking must not show in SquashHub or must be marked "Not synced with GoBook". Temporary membership paused meanwhile (database part live, screens not built).
- [x] Publish the website, then send the approved booking-rules feature update (15 Dec 2026): 20 in-app notifications sent across 7 non-GoBook clubs, no failed sends; campaign d03babc5-036f-4cab-8f6d-d40c8c2d002a. Once-only dismissal tests passed; signed-in link check blocked by member identity confirmation.

- [x] Registration by league number: any number on the league list is accepted (owner rule 15 Dec 2026); live, 6 tests.

- [x] NSF0039 linked to Magalan Pather (Uitsig member 3914).
- [x] NSA member refresh reads NSA's full member list (live, run 15 Dec 2026).
- [ ] NSA refresh follow-ups awaiting Willem: automatic daily refresh; store SquashSA validity and sex; NSA administrator login for email/phone/validity date.
- [x] Checked Uitsig email sending on 16 Dec: 45 renewal invoices sent (40 today, latest 13:22 SA), 168 pending (165 with email), zero failed; no queued/sending/failed paced outbox rows. Latest invoice run stopped on CPU time exceeded, not pacing; automatic send date remains 18 Dec. Read-only investigation, no emails sent or settings changed.
- [x] "Did you know? Lights on before your game" member update (16 Dec 2026): Willem approved; posted once to 195 distinct active member logins at Uitsig + Gordons Bay through the existing Updates inbox and notifications. No email/WhatsApp or booking/light changes; signed-in handset viewing remains untested.
- [x] Visiting players' record book (Willem 17 Dec 2026): organiser records payments from visiting players (e.g. Martin Rolfe R100 at Misfits) and light-fee shares come off the balance, across all his events; organiser-only, Super Admin view to check; no member account or club books touched. Open: signed-in check on the event page, publishing.
- [x] Visiting event players pay online into the organiser's member account (Willem 17 Dec 2026): organiser sends a private no-login link from the record book (WhatsApp / copy); the player sees his balance and pays by card (R10–R2,000) as a normal top-up on the organiser's account, card fee as for any member top-up; completed payments write themselves into the record book once and cannot be removed. Open: a real paid payment end to end, signed-in check of the record book buttons, publishing.

- [ ] Member message "do not use the Play Store Android app yet" (Willem, 17 Dec 2026): draft given in chat; waiting for his OK and which clubs before sending.
- [x] (built 17 Dec; open: publishing, not exercised with a real visitor) Event visitors typed in by the organiser (Willem 17 Dec 2026): must not be a club member or club visitor at all and get no member number; keep them on the event only, with fee share, chosen payer, invitation and payment link still working.

- League players, one rule from club to regional league (Willem approved the plan 18 Dec 2026; all clubs; interest tick kept, no number needed, reserves active, club invoices from its own Fees setup):
  - [x] Old "Joined league associations / pay the league fee to become active" block removed from My Account.
  - [x] League player check (differences list, read-only, with download) on Club Admin → Leagues per league; status lookup, home page league line and Profile interest tick built.
  - [x] Old "plays league" tick follows the teams at every club (Willem approved 18 Dec 2026): aligned once (95 lost the mark, 80 gained it; earlier mark kept per member), hand changes are replaced by the teams; league's own member list, numbers, fees untouched; staff and league workspaces left alone.
  - [x] Team screen: player pool grouped Would like to play / Played last season / All other members; "Start from last season's teams" (the existing copy option, renamed).
  - [x] Members list shows "In team: …"; Edit member shows the team line and the ticks are explained as league numbers only; onboarding asks "I would like to play league" and saves the interest. Open: the league-number ticks on Edit member and Profile are still there (they keep league numbers), not signed-in checked.
  - [x] Fees: players in teams vs invoiced (and not yet sent) on the league fee line; member import no longer adds league fees from the old tick.
  - [x] Regional league: "League players <season>" list under Leagues, read from club teams, "Number awaited" first, with download.
  - [x] New Year rollover approved 18 Dec: annual midnight-Johannesburg refresh clears last-season-only marks; preserves new/future-season placements and history. Migration 0749 live; 17 tests passed.
  - [x] Daniel sent the league/year-rollover handover via Willem’s Slack on 18 Dec, with preview/live status and untested native paths.

- [x] Mandatory missing DOB after member sign-in (18 Dec 2026): home/protected pages require private saved date; rand clubs allow six-digit SA ID prefix; 11 tests pass, preview only.
- [ ] Android mandatory-DOB screen: handover sent to Daniel via Slack 18 Dec; native implementation/release and real-device checks pending.

- [x] Solo/visitor booking light-fee display correction (18 Dec): Share light fees only with selected member partner; 18 tests and signed-in CSIR no-save check passed, preview only. Android handover prepared in issue log; native checks pending Daniel.
- [x] Annual league-interest confirmation (Willem, 18 Dec 2026): from 1 January ask each active playing member Yes/No for the season; use the existing Profile “I would like to play league” toggle and the same team-selection interest list. Database live, web preview verified, 30 focused tests passed; Daniel received the Android handover via Slack.
- [ ] Android annual league-interest confirmation: native implementation, release and real-device checks pending Daniel; website remains unpublished.

- [x] International self-service club registration (19 Dec): separate form, verified-email creation, atomic club/admin/free-trial setup and international link. 18 focused checks, desktop/phone form checks and live invalid-consent refusal passed. No real registration/email-confirmation round trip; web publication pending.
- [x] Club usage/SLA check (19 Dec), read-only: recent operational records without SLA at CSIR, Durbanville, Meyerton and St John’s; September match records also at Harlequins Defence and Pretoria Country Club (not proof of current use). Nelspruit/Riverside/Uitsig signed. No original creator on these legacy rows is not proof of non-registration; findings delivered in chat.

- [x] International currency selection (20 Dec): worldwide options and matching browser/server/writer validation; rates agreed on registration, no rate conversion. 195 tests and desktop/phone checks passed; writer and create-club live. Website publication and real signup/native checks not performed.
- [x] Existing members registering with email and password at a club now confirm with a 6-digit code sent to their saved cell number instead of a confirmation email (Willem, 20 Dec; migrations 0759/0760, `existing-member-code` deployed). Email confirmation stays for members without a saved number, shared addresses and associations. 26 tests and a phone screen check pass; no real code sent or login created, so SMS delivery and a first real sign-in are untested; website publication pending. Vanishing popups Tobias mentioned not investigated (screen unknown).
- [ ] Emails landing in Spam (Willem, 20 Dec): sign-up confirmation and password-reset emails now come from noreply@reg.squashhub.co.za (deployed, inbox not yet confirmed — Willem to try a password reset to a Gmail address). Other member emails from the SquashHub sender still show @squashhub.co.za and likely hit the same strict DMARC quarantine; waiting on Willem's choice: relax the DMARC record at the domain provider, or switch those emails to the reg address too.


- [x] Court grid event name (Willem, 21 Dec): club events show "Event name – Event" without the club name; display only, saved booking names unchanged. 21 tests pass, preview only, not checked on a signed-in grid.
- [x] Tournament link created automatically with a new tournament (Willem, 21 Dec; migration 0762 live). Existing tournaments untouched (older ones keep the one Enable button); a real tournament creation was not exercised. Read-only `tournament_member_links` live for the Player app.
- [ ] Android Player consolidated change list (15 items: Home, Courts calendar, Events, Play tab, lights/Bluetooth) sent to Daniel via Willem's Slack 21 Dec; native implementation, release and real-device checks pending Daniel. Open on our side if Daniel asks: SportyHQ rankings, pyramid layout and league result totals for the Player app.

- [x] Unfinished monthly-payment setup: once-only login prompt, Complete Now / Complete Later (keep in bell) / confirmed Cancel. Cloud state live; web preview, 15 tests and simulated desktop/phone checks pass. Real provider completion/cancellation untested; publishing pending.
- [ ] Android monthly-payment reminder: handover sent to Daniel via Slack 21 Dec (batch also covered confirmed event reply, finished-booking cancel refusal, international currencies; Play Store description instruction sent separately); awaits Daniel’s native implementation/checks.
- [ ] Event edit now saves unticked members as no longer invited (Willem, 21 Dec; migration 0766 live, 26 tests, rolled-back trial). Not checked on screen. CSIR Thursday Socials still has all 121 members invited: Willem to untick down to his group, or approve copying the 12 from the older Thursday Social. Publishing pending.
- [x] Event Open clarified from screenshot: the existing card link is now larger and green, checked on the real CSIR event at desktop/phone widths.

- [x] Event cards: larger green Open, coloured controls and one-date court release before start. 13 focused tests and signed-in CSIR desktop/phone picker checks pass; no real courts released, physical lights untested. Cloud rules live; web unpublished; Android handover prepared, unsent.

- [x] Released courts now show Add Court by name for that date; Close replaces misleading Keep courts. 18 focused tests pass; real CSIR released Court 2 displayed desktop/phone, simulated Add refresh tested without changing real booking. Cloud rules live; web unpublished; physical lights and Android untested, handover unsent.

- [x] CSIR invoice 10060 review email (22 Dec): approved 27% wording, no prices/VAT in body; sent only to Willem's CSIR email via saved Super Admin SMTP with exact v3 PDF attached. Mail server accepted and audit recorded. Committee send held for Willem's review approval; no committee mail sent.
- [x] Final CSIR invoice 10060: club email corrected to saved CSIR.squash@gmail.com, draft labels removed, branded signature added; revised test with final PDF sent only to Willem and accepted by platform SMTP. Willem subsequently approved committee + club distribution.

- [x] Approved CSIR invoice 10060 delivered to five current committee members (including Willem) and CSIR.squash@gmail.com via saved Super Admin SMTP; club address removed from body, final PDF and branded signature retained. All six SMTP acceptances and audit writes verified.

- [x] Android Slack audit (22 Dec): confirmed #squashhub-player-android-public and read full available public/private Android channel + Daniel DM histories; compared the 15-item release report and prior handovers. Reissued existing Nelspruit device failures/named grouped buttons/Past slot batch, requested per-item reconciliation, Slack ok=true, message 1797940894.863999. Audit: docs/ANDROID_SLACK_AUDIT_2026-12-22.md. Saved future destination; Willem subsequently authorised and sent the latest collected batch in the same message. Native implementation and physical verification await Daniel, not claimed complete.

- [x] Add Willem’s newly authorised collected Android batch to the same public-channel handover (22 Dec): event/tournament/league booking labels, remove booked-card end time, full organiser management through existing PWA pages; held-batch status updated to SENT; same-message Slack update accepted and complete sections retained.
- [x] Court display: day selector (today + 7 days) in Now and whole-day views, chosen day carried into the booking page.
- [x] Highveld Squash: create the court display link and switch on member bookings from it; give Willem the short link.
- [x] Court link + outside bookings on by default for all clubs (auto link on first court).
- [x] Riverside member UI pilot: prototype-style Home, Courts, Account and More presentation with the supplied logo’s navy/yellow/pink and Barlow typography; existing functions and other clubs preserved. 26 focused checks passed and actual Home components visually checked at desktop/phone sizes. Signed-in route checks remain unverified because the preview auth service hit a temporary backend connection-slot limit; not published.

- [x] Riverside dashboard attendance: unanswered invitations appear four calendar days ahead above courts; old organiser light-fee prompts remain only in Events. 39 focused tests and isolated real-component desktop/phone simulated reply checks pass; actual invited-member signed-in view remains unverified, publication pending.
- [x] Renewal sender finding resolved for the requested invoice: Cayden successfully sent via existing single-invoice sender on owner approval; posting is no longer dependent on email delivery. Scheduled all-club delivery was not retested; other members’ missing email addresses were not changed.

- [x] Renewal posting at generation (0796) live independently of emailing; existing unissued generated invoices posted with audit. Renewal/payment-date, duplicate-send and spending regressions: 29 checks pass. Email status unchanged by posting.
- [x] Cayden’s existing R1,045 renewal invoice sent on owner approval: HTTP 200, sent 1 / failed 0; live sent timestamp, one debit dated 1 January and due 31 January verified. Inbox receipt unverified.
- [x] Louis’s early R2,580 fee allocation restored on explicit owner approval: existing fee unpaid, dated 1 January / due 31 January; original R2,800 EFT preserved, R2,500 spendable before due date. No second fee or email.

- [x] Tian Louw (Nelspruit) duplicate first recurring payment removed on owner approval; owes R2,006, one R210 payment, audited. Migration 0797 records a first recurring payment once in either arrival order and under simultaneous activation reports; 6 isolated tests pass. No real activation exercised.
- [ ] Same duplicate still on William Mollentze (Uitsig, R470, 16 Dec) and Maahir Johaar (Gordons Bay, R145, 6 Oct): awaiting Willem's answer before correcting.
- [ ] Nelspruit 1 Dec monthly collections for Arno van Zyl (R285) and Kayla Nel (R287.50): 16 payment confirmations held unverified (signing secret), neither payment recorded on the member account. Not changed; needs Willem's go-ahead and proof the money arrived (Stitch report/bank) before recording.

- [x] Member Home At the club event rows show total invited and confirmed members for the current event day; existing replies, permissions and destinations unchanged. 13 focused checks and signed-in CSIR desktop/phone checks pass; live deployment not confirmed.
- [x] PR #26 (Ryno, 27 Dec 2026): reviewed destinations and booking/payment/permission/device logic; full suite 5,690 passed, build passed, normally merged into `main` as `5e750fd05`. The old league-message wording remains Ryno’s existing text; `riverside-ui` refreshed with the annual integration as `d509718bf`. Vercel confirmed deployment of `e1a7c453f`.
- [x] Annual league-interest question (Willem, 27 Dec 2026): existing Yes/No joins the shared club-member pop-up from 1 January; saved-answer, season, family/view-as and association rules preserved. Full suite 5,695 passed / 495 skipped, production build passed, phone/desktop simulated answers checked. Main deployed by Vercel; annual integration refreshed into riverside-ui. Real annual saving and physical Android untested; Daniel's follow-up held for the next approved batch.
- [x] Clarified New Year league statuses (Willem, 27 Dec 2026): annual Yes/No records interest only; it does not change association affiliation, league numbers, fees, team placement or the team-derived active mark. The question applies to every eligible active playing member, not only previously interested or affiliated members.
- [x] Default light/dark mode (Willem, 28 Dec 2026): in-app starts light on a computer and follows the phone's own setting on a phone; the person's own switch wins and is kept on that device. Marketing/venue routes stay dark. 16 focused tests plus signed-in computer/phone checks pass; saved to main, not published.
- [x] PR #32 Home Coming up for you: reviewed all 15 files, restored the existing Courts ownership rule and added regression coverage. 44 focused tests and full suite 5,770 passed / 495 skipped; production build and GitHub reviews pass. Merged into riverside-ui only as b14aaca199cc32b458b9d3f2f5c6c04ec9ee4a67; not main or published. No database writes or destination changes. Include in day-end Slack; physical Android untested.
- [x] Day-end Android handover SENT 28 Dec 15:36 UTC (Slack ok=true, 1798472165.972179); all-club check: main = published f749fa423, nothing unpublished; riverside-ui refresh still blocked by GitHub (holds nothing main lacks). Original task: send Daniel one consolidated Slack update for the day's merged PRs, including PR #32, with branch/release status and untested paths.
- [x] PR #33 booking days ahead (28 Dec 2026): merged into `riverside-ui` only; days-ahead limit now also enforced where bookings are saved (migration 0804, live). Include the Player app refusal message in the day-end Android handover.

- [x] Verify PR #32 weekly event Home rule (28 Dec 2026): GitHub riverside-ui excludes event court rows and ComingUp includes confirmed occurrence invitations only. Current main still groups one event court per date, matching the screenshot; PR not released. No app changes requested.
- [x] Casey Daniels (CSIR): changed CSI0125 to next available club number 6001 on owner request; verified unique and audited. Pretoria Boys High School number PBHS20011 unchanged.

- [ ] All-club release (Willem, 28 Dec 2026): PRs #31–33 integrated on main, 5,792 tests pass / 495 skipped, build OK, signed-in CSIR phone/desktop Home checked; riverside-ui refreshed preserving history as a9ab9b47. Publication pending.

- [x] CSIR number-series correction: Piet Pompies 6000 → 3560, Casey Daniels 6001 → 3561; audited and verified, no 6000-series left, next number 3562. Members and other clubs unchanged.

- [x] CSIR remaining CSI numbers (28 Dec 2026): 13 members corrected to 3562–3574, audited, no duplicates; next 3575. Member records and league identities unchanged.
- [x] Alouise Campher: on Willem’s approval, CSI0010 replaced with next available 3575; audited and verified unique. No CSIR CSI numbers remain; next allocation 3576.
- [x] CSIR 2027 Club Champs invitation resend (28 Dec 2026): on Willem's approval the campaign went back into the send queue; the club mailbox had already used its hour, so it rescheduled itself to 11:40 UTC and will send only the 16 who did not receive it. Campaign sending now respects the club's hourly mailbox allowance.

- [x] Admin deregistration (Willem, 28 Dec 2026): existing Registrations Pull out control retained; withdrawal helpers preserve played results and close only unplayed games. 22 focused tests pass; no real player withdrawn during checks.

- [x] Auto-enter admin selections (28 Dec 2026): existing choice now below the player board before Save/Next; toggling alone enables Save players. 24 focused tests pass; CSIR desktop/phone checked without saving live entries.

- [x] Club logo PRs #36–#39 (Willem, 28 Dec 2026): reviewed incl. the 16:00 UTC commits; full suite 5,847 passed / 496 skipped, typecheck and build OK, signed-in checks at four clubs. Merged in order into riverside-ui (f6845b38a, 697315012, a866729a9, cb43b850e) and saved to main (f2919af0f); publication requested. CSIR logo too small and Uitsig logo too long for an icon until replaced. Real upload and real-phone install untested. Held for Daniel's next batch (handover section 17).
- [x] Swiss round hints (Willem, 28 Dec 2026): example pairings (up to 4 per round) and divide-into-parts on the progression page; organiser preview + save, all clubs, categories with no games; rounds stay as set.
- [ ] Swiss round hints, next step (waits on Willem): make Generate draw and later rounds follow the saved hints, and show the hinted rounds to members.
- [x] Maandae squash light fees (Willem, 29 Dec 2026): the 28 Dec event's R32.09 moved from the admin who switched the lights on by hand to the event, so Christiaan now gets the "Confirm who played" prompt; his R32.09 charge, its free-lights offset, eight bookkeeping lines and two allowance records reversed on his approval. Attendance not submitted.
- [x] Player app shared light fee implementation/static review: source and staged migration inspected against latest earlier definitions including 0779 ownership patch; only fee-choice handling differs. Owner confirmed no backfill, Android accepts shared, and court-QR split stays 50/50 with an opponent member. Existing tests written but NOT run; no database apply, deploy or publish authorised. Execution/release waits on a separate go-ahead; recheck function drift then. No billing/invoice changes.
- Player app questions/profile bridge: migration 20261229110000 written (not applied, not run). Name/phone/gender save removed (read-only, no competing writer). Waiting on Willem: go-ahead to test and apply.
- Player app Home notices: migration 20261229150000 written (not applied, not run) — additive `homeNotices` on the existing Home payload (club note, visitor pass, profile completion). Waiting on Willem: go-ahead to test and apply; include in the held Daniel handover.
- Player app booking message choices: migration 20261229170000 written (not applied, not run) — `mobile_booking_message_options` and `mobile_booking_create_with_messages`. Waiting on Willem: go-ahead to test and apply; include in the held Daniel handover.
- Player app visitor pass: migration 20261229160000 written (not applied, not run) — pass options on `homeNotices.visitorPass` and `mobile_player_visitor_pass_purchase` calling the existing purchase function. Ownership corrected before Android wiring to member id + club + verified account only, with no member-status gate. Waiting on Willem: go-ahead to test and apply; include in the held Daniel handover.
- [x] CSIR forms email double greeting (Willem, 29 Dec 2026): the invitation body no longer repeats the "Dear <name>," the email layout already adds; migration 0824, grants unchanged, 10 tests pass. The email already sent to the test address still shows it — a corrected copy needs Willem's OK.
- [x] Koos Toets test applicant removed at CSIR (Willem, 29 Dec 2026): member, R350 fee and bookkeeping lines, pending EFT top-up, forms record, email records, committee notices and login deleted; books balanced. Four uploaded files could not be removed from storage.
- [ ] Willem's own date of birth was overwritten by the Koos Toets test (waits on Willem): restore from his saved ID number on his answer; then offer the fix that stops a new applicant overwriting an existing person's birth date.

- [x] Grant Williams CSIR free tournament invitation: reproduced the public-path Chairman guard; migration 0827 (ledger 834) adds the existing private own-entry context only. Isolated security/entry tests and 48 related tests pass; simulated browser acceptance passes. Live definition/hash checked; his registration remains invited and untouched. Grant’s real retry remains untested.
- [x] PRs #77–81 reviewed and applied on main (30 Dec 2026); head-to-head error and accepting a suggested challenge time corrected (migration 0829, ledger 836).
- [x] Challenge court booking (Willem approved 30 Dec 2026): migration 0830 / ledger 837 books only the accepted challenge's saved court/date/time in the challenger's name under his own limits and light fees; acceptance and booking roll back together. Isolated suite and 26 focused tests pass; no real member acceptance exercised, not published.
- [x] Scoring start PAR 15 best of 5 (Willem confirmed 30 Dec 2026): hand-set matches keep PR #79's defaults; league and tournament games keep their own rules.
- [x] Move of a started game (Willem confirmed 30 Dec 2026): keep current behaviour; PR #80's limit stays switched off (`LIMIT_STARTED_MOVES`).
- [x] Repeated Tournament link & QR after Finalise entries (30 Dec 2026): continue directly to Generate draw; keep early QR independent and completed-stage revisits read-only. Nine tests and signed-in preview navigation pass; not published.
- [x] Schedule refresh: CSIR obsolete Men’s A/B blocks removed from both saved copies; six play-by stages and all 68 games retained, no active plan reservations. Builder/save/projection canonicalisation, guarded future empty reservation retirement and stale conflict-read protection added. 34 tests + desktop editor check pass, build OK; real reservation cancellation/phones untested; not published.
- [x] Play-by court blocks: owner confirmed tournament-only; optional Reserve courts for players in play-by stages, shared court union and match-length empty holds without draw allocation. Unused slots preserved via unchanged player writer; guarded retirement on stage/day edits. 62 focused tests, isolated live-function SQL suite and CSIR editor preview pass, build OK. No real reservations created, live member booking/phones untested; not published.
- [x] Courts free tournament blocks: explicit no-light-fee labels, day/court-preserving fixture picker and normal paid times retained. Migration 0831 live with private consumed-block fee evidence; zero real blocks. 86 tests + isolated SQL + synthetic desktop/phone check pass; real lighting/member charge/native untested, web not published.
- [x] Independent player-block interval: normal club slot plus 30/40/etc options; shared blocks deduplicated, grid/picker use encoded interval. Intercepted 40-minute booking and normal-slot editor checked; no real reservations created.

- [x] Per-block Book now and Remove: selected-block booking; grouped removal persists and releases unused holds, protects other blocks/player matches. 24 tests and intercepted desktop/phone removal pass, build OK; real booking/native untested, not published.
- [x] Court blocks: each block shows live Booked / Not booked status; removing a block releases its reservations and leaves no stale data (Willem, 30 Dec)

- [x] Separate category main rounds: choose category when adding, preserve independent equal-number rounds and existing shared blocks.

- [x] CSIR 2027 Club Champs (reported 30 Dec 2026; fixed in code, tournament had 0 saved games at fix time so nothing was cleared): play-by games for Mens A and Mens B were given a date, time and court (Tue 12 Jan 18:00 / 18:30, Courts 2-4) inside the shared court block. Play-by rounds must never be timetabled; players book their own slot. Find which draw/scheduling path placed them, stop it, and clear the times on unplayed, un-booked games only after Willem confirms.
- [x] Same tournament: category still shows the old name "Mens A 2" on Tournament Games. A category rename must update every place the name is shown (games list, round selectors, stages).
- [x] Renamed category on the outside (QR) page and in the help assistant (30 Dec 2026): QR page confirmed on the real link; assistant uses the current name, deployed. Its live answer was not exercised.
- Open: Beginners Run (2027 Club Champs, CSIR) — keep the fixed evenings or play by a date; Willem decides later. Until then its games are placed on those evenings at draw generation.

- [x] Mwansa booked at CSIR while owing R2,650 (30 Dec 2026): he holds the per-member "Free court lights" override, and the booking balance rule lets free-lights members book at zero or negative balances. His unpaid R2,650 is the 2027 renewal invoice, due 31 January 2027.
- [x] Court QR low-credit block (Willem, 30 Dec 2026): Book and free-slot buttons now disable when the shared balance gate refuses; the server writer already enforced it. Free-lights and no-minimum members remain able to book. 47 focused tests and a stubbed browser check pass; no real booking, preview only.

- [x] Finance bulk reconciliation (Willem, 30 Dec 2026): Select all on both Not reconciled and Reconciled now opens a full review and requires confirmation before reconciling or unreconciling the visible batch. Six focused tests, build and signed-in desktop/phone checks with mocked writes pass; live records untouched, preview only.

- [x] Structure Swiss round counts reach Progression & Log on explicit save, including re-saving an already changed count; atomic three-mirror update with stale/permission/game guards. Focused and isolated tests and mocked-write CSIR phone/desktop checks passed; no live records changed, frontend unpublished.

- [x] CSIR trial ends 31 Dec 2026 (Willem, 31 Dec 2026): first subscription invoice now dated 1 January 2027 instead of 1 February. Dry run for 2027-01-01 confirms CSIR combined R616.95, due 7 January. New membership applications stay open through an owner-authorised registration opening.

- [x] Admin annual league-interest visibility: Members cards, Edit member tick with explicit Save league answer, and League players Yes/No/Not answered filter. Club-scoped reader migration 0842 live; 67 related tests plus 5 disposable DB access tests pass; signed-in CSIR desktop/phone filters/search/draft tick verified without saving real answers, build OK. Web preview only; physical devices untested.

- [ ] Gateway payout grouping on bank import (Willem, 1 Jan 2027, plan approved; built for Stitch and checked in preview without saving, a rolled-back live trial of confirm/refuse/reopen passed; still open: Willem confirms the first Nelspruit payouts, then PayFast for Uitsig and the rollout reminder): each gateway deposit becomes one payout listing its recorded payments less the payout fee, with a balance check; folded lines and one REC tick in the bank list; "Still held by the gateway" total; calendar payout-fee estimate stops once a club confirms payouts. Pilot Nelspruit (Stitch), then Uitsig, then remind Willem about the other clubs. Nelspruit payout fee setting renamed PayFast → Stitch with his OK (1 Jan 2027); booked entries unchanged.

- [ ] Stitch's own report (Willem, 2 Jan 2027): built and checked in preview. Fetch (read-only) stores payments, fees and balance; recorded items only matched; Treasurer allocates unrecorded payments, posts real/different fees, removes unbacked estimates; payout-frequency setting and calendar estimate stop per club once fetched. CSIR fetched live: 5 payments + 5 fees matched, 2 wait for the Treasurer (payout fee R2.30 of 30 Dec; pay-by-bank fee R2.19 vs R3.11 booked); rolled-back trial of post/undo/set aside passed; nothing posted or confirmed. Open: Willem checks on the bank statement whether the R2.30 payout fees reduced the deposits; Willem posts/confirms CSIR; first fetch at other clubs is Super Admin only until rollout (remind Willem); daily automatic fetch awaits his answer; monthly collections and bar card sales matching not yet seen with real data; PayFast (Uitsig) not built.
- [x] CSIR first Stitch case (Willem, 2 Jan 2027): fee of 24 Dec corrected by R0.92 and both deposits (29 Dec R388.49, 30 Dec R2,567.72) confirmed as balancing payouts from the real screen; no member account touched.
- [ ] CSIR Stitch open points: second R2.30 payout fee (30 Dec) not posted until the bank statement shows whether Stitch took it; the 1 Jan monthly card payment (R121.46) is in the books but not in the Stitch list or balance the fetch reads, so monthly card payments need their own read from Stitch before "Still held" can agree with Stitch.
- [x] CSIR Stitch completed lists (2 Jan 2027): checked payouts follow Bank's Reconciled/Not reconciled and period filters; separate Stitch matched/posted list keeps attention short. Current accounting retained by Willem's explicit choice. Desktop/phone checks and 22 focused tests passed.
- [x] CSIR payout-fee date check (2 Jan 2027): 30 Dec and 2 Jan actual R2.30 fees already posted; existing 1 Jan estimate matched to 29 Dec corrected in place to Stitch's 29 Dec timestamp on both journal lines, with audit, no additional fee or member-account change. Supersedes the earlier open note about an unposted 30 Dec fee; monthly-collection/report coverage remains open.
- [x] Real year-end Bank/Cash balance (Willem, 2 Jan 2027): prompt, dialog and carried balance built in preview for all clubs; no balance entered for any club yet; not published. Bar cash-up and the ledger reports still use the ledger figure.

- [x] Uitsig January recurring receipts: recovered seven R1,745 receipts and linked two initial charges; nine visible as paid, replay adds none. Original January webhook delivery cause unconfirmed; hourly Uitsig recovery enabled. Historical investigation note: screenshots prove nine paid subscriptions; seven absent from January Bank receipts, two initial charges recorded but none in Recent collections. Current report fetch succeeded (113 payments, 138 fees), but returned none of the nine subscription receipts. No recent callback logs available. Remaining: verify the subscription transaction API/delivery and recover proven missing receipts without charging or duplicating initial charges; no receipts posted this check.

- [x] Stitch receipt capture: unified /payment list and provider-verified atomic callback live; seven R1,745 receipts recovered, two existing initial payments linked; unsigned refused and nine signed replays added nothing. 22 focused tests and real Treasurer display verified. Original Uitsig delivery failure unconfirmed; hourly Uitsig-only GET recovery enabled.

- [x] Paid versus Settled: supplied Stitch docs specify payment.paid at Paid; actual unified response returns all nine Paid subscriptions; fees appear at settlement.

- [x] Full provider receipt audit: Nelspruit 11 / R2,740 matched; Gordons Bay 45 / R2,934.98 audited with split receipts/reversals; three owner-approved corrections posted. No card charges. Provider missed collections/cancellation separate.

- [x] Recurring arrears spending: migration 0848 updates shared gate and outstanding-plan coverage, preserving future-due invoices/approved credit; seven isolated tests plus 13 credit/booking tests pass. Explicit user lights check same booking eligibility; 45 light regressions pass. Events/automatic saved sessions unchanged; physical/native/Bluetooth paths untested; Daniel handover held.

- [x] Three approved Gordons Bay corrections posted with notes: restore Qassiem R20, reverse Willem duplicate R20, Aam R72.50 date 9 July. Readback verified, all 38 Gordons Bay member-day totals now match, and date audit confirmed; no card charges.
