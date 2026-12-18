# Daniel — annual league-interest confirmation

Willem requested 18 December 2026: from 1 January each year, an active playing member must confirm Yes or No when asked whether he would like to play league in that season. This is the existing Profile “I would like to play league” preference, not a new second preference.

## Required Player app changes
- Use the existing authenticated `member_league_status` and `set_league_interest` authority through the approved Player bridge; never direct database access or a separate member/person record.
- Read `interest_season`, `interest_confirmation_due`, `interest_response_season` and `interested` for the selected owned member after login/member switch.
- When `interest_confirmation_due` is true, show “Would you like to play league in {interest_season}?” with “Yes, I would like to play” and “No, not this year”. No Later/dismiss action; permit sign-out and retry after read/save failures.
- Yes calls `_interested=true`; No calls `_interested=false`. Both record an answer. A null response season means unanswered; No is not unanswered.
- Release the gate only after a successful save and refreshed status. Keep the same answer on the Profile toggle and in club team setup. Admin view-as is exempt; visitors/staff/non-playing/pending/resigned members receive `interest_confirmation_due=false` from the server.
- Do not change team placement, active league-player status, league numbers, fees or invoices. The member can change the answer later on Profile.

## Timing and status
The existing target-season rule still lets members answer early during team planning. The mandatory annual question waits until 1 January Johannesburg time for that target season; an early response still counts on 1 January.

Database functions and the response-season field are live (0751 and 0752). Web is preview only and unpublished. Six disposable-PostgreSQL tests and 24 focused web tests passed. Signed-in browser verification used mocked status/save responses only: the 2027 question displayed, one mocked Yes closed it and opened member home; no real member answer was changed.

## Native checks still required
Real Android login and member switching, before/on/after 1 January, early answers, Yes and No, returning years, offline/read/save failure, sign-out, shared-family identities, admin view-as, ineligible member types and Profile-toggle agreement. No physical Android path was tested and no native release has occurred.

Sent to Daniel through Willem’s Slack on 18 December 2026; Slack confirmed delivery. Native implementation, release and device checks remain pending.
