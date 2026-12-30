# Collected Android handover — club colours, PR #68

Held for the consolidated end-of-day message; not sent separately.

- Backend live: optional nullable text `clubs.theme`, exposed by `get_public_club_by_subdomain(text)`, migration 0828 / ledger 835. No club values changed. Only existing club-admin authority can change this field; other club settings policies stay unchanged.
- Web source reviewed and merged into riverside-ui (`b62cb134e356`), same source on main; web publication not performed in this turn.
- Web theme names: squashhub, blue, uitsig, wine, purple, charcoal. Null/empty/unknown retain the existing club fallback. Android must not introduce a separately saved colour or override the PWA’s saved club choice.
- Daniel: assess passing theme through the existing club context if Android uses native branding; preserve current fallback until implemented. No Player endpoint or native source changed by this PR. Existing web pages opened from Android use the web choice.
- Checks: 71 focused web tests; isolated admin/member/cross-club/public-lookup tests; live anonymous public lookup; signed-in desktop/phone preview chooser, simulated Save and Cancel. Real club save, installed PWA icon refresh and physical/native Android remain untested.
