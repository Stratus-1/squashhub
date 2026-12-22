> SUPERSEDED 22 Dec 2026: the court-hours fix that went live is GitHub PR #11 (`0773_mobile_booking_hours_minute_math`, run on the live database by `0777_mobile_booking_hours_minute_math_run`). `docs/sql/booking_hours_no_midnight_wrap.sql` below was never applied and must not be applied on top of it.

# Booking-hours correction — prepared, not deployed

## Exact proposed migration

`docs/sql/booking_hours_no_midnight_wrap.sql`

This is intentionally outside `drizzle/migrations` and its journal. No migration number has been allocated and no Cloud migration tool has been called. The tool applies immediately to the shared preview/production database, which the owner expressly prohibited for this request. After explicit deployment approval, submit this exact file through the migration tool's `source_path` with name `booking_hours_no_midnight_wrap`; do not hand-edit the Drizzle journal.

The proposed SQL updates only the existing bodies of:
- `public.mobile_booking_availability(text,uuid,uuid,date)`
- `public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text)`

A single DO statement resolves the exact signatures and requires each of three source anchors exactly once before replacing either body. Missing functions, changed anchors and repeat application fail closed. Existing owners, grants, security-definer configuration, function identities and returned fields remain unchanged. No tables, API, settings, bookings, fees or UI are added or changed.

## Confirmed cause and correction

Read-only live inspection on 21 December 2026 confirmed Gordons Bay's saved opening time 05:00, last slot start 23:00 and slot duration 60 minutes. Availability compares `time + interval` on both ends: adding one hour to 23:00 wraps to 00:00, so the earlier slots become Outside booking hours. Validation uses the same wrapped closing threshold.

The availability comparison now casts both time values to intervals before addition. Validation compares date-plus-time timestamps, with configured slot duration added without wrapping. Its same-day past-time comparison also uses the absolute slot-end timestamp; started but unfinished slots remain bookable, including a 23:00–00:00 slot. The last setting remains the last **start**, not closing time. The existing endTime wire value (including 00:00:00) is deliberately unchanged.

## Main/source audit and other paths

The installed two bodies are reconstructed from 0702, the two applicable 0715 patches, 0718, 0738 and 0739. Tests verify they exactly match the live definition hashes captured during this investigation:
- assert-ready: `09e2670c49e8e09047c7bbfd8beb1410`
- availability: `df8ea66da04361d23b5386599ef6312b`

Existing `mobile_booking_create` and `mobile_booking_update` delegate validation to assert-ready; no separate hour correction is required there. Counter booking/day (0693), court QR booking/day (0733), and the QR court-change check (0753/0754) use these existing shared functions and inherit the correction. Their separate identity, timing, days-ahead and payment rules are not changed.

The four other live functions referencing first/last hours — `court_display_board`, `mobile_player_club_context`, `mobile_player_home_payload_base`, `mobile_platform_admin_club_overview` — return settings; none performs the wrapped closing comparison. Web `buildTimeSlots`/`courtSlots` uses absolute integer minutes and Bookings uses that shared start list; no web change needed for this defect. Normal web saves use the existing booking writer and triggers, not mobile assert-ready. Live `enforce_peak_booking_cap` and `enforce_no_back_to_back_booking` enforce peak/category/cap/adjacency rules, not the club's closing threshold; neither requires this closing-hours patch.

Scope limitation: other uses of clock-only stored end times (midnight collision detection, cancellation, duration reporting and light-session processing) are not redesigned here. This patch preserves those existing semantics and does not claim end-to-end midnight booking/physical lighting correctness. Only the reported hours rejection is corrected. No live availability call with private service credentials or physical Android booking was made.

## Regression tests

`src/test/booking-hours-db.test.ts` — 16 executable PostgreSQL tests.

Run:
```sh
nix shell nixpkgs#postgresql -c bash supabase/tests/booking-hours/run.sh
```

The runner creates and destroys an isolated Unix-socket cluster under `/tmp/booking-hours.*`, with TCP listening disabled. It never inherits the Cloud host or password. Test records, stub dependencies and a test-only frozen clock exist only inside rolled-back local transactions. Historical SQL and the proposed migration are exercised as SQL, not reimplemented arithmetic assertions.

Coverage:
- exact current-source reconstruction and reproduction of 05:00–22:00 rejected / 23:00 open before the correction;
- returned availability and validation for every 60-minute slot 05:00–23:00 on both 22 and 23 December;
- 30, 40, 45 and 60-minute ordinary boundaries, 30-minute midnight close and 40-minute late close;
- configured grid/duration enforcement, opening boundary and refusal after the last allowed start;
- ended, started-but-unfinished, past-date and midnight-ending same-day slots;
- unchanged secret, club membership, suspension, maintenance, balance, collision and effective member-category daily/same-day rules;
- existing creation RPC accepts a previously refused 05:00 booking;
- exact three-expression-only replacement, unchanged grants/owner/configuration/fields;
- repeat application and drift in the second body refuse before changing the first.

Result: all 16 passed. Latest platform build check: build OK. No production functions/data changed; no web UI file changed. Real Android, live booking-trigger integration and physical lights remain untested pending authorised deployment.
