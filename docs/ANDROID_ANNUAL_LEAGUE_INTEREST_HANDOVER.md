# Daniel — annual league-interest confirmation

Willem requested 18 December 2026: from 1 January each year, an active playing member must confirm Yes or No when asked whether he would like to play league in that season. This is the existing Profile “I would like to play league” preference, not a new second preference.

## Required Player app changes
- Use the existing authenticated `member_league_status` and `set_league_interest` authority through the approved Player bridge; never direct database access or a separate member/person record.
- Read `interest_season`, `interest_confirmation_due`, `interest_response_season` and `interested` for the selected owned member after login/member switch.
- Updated 27 December: for club members, include “Would you like to play league in {interest_season}?” with Yes/No in the same question pop-up as events, tournaments and weekly league availability. Answer later postpones it for this app opening only; it does not save an answer. Avoid a second annual full-page gate. Association behaviour is unchanged.
- Yes calls `_interested=true`; No calls `_interested=false`. Both record an answer. A null response season means unanswered; No is not unanswered.
- End the annual question only after a successful save and refreshed status; failed saves keep it unanswered. Keep the same answer on the Profile toggle and in club team setup. Admin view-as is exempt; visitors/staff/non-playing/pending/resigned members receive `interest_confirmation_due=false` from the server.
- Do not change team placement, active league-player status, league numbers, fees or invoices. The member can change the answer later on Profile.

## Timing and status
The existing target-season rule still lets members answer early during team planning. The mandatory annual question waits until 1 January Johannesburg time for that target season; an early response still counts on 1 January.

Database functions and the response-season field are live (0751 and 0752). Web is preview only and unpublished. Six disposable-PostgreSQL tests and 24 focused web tests passed. Signed-in browser verification used mocked status/save responses only: the 2027 question displayed, one mocked Yes closed it and opened member home; no real member answer was changed.

## Native checks still required
Real Android login and member switching, before/on/after 1 January, early answers, Yes and No, returning years, offline/read/save failure, sign-out, shared-family identities, admin view-as, ineligible member types and Profile-toggle agreement. No physical Android path was tested and no native release has occurred.

Sent to Daniel through Willem’s Slack on 18 December 2026; Slack confirmed delivery. Native implementation, release and device checks remain pending.

## Collected follow-up — 27 December 2026 (not sent)
PR #26 is merged normally into main, and the web annual question now joins the shared question pop-up. Phone and desktop were checked with simulated answers; 40 focused annual/weekly/invitation checks pass. Vercel confirmed deployment of the annual change in `e1a7c453f`; Lovable publication is separate. No database, Player bridge or native code changed. Daniel should preserve the existing server answer rules and avoid duplicate annual/weekly questions if implementing the same presentation natively. Physical Android and real annual-answer saving remain untested. Hold this follow-up for Willem's next authorised consolidated batch.

## Collected Home/notification batch — PRs #27–#29 (held, not sent)
- Match the shared bell: unanswered and postponed questions above messages; avoid duplicate questions in Home lists. Family-shared logins receive one combined pop-up and bell list, each question named and saved for that member using the existing authority. Associations retain their existing question/message flow.
- PR #29 profile completion: ask only name, mobile number and gender group from the member record the form saves, then face enrolment only where the club requires it. Show missing details; do not demand optional address/ID or club-managed number/category. Birth-date completion remains separate. Remove the reminder after successful save/refreshed data; failed saves must not complete it. Reminder editing returns to its opening page; profile-menu editing returns to details.
- Web checks use fictional phone/desktop member data and focused tests; real-account saving and physical Android untested. PR #29 merged normally into main as 616211c43 after 5,729 tests passed (495 skipped); riverside-ui refreshed. Web deployment is pending; confirm final web release status before sending. No new database or native changes made.
- Willem says Courts presentation is next and still under testing: leave Bookings.tsx untouched. This collected handover remains unsent until Willem explicitly authorises the consolidated Android batch.

## Collected Courts batch — PR #30 (held, not sent)
- Match club Courts day overview, all court columns on phones, new booking/details windows, in-window action results and Home court/time links. Associations retain the original Courts screen. Preserve all existing booking rules, limits, fees, lights, GoBook checks and cancellation authority; do not implement independent native rules.
- Web checks: 5,760 tests pass (495 skipped), fictional phone/desktop form and six-court layouts pass. Owner-approved real member test at Durbanville made one Court 1 GoBook booking for 28 December 11:00–11:45 and immediately cancelled it through the reviewed screen; GoBook and local mirror confirm no active test booking remains. No legacy GoBook, physical Android or real hardware/fee path was exercised.
- Normal main merge 23c367be6 completed; riverside-ui refreshed as f0317019e. Production build passes and Vercel confirms successful main deployment; Lovable publication requested, completion unconfirmed. Hold this batch with Home/notification changes until Willem says the consolidated list is complete.

## Collected follow-up — 1 January 2027 (held, not sent)
The web Club Admin Members page now lists annual league-interest answers separately from team-derived active status, with Yes/No/Not answered filtering and an explicit Save league answer tick in Edit member. The read-only club-scoped `club_member_league_interest(_club_id uuid)` reader is live (0842), returning member ID, target season and answer only to authorized club administration. The existing member/Player answer contract and `set_league_interest` rules are unchanged; no native implementation change is required for this admin-only view. If native screens cache the same answer, refresh after an admin edit rather than deriving interest from team status. Web is preview-only at this check; signed-in CSIR phone/desktop view and draft controls checked without real saves; physical Player app and cross-device refresh untested. Hold for the next consolidated batch authorized by Willem.
