# SquashHub Architecture

Last verified against the repository on 2026-08-25.

## System purpose

Booking message choices are stored atomically on ordinary web/QR bookings. The server validates selected channels against club switches and resolves payer/rates; immutable per-booking choices keep later sends attributable to the original consent. Existing no-choice bookings retain club defaults. Trusted confirmation/reminder workers attach validated booking references to provider send logs; a service-only unique booking/recipient/channel/kind charge posts a balanced audited debtor/cost-recovery journal only after a successful send record, without a credit gate. Email-only notices use the existing app-silent/email bridge. Native clients need an additive authenticated choice contract before they opt into member billing; their existing writer/defaults are unchanged.

International self-service registration uses the existing email-confirmation callback and `create-club` service. The service validates confirmed identity and shared registration input, then calls service-only `provision_international_club` to atomically create a new club, its own admin and the default-plan free trial. Retries preserve the original trial and existing clubs cannot be claimed. Country is saved on the club; new international clubs have the automatically seeded SSA fee disabled. No platform admin role is granted.

Attendance-only observation uses dated club windows and separate participant-only `my_observation_bookings` / `record_booking_observation` RPCs. They store positive arrival evidence in `booking_arrivals` after server-side ownership/time/distance checks. They never broaden `_booking_arrival_checked`, call the no-show sweep, or control lights/booking release/charges. The web/PWA phone hook observes permitted GPS with the app open; the independent native Player client is unchanged.

Free-light member allowances use existing sponsorship accounting: a nullable yearly limit on the member preserves unlimited entitlements; sponsorships record the allowance holder for shared-game charges. Server-side Johannesburg calendar-year totals drive member status, My Account, usage reports and web/mobile booking balance gates. Settlement locks holders and caps offsets; authorisation and other booking constraints remain unchanged.

Closed terminal bar tabs can be corrected to their existing linked member through permission-checked preview/confirm RPCs. The writer locks the club cash-up, tab and member, compares the preview fingerprint, appends balanced debtor/bank and fee-reversal journals, updates saved cash-up method totals with the existing reconciliation helper and audits the action. It never rewrites stock, sale amounts, dates or staff; online, tipped and ambiguous/shared-reference payments fail closed.

The reviewed score-based rating formula (`score-based-1.0`) uses games won and pre-match ratings, with independent ±10 caps and winner protection. The existing private club rating writer remains authoritative; saved result scores are resolved server-side and unsupported scores/forfeits do not fall back to win/loss Elo. Formula approval does not activate shared-person migration, reseeding, or historical proposals. Additive `rating_exact` and history exact-value columns retain two decimals; legacy columns remain readable and existing historical values stay unchanged. Current club displays and seeding prefer exact values with a legacy fallback.

External-player invitation contact completion uses token-bound `champ_actor_member` verification and audited, missing-only updates to the player's own `club_members` row. Public contact context exposes only missing-field booleans; existing contacts/account links, membership status and fees remain unchanged. No account or activation email is created by contact saving.

Registration-only opening is an explicit public action recorded privately in `club_registration_openings`. The availability RPC reads its existence alongside existing SLA/trial gates; it does not create memberships, assign roles, sign agreements or change subscriptions. First-person registration then follows normal email verification and club approval.

Vice Chairman and Club Manager are club-owned office assignments, mapped through the existing role writer to Chairman and Club Captain respectively. Vice Chairman detection includes the office field, active office and role assignments so existing financial write restrictions remain shared. Team/league captain roles remain independent.

Chairman member creation/approval raises configured unpaid joining fees through club-authorized server actions. Owned tournament acceptance/account charging and approved family activation wrap the existing canonical writers with private backend/transaction/target-bound contexts; clients cannot create contexts or call the copied private writers. Manual financial writes remain denied. No existing member balances or competition records are backfilled.

Chairman retains non-financial administration while financial transaction writes are blocked by `is_club_chairman`, canonical-table validation triggers and financial action guards. Banking & Payments setup has separate server-calculated `banking` authority and a narrow allowlist for bank/gateway/recurring configuration; payment-test checkout initiation, journals, payments, billing, payroll and collections retain transaction denial. Both legacy roles and active offices/role assignments are recognised. Personal bar account settlement uses a transaction-local exception inside existing ownership-validated session actions. Platform administrator authority and service callbacks remain separate.

Final tournament ladder adjustment is an explicit organiser action via `champ_final_ladder`: club/ladder permission, completion and stale-preview validation precede an atomic refill of participants' existing slots, independently for split ladders. `ladder_update_mode=final_standings` suppresses per-match ladder movement but retains ranking-point awards; existing tournaments remain in legacy match mode until explicitly changed. No view-time or deployment-time ladder backfill occurs.

GoBook balance display shares `GoBookBalance` across My account and Court bookings. API-enabled GoBook clubs call authenticated `gobook-api` action `my_balance`, using the active club member's saved GoBook client ID after owner/existing admin checks. Only that client's balance and provider `asAt` return; no bulk balances, auto-linking, local accounting changes or credit transfers occur.

Prospective Swiss sequencing is stored on `TournamentSpec.swissSequencing` with the actual tournament ID and creation timestamp, minted only by fresh first-stage generation for tournaments created after the safety cutoff. Missing/mismatched/old policies retain legacy behavior. The shared Blossom maximum-weight matcher targets adjacent current ranks in the final configured round, prohibits all previous opponents, gives fair byes, and prioritizes score fairness before preserving adjacency opportunities in earlier rounds. Small even cohorts (up to eight, at most two rounds ahead) use exact bounded edge-disjoint lookahead; larger/odd fields use a soft preservation objective, never speculative future participant identities. Locked RR groups use their unchanged R2 snapshot. Existing Uitsig tournament IDs are frozen across structured commits/generation, setup lifecycle saves, fixture insertion, automatic progression and decided-Swiss writers; display computations remain legacy and read-only. No migration/backfill or hosted rollout accompanies this source change.

Swiss positional pairing uses the shared history-aware `swiss-no-repeat` resolver from round 3 in generation and projections for every club. Saved games remain fixed; rounds 1 and 2 retain their original pairing rules. Unsatisfiable draws stop instead of silently repeating opponents.
For fields with even upper and lower halves, the shared preferred-template adapter pairs opposite quarters within each half in rounds 3–4; repairs respect those boundaries. Uneven halves retain existing rules pending review. Original schedule-slot keys remain independent of revised opponent positions.
Riverside's optional five-round Swiss RR finish is category-configured in Structure, mirrored into the draw spec and stage guards. Both nextSwissRound and decided-fixture projection use the Round-2 snapshot for four-player RR groups in R3–R5; the remainder uses no-repeat Swiss. RR-only live standings and cumulative standings are separate. Scheduling remains manual and category-count validation never creates/deletes rounds.

Booking-grid presentation uses `src/lib/booking-grid.ts` to retain every court-row overlap, ordered by start time. Separate selectable entries show names on their starting row and continuation markers on later rows; booking times, ownership, billing and availability enforcement are unchanged.

Stock product current cost and weighted average are distinct: purchase receipts maintain the latest per-container cost, while the existing opt-in stock engine calculates the average per smallest stock unit. Item editing displays that saved average read-only after container conversion; historical sale snapshots remain immutable.

Stock purchase invoices attach photo/PDF files through `bar-invoice-files` and private `bar-purchase-invoices` storage, with a club-first object path and identical `invoice_files` metadata on each invoice line. The existing single purchase insert remains the stock/accounting authority; upload failures prevent that insert and purchase failures remove unlinked uploads. Storage reads permit club bar/finance administrators and Chairman viewing; uploads require bar authority and the existing Chairman write guard. Linked invoices cannot be deleted through the cleanup policy. Camera capture uses the native file picker; saved invoices open via short-lived signed links.

SquashHub is a multi-tenant platform for squash clubs and the wider squash ecosystem. It combines club SaaS, member self-service, bookings, competitions, league/federation operations, payments, communications, access automation, live scoring, PWA delivery, and native mobile capabilities in one codebase.

## Runtime context

One-occurrence event court release uses organiser/club-admin/platform-admin scoped `event_court_release_options` and `event_release_courts`. The writer locks the occurrence, event and chosen bookings, checks the full court window before its start and rejects running lights, then cancels only the event-linked bookings through existing booking/lighting triggers. `released_court_ids` on the occurrence prevents series edits or booking revival from reclaiming released courts; audit records retain the action. Attendance, future weeks and financial settlement are unchanged. Explicit `event_restore_court` resolves the latest release audit and revives only its original court bookings after locked ownership, before-start, overlap and running-light checks; clearing the occurrence exception and booking revival are atomic. The independent Android Player needs a separate UI/service adapter.

Signed-in away-club event invitations use `my_event_invitations` as a minimal invitation-only projection. It validates the selected member’s login (or platform read-only inspection), matches only the same `person_id` across club memberships, and returns saved member/guest invitations plus the addressed upcoming occurrence. `my_event_invitation_reply` checks actual member ownership, locks the event/day, re-resolves the invitation, and creates or updates only its canonical occurrence RSVP; viewing performs no writes. Ordinary member invitations and guest invitations remain separate, host event/member RLS is unchanged, and no financial access is granted. Guest invitation sending emits one user-addressed in-app notice per occurrence with email suppressed to avoid duplicating the existing email sender; notification lists/counts include user-addressed host-member rows without double-counting linked profiles. Web home, event detail and notification actions share the projection/reply UI; native Player adapters require separate work.

Social-event invitation emails resolve a service-issued opaque link on the invited club's origin. Only its SHA-256 hash is stored in `event_invitation_links`, bound to the existing invited member and occurrence (or an uninstanced once-off event). Public `event_invitation_reply` returns minimal event details and updates only that RSVP after explicit Accept/Decline; event start, cancellation, removed invitation and tenant mismatch close or reject the capability. Reads never record attendance, and no general event/member data access is opened.

Firebase Player Bar calls remain routed through `player-admin-inspection` after internal-secret, active club/member and exact linked-email checks. Menu and order writes remain in existing web RPCs; availability reads `bar_order_process_status`. Online eligibility mirrors `bar-card-pay` primary selection, its PayFast fallback and credential checks. `accountChargePreview` contains only `bar_gated`, `shop_gated`, `current_owing`, and `allowance` for the verified member. The service-role-only two-argument preview validates the internal secret; the authenticated one-argument web wrapper retains own-member/bar-admin/staff authorization. Existing triggers remain the debit authority.

The GCP/Firebase Player API reuses `player-admin-inspection` for one-time authenticated checkout links. After the existing internal-secret, active club membership and linked-login email checks, `payment-checkout` accepts only the configured full-string `/mobile-checkout` fee path and generates a magic link to that club origin. Other destinations retain `/mobile-billing?mobile_token=session`; the root origin is `https://squashhub.co.za`. Existing web checkout owns provider execution; no new payment API, RPC or data authority is introduced.

```mermaid
flowchart LR
  Web[Browser or installed PWA] --> Vercel[Vercel React SPA]
  Mobile[Capacitor Android and iOS] --> WebApp[Shared React application]
  WebApp --> Auth[Supabase Auth]
  WebApp --> Data[Supabase Postgres, RLS, RPCs, Realtime, Storage]
  WebApp --> Edge[Supabase Edge Functions]
  Edge --> Data
  Edge --> Payments[Stitch and Yoco]
  Edge --> Sport[NSA, SportyHQ, GoBook, Strava]
  Edge --> Messaging[Email, WhatsApp, push]
  Edge --> Devices[Shelly, access systems, routers, lights]
  Mobile --> FCM[Firebase Cloud Messaging]
  Lovable[Lovable] <--> GitHub[GitHub repository]
  GitHub --> Vercel
  WebOnline[WebOnline DNS] --> Vercel
  Edge -. staged extraction .-> GCP[GCP services and workers]
```

## Application shells and routing

`src/App.tsx` composes providers in this order: React Query, UI providers, router, Auth, Club, and Member. The order matters because club and member state depend on authentication.

The application serves multiple shells:

- Public/root product experience and club directory.
- Club landing pages resolved from host subdomains or `/c/:subdomain` paths.
- Authenticated member shell with bookings, ladder, matches, profile, feed, achievements, availability, notifications, support, and help.
- Club administration for courts, members, events, competitions, finance, communications, and settings.
- Platform administration under `/admin` for clubs, federation, tournaments, users, affiliations, NSA imports, outreach, subscriptions, support, and platform configuration.
- Public or tokenized payment, invitation, unsubscribe, booking response, TV, and live marker routes.

`src/lib/subdomain.ts` resolves the active club from preview state, path routing, hostname, and custom-domain behavior. Platform admin must remain on the root host.

## Identity and authorization

AGM run-offs use `agm_ballots.runoff_parent_id` with a unique direct-child index and an admin-only creation RPC. The server computes candidates tied at the remaining-seat cut-off after the parent deadline; separate child voter/receipt rows preserve all parent records. Public links resolve through the child chain, locking the resolved voter on submission and rejecting stale position payloads. Results stay ballot-scoped and post-deadline; run-off messages use the Communications engine only on an explicit send action.

Club-sponsored stock uses a private shared posting helper for authenticated bar-permission entries and a separate personal-PIN basket RPC. Counter sessions authoritatively determine club/device/name and are locked against revocation during posting. The whole basket is atomic and request-stamped in an RLS-locked service-only audit table; retries return the same result. Stock uses `bar_stock_apply`; cost moves from the item's trading expense to `club_stock_expense`, never through customer tabs, cash, sales or tips.

`AuthContext` owns the Supabase user and session. `ClubContext` resolves the active public and restricted club context. `MemberContext` resolves member records and the user's relationship to the club.

The Player API's `mobile_player_club_context(text,uuid,uuid)` returns the selected club's saved `door_geofence_enabled`, `door_latitude`, `door_longitude`, `door_geofence_radius_m` and `door_button_near_only` inside `club`. Its internal-secret and club-membership guards remain authoritative; this read-only handoff neither changes settings nor replaces door-command authorization.

Authorization spans:

- platform super-admin roles;
- organization and association administrators;
- club roles and custom permissions;
- member access and status gates;
- club capabilities and subscription packaging;
- public/tokenized workflows;
- RLS and privileged Edge Functions.

UI gates improve navigation but do not replace RLS or server-side authorization.

## Core domain model

### Organizations and people

`organisations`, `clubs`, `people`, private people data, affiliations, profiles, club members, association memberships, organization relationships, roles, permissions, and audit events establish identity and organizational structure. A separate grouping layer (`org_groupings`: zone → provincial association → whole associations or single clubs, with per-club exclusions) builds the junior structure (e.g. Northerns Junior Squash) without touching senior affiliation; zone/provincial admins see clubs inside their grouping through `can_view_org`, never club-private data. Every structure move in either layer writes an `audit_events` row. Junior bodies also own a public registration link (`/j/:token`, `junior_reg_*` tables): juniors register at clubs inside that body only, as pending club members reviewed by the body's leaders or the club; leaders are admins of the body's workspace, added only from the same or a higher junior body.

### Bookings and facilities

`courts`, `bookings`, recurring bookings, booking invites, visitors, reflow logs, light sessions, access events, router configurations, and access provisioning logs connect scheduling to physical facilities.

Family booking authority is checked by `can_book_linked_member`: direct ownership or the authenticated actor's verified shared email plus an owned membership in the same club. Eligibility and the booking trigger share this check, independently of fee delegation and family billing groups. The booking records the authenticated actor in `user_id` and the selected playing member in `club_member_id`; approved credit and recurring coverage belong to that selected member. Adjacent booking merges require matching member IDs as well as opponent details. No client profile selection grants authority.

### Matches, ladders, and rankings

Matches, challenges, ladder history, ranking ledgers, pending ranking points, streaks, badges, and correction/dispute records form the player competition history.

### Tournaments and club championships

Tournaments, venues, rules, governance, draw versions, rounds, entries, doubles pairs, marker locks, schedules, and invite delivery support multiple formats. Pure domain behavior is concentrated in `src/lib/tournaments/` and `src/lib/tournament-formats/` and is heavily tested.

Entry safeguard validation is prospective: `tournament_entry_safeguards`, the Riverside club and the shared creation-time boundary must all match. Existing entry writers retain their authority; a database trigger checks tournament-linked membership candidates and the existing service-only `champ_registration_payable` checks all required doubles pairs. Client checks fail closed for pairing errors in pilot events and provide retry. No pilot flags or historical entries are seeded. Receipt, account-allocation and waiver counts remain distinct display facts; full fee aggregation and session-settlement recovery require their separate tested rollout.

Confirmed next-round Swiss candidates share the progress-log projection. Applied self/play-by rounds create saved fixtures without a court booking and use their own round row's deadline; scheduled rounds retain planned-slot creation and booking. Saved participants are excluded from generation. Court-grid projections remain scheduled-only. Server release and existing-game repair remain separate explicit actions.

### Leagues and federation

League associations, seasons, rules, teams/pairs, rounds, fixtures, lineups, availability, results, penalties, national bodies, affiliations, licenses, and NSA history support club-to-federation workflows.

### Billing, payments, and bar

The shared member spending gate subtracts accumulated calendar-day recurring instalments not covered by actual member-account receipts/top-ups; future-due invoices and approved credit remain excluded. Explicit user light switch-on reuses booking eligibility, without altering event or existing automatic-session behavior.

Recurring Stitch receipts use the unified `/payment` API, not the `/payments` payment-link alias. Signature-verified callbacks independently fetch `/payment/{id}` before calling service-only `capture_stitch_receipt`; arrangement and collection locks plus unique club/payment identity make posting and initial-charge linking atomic. A Uitsig-only hourly GET-based recovery overlaps recent receipts, with a January 2027 floor and no charge initiation; historical unmatched/conflicting receipts require review.

Stitch bar checkouts live in `bar_visitor_sales`, separately from member payment sessions. The Stitch callback resolves those references and delegates to provider-verified `bar-card-verify`; the pending sweeper includes bar references without the member-session age cutoff. Unknown provider answers retain pending references, and the shared finaliser propagates write failures and repairs partially settled tabs on replay. Recurring payment handlers are unchanged.

Payroll review permits quantity/rate, salary, tips and total edits; confirmation stores original and approved values in `bar_payroll_run_lines.review`, retaining server authority, unpaid-tip caps and EFT accounting. `bar_payroll_runs.earned_period` separately records the reviewed month worked without changing the unique payout-cycle `period`. Salaries debit `salary_wages` and tips debit `bar_cost_of_sales` in the earned month; cross-month payments credit `creditors` at month-end, debit `creditors` on payment, and credit `bank_current` only on the actual payment date through private `_bar_payroll_post`. Same-month payouts retain two-line journals. The club-scoped attendance projection suggests the last unpaid work month, with an explicit month review before confirmation; historical labels remain unchanged unless corrected explicitly. Income statements default to sold-item costs and aggregate wages with per-person drill-down; historical payroll salary journals are projected as wages without modifying saved entries. Read-only month-end preview calculates current accrued pay from the existing overview without preparing or confirming a run; hypothetical edits are local only.

Bar staff supports monthly, per-shift and hourly pay. `bar_work_shifts` groups concurrent attendance until cash-up; `bar_staff_attendance` records PIN-derived individuals, actual entry, paid start and exit, with append-only correction snapshots for unpaid/unallocated records. Special shifts explicitly choose own tips, hours-weighted sharing or equal sharing among distinct staff with paid hours. Nullable `tip_sharing_mode` preserves legacy `split_tips` behavior; the new PIN-authorised start RPC locks and retains the existing shift's policy. Shared tips retain original sale attribution and append deterministic cent allocation records plus balanced income reclassification; `bar_staff_tip_earnings` is the consistent balance/payout source. Unallocated tips are withheld and zero-hour shifts require explicit management review. Payroll snapshots its attendance cutoff so hours after preparation remain eligible next period, retains manual overrides, and records only approved salary/tips against bank_current and Bar cost of sales. No historical attendance is invented or historical tips reallocated.

Member Billing offers a separate outstanding-balance adjustment. `admin_add_member_outstanding_balance` validates the active club/member and existing billing authority, posts only member-linked debtors and opening balance equity atomically, and audits a stable request ID. It creates neither a fee assessment nor a payment; retries cannot duplicate the debt. Existing fee billing and payment flows remain separate.

Optional tips and cash-up settings default off. Tip records are separate from merchandise; confirmed cash/terminal tips earn named Bar income, and cash payouts post named Bar cost of sales. Member-account tips remain account_due against creditors until the account is covered, then earn income exactly once. Staff payouts serialize by staff identity and use stable request IDs. Counter attribution comes from a validated personal PIN session, not a client-selected staff ID. Paid-tip tabs cannot reopen without an audited correction. Online tips are fail-closed behind online_tips_ready until checkout amount/currency verification and atomic provider settlement are released; no payment functions are deployed in this phase. Cash-up currently exposes only the approved enable switch, not a reconciliation workflow.

Saved cash-up editing uses an authenticated reason-required full correction RPC for cash/card counts, named payouts, reconciliation choice and note. Expected-original snapshots reject stale edits. Corrections retain shift boundaries and append balanced adjustments; changing historical counted cash also recalculates and audits the immediate next shift's opening/reconciliation without changing its counted cash. Historical payout additions are bounded by both shift-earned and current unpaid tips. No cash-up is deleted or reopened.

Counter sale attribution resolves the allocated named PIN credential from its valid server-side session; visitor entries keep that credential ID and a name snapshot, copied unchanged into member-account entries. Handovers affect new lines only, not earlier customer or staff sales; client-provided operator names are not authority.
Shared-device counters retain separate venue-scoped verified PIN sessions and select one active serving token, re-fetching its authorized board and attendance before serving. Adding/selecting a barman does not end another person's attendance; shared End shift asks for explicit person/all selection, while confirmed device exit closes the locally retained participants. Existing cash-up still closes the whole work shift across devices. Session selection is blocked during an unposted basket or payment action.

Shop trading uses distinct standard income/expense GL accounts. Sale routing preserves existing receivable/payment timing and grouped receipt idempotency; purchase journals remain keyed by their source reference alongside unchanged inventory movements. Purchases-basis reporting includes invoice-linked stock debits and explicit expense-to-stock reclassifications, without including stocktake movements or duplicating legacy purchase expenses. Cost-of-sales basis substitutes historical inventory sale snapshots for these purchase rows without writing journals. Named custom accounts select Bar/Shop cost-of-sales reporting categories while retaining Expense ledger semantics. Statements resolve custom IDs into the selected division, exclude those lines from general expenses, and preserve legacy direct-cost roll-ups without duplicating costs. Finance-authorized, club-scoped cost reads use Johannesburg sale-date boundaries and flag missing snapshots; item division currently comes from the club-owned item. Historical transactions are not reclassified or reposted automatically because manual/bank entries may already account for them.

Member fees, fee categories, club subscriptions, platform invoices, mandates, payment sessions, collections, payable batches, ledger entries, bar items, stock, tabs, and visitor sales connect club operations to finance.

Tournament fee adjustments compare targets to net fee-linked tournament-income assessments rather than mutable remaining debt, retaining applied partial payments. Paid/invoiced guards and top-up/provider/recurring handlers are unchanged.

Member self-opened tabs are shared `bar_guest_tabs` records opened by `open_my_bar_tab` (authenticated, active own membership, club-scoped, serialized and reused while open/closing). `opened_source` marks in-app origin independently of serving identity. HonestyBar hands off to the existing ScanPay tab/order/receipt flow; selected items remain drafts until submitted. Counter polling discovers the shared tab without reload; existing PIN and settlement checks remain authoritative.

HonestyBar now sends orders before settlement: `placeMemberCounterOrder` opens/reuses an own-member shared tab via `open_my_bar_tab`, submits collect-at-bar items through `bar_submit_guest_order` with a stable retry key, and navigates to ScanPay only after success. The order creates unpaid tab sales and counter order lines, not a member account debit; ScanPay retains existing separate account-charge/payment authority. Existing club order-process settings remain required; rejected ordering preserves the basket. The earlier `submit_my_bar_account_order` remains backward-compatible but is no longer used by HonestyBar. No historical sales are converted.

### Communications and engagement

Campaigns, recipients, templates, email outbox/state, suppression, notifications, push subscriptions, WhatsApp interactions, feed posts, comments, reactions, outreach prospects, links, and event tracking support engagement and growth.

## Backend architecture

### Supabase data plane

The browser and native app use Supabase clients for authenticated data access. RLS is therefore a primary security control. The migration history is large and encodes schema, security policies, RPCs, cron jobs, triggers, and operational fixes. Always add migrations; never rewrite applied history.

Realtime is important for bookings, live markers, notifications, and operational dashboards. New subscriptions must be narrowly filtered and cleaned up on navigation or context changes.

Shelly devices share `club_secrets.shelly_auth_key` and `shelly_server_url`. Any device editor can explicitly save the club connection; court URL compatibility mirrors are synchronized by database triggers, including new courts, without copying the auth key or changing device identities. Legacy court URLs remain until a shared URL is saved.

### Edge Functions

Edge Functions implement privileged and integration-heavy workflows, including:

- payments, mandates, collections, callbacks, and reconciliation;
- NSA/federation sync, fixture and result exchange, and member provisioning;
- email, WhatsApp, push, campaigns, outreach, and queue processing;
- access provisioning, court lights, Shelly devices, router polling, and diagnostics;
- GoBook, SportyHQ, Strava, and other external integrations;
- subscriptions, invoicing, billing, and trial notifications;
- public booking, invite, visitor, and token workflows.

Functions must validate callers, tenant/club scope, provider signatures, and idempotency before privileged writes.

## Web, PWA, and native architecture

The React app is shared across web and Capacitor. Platform-specific helpers encapsulate deep links, native browser behavior, BLE, push, orientation, geolocation, and local notifications.

- Web/PWA push uses service workers and VAPID.
- Native push uses Firebase Cloud Messaging through Capacitor plugins.
- Mobile OAuth and payment flows may open external browser surfaces and return through deep links.
- Android and iOS projects are synchronized from the web build with Capacitor.

See `MOBILE.md` and Android docs before editing native configuration.

## Deployment and operations

- The web application deploys from `main` to Vercel where configured.
- WebOnline manages product and wildcard tenant DNS.
- Supabase migrations, functions, secrets, and cron schedules deploy separately.
- Capacitor native builds have separate signing, store, Firebase, and release processes.
- Lovable may generate commits and uses connected cloud APIs in parts of the codebase.
- Remotion is a separate tooling surface and should not be included in the main app bundle accidentally.

## Migration direction: Supabase to GCP

The safest extraction sequence is workload-first:

1. Define typed boundaries around external providers and scheduled jobs.
2. Move polling, queue processing, outreach, notification dispatch, media work, and device orchestration to authenticated Cloud Run services or workers where justified.
3. Use Pub/Sub or Cloud Tasks only where delivery semantics, retries, ordering, and dead-letter behavior are explicitly designed.
4. Publish outbox events from the current source-of-truth transaction instead of dual-writing from UI code.
5. Build reconciliation views for payments, bookings, access events, notifications, and federation sync.
6. Migrate primary competition or booking data only after realtime, latency, offline, and rollback requirements are proven.

GCP already participates indirectly through Firebase and Google OAuth configuration, but this does not mean the main backend has migrated.

## Architectural risks

- The product has a very large schema and Edge Function surface, increasing coupling and deployment-order risk.
- Device and external sports integrations are unreliable by nature and need observability and safe retries.
- One shared application serves public, member, club-admin, association, platform, PWA, and native use cases.
- Subdomain, preview, path-based, and custom-domain routing can diverge.
- Payment and competition workflows have complex state transitions across tables and functions.

The strongest mitigation is to preserve domain libraries and tests, centralize integration boundaries, enforce tenant scope, and add reconciliation rather than hidden retries.

## Change impact checklist

- club, organization, member, and platform authorization;
- RLS, RPCs, migrations, generated types, and cron jobs;
- tournament/league invariants and test coverage;
- booking, access, lights, router, and visitor side effects;
- payment verification, idempotency, and reconciliation;
- web, PWA, Android, iOS, deep links, and push;
- subdomains, custom domains, Vercel, and WebOnline DNS;
- external provider contracts, quotas, and credentials;
- GCP extraction contracts, logs, retries, cost, and rollback.

### Family addition approval boundary
Family additions require separate admin approval and (for existing members) recipient acceptance. New relatives are pending club members; activation and fee/payer linking use the private `family_activate_approved` writer through `family_review_addition`. Generic application approval delegates to that action. Existing approved families remain unchanged; direct member updates cannot activate a pending family link.

Simultaneous personal court bookings are a club opt-in (`clubs.allow_simultaneous_court_bookings`, default false). The web participant trigger resolves the owning club through the court, and mobile booking assertions/policy use the same setting. Court occupancy, scheduled fixtures, eligibility, caps, balance and charging guards remain independent; GoBook is not overridden.

### Non-playing staff boundary
Staff/service providers retain a club-scoped identity in club_members with role staff, no membership fee category or member number, and a derived is_non_playing flag. Registration uses the existing email-auth lifecycle with staff intent; new records await explicit review_staff_application. Approved active staff gain maintenance/cleaning ops_booking and existing work-light requests, while personal bookings and competition-entry triggers refuse them as players. StaffTab is separate from Members/Visitors; additional duties use existing club_member_permissions. Door distance and physical device authority remain unchanged.


### QR court-only booking boundary
Court QR session actions expose only same-club, participant-owned ordinary booking replacement courts and an audited atomic court_id update. They reuse `mobile_booking_assert_ready`, ignoring the original booking but retaining occupancy, category, balance and player restrictions; all times, identities and payer choices remain unchanged. The existing booking-update hook and minute court-lights controller own light movement: moved-from sessions close first, old OFF is verified, then target lights/session start with the original end timer. The QR session gains no account, financial, device-credential or general member access. Native clients continue to use their authenticated booking authority, not the QR session or a new cancellation/rebooking path.

### Shelly attendance observation boundary
Attendance-only observation reuses the participant-scoped booking writers and successful door-event trigger. The private club eligibility helper recognises active Shelly access/light devices; a trial start with no end is open-ended. GPS requires valid shared club coordinates, while successful booked-player door evidence does not. Observation never controls lights, releases bookings or charges penalties; the separately enabled court-arrival enforcement path remains unchanged.
