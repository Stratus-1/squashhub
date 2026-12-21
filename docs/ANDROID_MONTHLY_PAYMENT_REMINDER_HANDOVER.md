# Monthly-payment setup reminder — Daniel handover

Willem requested a once-only in-app login prompt for members who started monthly payments but did not complete provider authorisation. Choices: **Complete Now**, **Complete Later**, **Cancel**.

- At an owned active club membership, call authenticated `monthly_setup_reminder_sync(p_member_id)` once after login. It returns newly claimed reminders (`id`, `mandate_id`, `member_name`), possibly an empty array. Claims are persistent across devices: do not call it speculatively without being ready to show the returned prompts. It excludes other clubs, other payers and admin inspection.
- Complete Later closes the prompt; leave its notification in the bell. Do not auto-show it again on app resume or after reading the bell. Keep unresolved monthly_setup notifications discoverable among newer messages; their app route opens notification details, not a new payment setup.
- Complete Now rechecks the caller-owned saved mandate is still pending and resumes its existing auth_url using the native browser/payment return flow. Never create a second mandate. If link unavailable, direct to Monthly payments in My Account to cancel/restart explicitly.
- Cancel asks for confirmation and calls existing `stitch-cancel-mandate` / `payfast-cancel-mandate` with `mandate_id`; only close on successful cancellation. Show returned error details on failure. Never cancel membership or change invoices.
- Completion/cancellation status updates silence the monthly_setup notice (`monthly_setup_resolved=true`, `app_silent=true`). Pending reminders are in-app only, with email/push suppressed.

Status: Cloud RPC/state/trigger live; website UI preview only, not published. Fifteen focused tests and simulated desktop/phone-browser prompt/bell checks passed; actual pending-member first-login insertion and real provider completion/cancellation untested. No native source or physical Android/iOS check here.

Sent to Daniel via Willem’s Slack on 21 December 2026 in the consolidated batch Willem authorised; Slack confirmed delivery. Native implementation and device checks remain pending.
