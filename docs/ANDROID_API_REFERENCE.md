# SquashHub — Android Dashboard Screens & API Reference

Reference for building out the native Android app (Kotlin + `supabase-kt`).
All requests are authenticated as the signed-in user. RLS enforces tenant
isolation; you **must** always filter by the active `club_id` and prefer
`club_member_id` over `user_id`.

Supabase project:
- URL: `https://bzbuppwzljadulwntjys.supabase.co`
- Anon key: see `local.properties` (matches web `VITE_SUPABASE_PUBLISHABLE_KEY`)

---

## 0. Bootstrap — required on app start

Before any dashboard call, resolve the active **club** and **club_member**.
The web equivalent lives in `src/contexts/ClubContext.tsx` / `MemberContext.tsx`.

### 0.1 Resolve current user's club + member
```kotlin
// table: club_members  (one row per user per club; this app is single-tenant per user)
supabase.from("club_members").select(
  Columns.list("id, club_id, name, role, ladder_position, skill_level, avatar_url, gender, plays_league, club:club_id(id, name, subdomain, logo_url)")
) {
  filter { eq("user_id", auth.currentUserOrNull()!!.id) }
  limit(1)
}.decodeSingle<ActiveMember>()
```
Cache `clubId` and `memberId` in a singleton — every screen below uses them.

### 0.2 Optional: family/shared logins
A `user_id` can have multiple `club_members` rows (family accounts). If
`decodeList` returns >1, show an account picker (see web `MemberContext`).

---

## 1. BOOKINGS

### Screens to add
| Screen | Purpose |
|---|---|
| **Courts grid** (day view) | 24h grid of all courts × time slots for a chosen date |
| **My bookings** | List of upcoming + past bookings for the active member |
| **New booking sheet** | Pick court + time + opponent (member or guest) + lights |
| **Booking detail** | Cancel, invite via WhatsApp/Email, mark as match result |

### 1.1 List courts for the club
```kotlin
supabase.from("courts").select("id, name") {
  filter { eq("club_id", clubId) }
  order("id", Order.ASCENDING)
}
```

### 1.2 Load all bookings for a date (grid view)
```kotlin
supabase.from("bookings").select(
  "id, court_id, date, start_time, end_time, status, user_id, club_member_id, opponent_member_id, guest_name, lights_requested, source, is_friendly, " +
  "booker:club_member_id(id, name, avatar_url), opponent:opponent_member_id(id, name)"
) {
  filter {
    eq("club_id", clubId)
    eq("date", "2026-05-31") // yyyy-MM-dd
    eq("status", "active")
  }
}
```
Render a busy-cell when a `(court_id, start_time)` row exists. The unique
index `idx_no_double_booking` prevents double-booking at the DB level.

### 1.3 My upcoming bookings (dashboard widget)
```kotlin
supabase.from("bookings").select("id, court_id, date, start_time, end_time, opponent_member_id, guest_name, court:court_id(name), opponent:opponent_member_id(name)") {
  filter {
    eq("club_id", clubId)
    eq("status", "active")
    gte("date", today)                // yyyy-MM-dd
    or { eq("club_member_id", memberId); eq("opponent_member_id", memberId) }
  }
  order("date"); order("start_time")
  limit(10)
}
```

### 1.4 Create a booking
```kotlin
supabase.from("bookings").insert(mapOf(
  "club_id" to clubId,
  "court_id" to courtId,                 // int
  "date" to "2026-06-01",
  "start_time" to "18:00:00",
  "end_time"   to "18:45:00",
  "user_id" to userId,
  "club_member_id" to memberId,
  "opponent_member_id" to opponentMemberId,    // nullable
  "guest_name" to null,                        // or "John Smith" for visitors
  "lights_requested" to true,
  "is_friendly" to true,
  "source" to "squashhub",
  "status" to "active",
))
```
Duplicate slot → Postgres unique-violation (code `23505`). Surface
"Court already booked for that slot".

### 1.5 Cancel a booking
```kotlin
supabase.from("bookings").update(mapOf("status" to "cancelled")) {
  filter { eq("id", bookingId) }
}
```

### 1.6 Share a booking via WhatsApp / Email — edge function
`POST /functions/v1/booking-invite`
```json
{ "booking_id": "<uuid>", "channel": "whatsapp" | "email", "to": "+27…" | "x@y.com" }
```

### 1.7 Realtime updates
```kotlin
supabase.channel("bookings:$clubId")
  .postgresChangeFlow<PostgresAction>(schema = "public") {
    table = "bookings"; filter = "club_id=eq.$clubId"
  }.collect { /* refresh grid */ }
```

---

## 2. LADDER & CHALLENGES

### Screens to add
| Screen | Purpose |
|---|---|
| **Ladder standings** | Full ordered list of members with `ladder_position` |
| **Player profile** | Tap a member to see record, send challenge |
| **Challenge inbox** | Incoming / outgoing challenges with counter-proposal |
| **New challenge sheet** | Pick opponent + date + time + court |

### 2.1 Full ladder
`ladder_position` in `club_members` is the **source of truth**. Same gender
only — the web filters by `gender`.
```kotlin
supabase.from("club_members").select(
  "id, name, avatar_url, ladder_position, skill_level, gender"
) {
  filter {
    eq("club_id", clubId)
    not("ladder_position", FilterOperator.IS, null)
    eq("gender", currentMember.gender) // ladder is gender-scoped
  }
  order("ladder_position", Order.ASCENDING)
}
```

### 2.2 Top 5 (dashboard widget)
Same query as above with `limit(5)`.

### 2.3 My challenges (in + out, pending/accepted)
```kotlin
supabase.from("challenges").select(
  "id, status, proposed_date, proposed_time, counter_date, counter_time, court_id, " +
  "challenger:challenger_member_id(id, name, avatar_url), " +
  "opponent:opponent_member_id(id, name, avatar_url), " +
  "court:court_id(name)"
) {
  filter {
    eq("club_id", clubId)
    or { eq("challenger_member_id", memberId); eq("opponent_member_id", memberId) }
    in_("status", listOf("pending", "accepted"))
  }
  order("created_at", Order.DESCENDING)
}
```

### 2.4 Create a challenge
```kotlin
supabase.from("challenges").insert(mapOf(
  "club_id" to clubId,
  "challenger_member_id" to memberId,
  "opponent_member_id" to opponentId,
  "proposed_date" to "2026-06-05",
  "proposed_time" to "19:00:00",
  "court_id" to courtId,
  "status" to "pending",
))
```

### 2.5 Counter-propose / accept / decline
```kotlin
// counter
update(mapOf("counter_date" to d, "counter_time" to t))
// accept (opponent or challenger after counter)
update(mapOf("status" to "accepted", "confirmed_by" to userId))
// decline
update(mapOf("status" to "declined"))
```
When accepted, the **client** should also `INSERT` into `bookings` with the
agreed slot and `challenge_id = challenges.id` (see web `Challenges.tsx:220`).

### 2.6 Realtime
Subscribe to `challenges` filtered by `club_id` so both parties see
counter-proposals live.

---

## 3. LEAGUE

### Screens to add
| Screen | Purpose |
|---|---|
| **My league matches** | Upcoming fixtures where I'm in the lineup |
| **Fixture detail** | Home/away teams, venue, my position, scorecard |
| **League standings** *(optional)* | Division table |
| **Capture scorecard** | 5/8-position lineup with set scores (captains only) |

### 3.1 Find fixtures I'm playing in
Two-step (matches web `Dashboard.tsx:146`):
```kotlin
// (a) my lineup rows for upcoming fixtures
val lineups = supabase.from("league_fixture_lineups").select(
  "fixture_id, league_id, position, club_id"
) { filter { eq("club_member_id", memberId) } }.decodeList<Lineup>()

val fixtureIds = lineups.map { it.fixture_id }

// (b) hydrate fixtures
supabase.from("platform_league_fixtures").select(
  "id, fixture_date, start_time, venue_name, home_team_code, away_team_code, division, status, court:court_id(name)"
) {
  filter {
    in_("id", fixtureIds)
    gte("fixture_date", today)
    eq("status", "scheduled")
  }
  order("fixture_date")
}
```

### 3.2 Full fixture lineup (both teams) — for fixture detail
```kotlin
supabase.from("league_fixture_lineups").select(
  "position, club_id, club:club_id(name), member:club_member_id(id, name, avatar_url)"
) {
  filter { eq("fixture_id", fixtureId) }
  order("club_id"); order("position")
}
```

### 3.3 Submit a result (captain only)
Update the fixture row:
```kotlin
supabase.from("platform_league_fixtures").update(mapOf(
  "status" to "completed",
  "score" to "3-2",
  "game_scores" to "11-9,8-11,11-6,…",
  "winner_team_code" to "GBA",
  "notes" to ""
)) { filter { eq("id", fixtureId) } }
```
Per-rubber set scores live in `league_fixture_rubbers` (query `\d` if you
need them). RLS only allows captains of the home/away club.

### 3.4 Push result to NSA (national admin site) — edge function
`POST /functions/v1/nsa-submit-result`
```json
{ "fixture_id": "<uuid>" }
```
Uses encrypted captain credentials from `club_secrets`. Returns
`{ ok: true, nsa_fixture_id: 1234 }`.

---

## 4. MATCH RESULTS

### Screens to add
| Screen | Purpose |
|---|---|
| **Recent results** (dashboard widget) | Last N confirmed matches involving me |
| **All matches** | Full match history with W/L badges |
| **Add result** | Pick opponent (member or visitor) + score + notes |
| **Pending confirmations** | Matches submitted by opponent awaiting my confirm |

### 4.1 My recent matches (confirmed)
```kotlin
supabase.from("matches").select(
  "id, match_date, score, game_scores, notes, confirmed, disputed, winner_member_id, " +
  "player_a:player_a_member_id(id, name, avatar_url), " +
  "player_b:player_b_member_id(id, name, avatar_url), " +
  "court:court_id(name)"
) {
  filter {
    eq("club_id", clubId)
    eq("confirmed", true)
    or { eq("player_a_member_id", memberId); eq("player_b_member_id", memberId) }
  }
  order("match_date", Order.DESCENDING)
  limit(20)
}
```

### 4.2 Submit a new result
```kotlin
supabase.from("matches").insert(mapOf(
  "club_id" to clubId,
  "match_date" to "2026-05-31",
  "player_a_member_id" to memberId,
  "player_b_member_id" to opponentMemberId,   // null for visitor
  "notes" to "vs John Smith (visitor)",       // free text; visitors are parsed from notes
  "score" to "3-1",
  "game_scores" to "11-9,11-7,8-11,11-5",
  "winner_member_id" to memberId,
  "submitted_by_member_id" to memberId,
  "confirmed" to false                        // opponent confirms
))
```
If opponent is unlinked/visitor → set `confirmed = true` immediately (no one
to confirm).

### 4.3 Pending confirmations (opponent's view)
```kotlin
filter {
  eq("club_id", clubId)
  eq("confirmed", false)
  eq("disputed", false)
  eq("player_b_member_id", memberId)         // I'm the opponent
  neq("submitted_by_member_id", memberId)
}
```

### 4.4 Confirm / dispute
```kotlin
// confirm
update(mapOf("confirmed" to true)) { filter { eq("id", matchId) } }
// dispute
update(mapOf("disputed" to true)) { filter { eq("id", matchId) } }
```

---

## 5. KEY DB CONCEPTS (do not skip)

1. **Always filter by `club_id`** — RLS will silently return empty if you
   forget it on cross-tenant tables.
2. **Prefer `*_member_id` over `*_user_id`** — `club_members` is the truth
   for identity (family accounts share a `user_id`).
3. **Names**: read `club_members.name`; fall back to `profiles.name` only
   for unlinked rows.
4. **Dates/times** are `date` and `time` (no TZ). Send `yyyy-MM-dd` and
   `HH:mm:ss`.
5. **Ladder is gender-scoped** — filter by `gender` everywhere.

---

## 6. EDGE FUNCTIONS USEFUL FROM ANDROID

Invoke via `supabase.functions.invoke("<name>", body)`:

| Function | Use |
|---|---|
| `booking-invite` | Send WhatsApp/Email invite for a booking |
| `nsa-submit-result` | Captains push a fixture result to NSA |
| `court-lights` | Toggle smart relay for a court (lights on/off) |
| `push-notifications` | Server-side push trigger (FCM) |
| `email-notifications` | Send a transactional email |

All take a JSON body, return JSON. CORS is enabled.

---

## 7. REALTIME CHANNELS WORTH SUBSCRIBING TO

```
bookings        filter: club_id=eq.<clubId>   → refresh grid + my bookings
challenges      filter: club_id=eq.<clubId>   → inbox live updates
matches         filter: club_id=eq.<clubId>   → confirmations
notifications   filter: user_id=eq.<userId>   → bell badge
```

---

## 8. SUGGESTED DASHBOARD UPGRADE (replacing the empty screenshot)

```
┌──────────────────────────────┐
│  Header (club logo + name)   │
├──────────────────────────────┤
│  Hi, Daniel  · Ladder #1     │
│  [intermediate]              │
├──────────────────────────────┤
│  Quick actions (2x2 grid)    │
│  [ Book court ] [ Challenge ]│
│  [ Add result ] [ My league ]│
├──────────────────────────────┤
│  My Bookings (next 3)        │ ← §1.3
├──────────────────────────────┤
│  Pending challenges (badge)  │ ← §2.3
├──────────────────────────────┤
│  Next league match           │ ← §3.1
├──────────────────────────────┤
│  Ladder Top 5                │ ← §2.2
├──────────────────────────────┤
│  Recent results              │ ← §4.1
└──────────────────────────────┘
```

Build the 4 quick-action screens first (Booking grid, Challenge,
Add Result, My League). Everything else is read-only widgets that
hit the queries above.

### player_bar_order: optional order options (24 Nov 2026)
`player_bar_order` accepts optional `fulfilment` ("collect" | "deliver"), `location` (required for deliver, max 60) and `note` (max 200), matching the web order dialog. Omitted = collect, no note.

### Booking at GoBook clubs (15 Dec 2026)
`mobile_booking_create` now returns `gobookSync`. At a club that books through the GoBook API (CSIR, Durbanville) the value is `pending`: the booking is saved and sent to GoBook automatically within about a minute; show it as "Not synced with GoBook" until a refresh shows `source = gobook`. If GoBook refuses it, the booking is cancelled and the member gets an in-app notice. GoBook clubs without the API connection raise an error asking the member to book on the website or GoBook.

### Persistent GoBook sync state (15 Dec 2026)
The existing `mobile_booking_row_payload` and `mobile_player_home_payload_base.bookings` builders now include nullable `gobook_sync_status` and `gobook_sync_error` directly from the saved booking. Android should retain these two fields on booking detail and home refreshes rather than relying only on the creation response. Retry attempts and next retry timestamps are not exposed. This is a backend-only additive payload change; no new endpoint, setting, permission or sync behaviour. Physical Android integration remains untested.

### Normal-hours same-day booking limit (15 Dec 2026)
`mobile_player_club_context.club.booking_limit_off_same_day` (snake case) and `mobile_booking_availability.policy.bookingLimitOffSameDay` (camel case) are additive resolved booleans for the booking member. When true, only the total daily cap lifts for a booking dated today (Johannesburg); `peak_limit_off_same_day` / `peakLimitOffSameDay` remains the independent peak-cap exception. Server availability and creation already enforce the rule, so native code should display returned reasons and must not create a separate Android preference. All existing clubs default false.

### Attendance-only observation through the Player API (15 Dec 2026)
Server-only adapters for the GCP Player API (publishable key + internal sync secret; never call from the phone, never ship the secret):
- `mobile_my_observation_bookings(p_sync_secret, p_account_user_id, p_club_id, p_member_id)` → the same JSON array as `my_observation_bookings()`, limited to `p_club_id`.
- `mobile_record_booking_observation(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_booking_id, p_latitude, p_longitude, p_accuracy_m, p_manual default false)` → the unchanged result of `record_booking_observation(...)` (`ok`, `already`, `reason` = `not_required` | `outside_time` | `no_position` | `inaccurate` | `too_far`).
Both raise `42501` for a wrong secret (`Unauthorized`), a member that is not an active member of `p_club_id` (`Active club membership required`) or a booking outside `p_club_id` (`Booking not found at this club`). Eligibility, the 10-minute cutoff, accuracy, geofence and the insert stay in the original functions. `p_account_user_id` must be the SquashHub auth user UUID (the `p_auth_user_id` used with `mobile_resolve_auth_user_club_access`), not a Firebase UID: the original rules match `club_members.user_id` to it, so a linked family member without that login returns no rows, and with a shared family login the arrival is attributed to that login's player on the booking (the booker first), which may differ from `p_member_id`. Execute is granted to `anon` and `service_role` only.

### Slot light price in availability (15 Dec 2026)
Every slot row of `mobile_booking_availability` now also carries `lightFeePerHour` (number, hourly) and `currency` (the club's currency symbol, same value as `policy.visitorFeeCurrency`). The amount is server-derived for `p_member_id`: his membership type's peak or normal light fee for that slot, else the club standard, never below 0, and 0 where the club has no SquashHub lights; GoBook clubs keep the club standard. It is present on unavailable slots too. Android must display it and must not recalculate it; for the per-slot price shown on the web use `lightFeePerHour × policy.slotMinutes ÷ 60`, rounded to 2 decimals. `startTime`, `available`, `reason`, `policy` and all decisions are unchanged.

### GoBook Lights through the Player API (15 Dec 2026)
Two existing edge functions accept the Firebase Player API server-to-server. Send header `x-squashhub-internal-secret` and a JSON body with `club_id`, `club_member_id` and `email` (the member's verified login email). The secret is checked by `mobile_internal_secret_ok`; the member must be active at that club and his login email must equal `email`. A wrong secret is 401 and never falls back to a web login. Sending `gobook_client_id`, `client_id`, `clientId`, `username` or `password` is refused with 400: the GoBook account always comes from the saved member link.
- `gobook-api` `{ action: "my_balance", club_id, club_member_id, email }` — the only action open on this path (others 403). Returns `{success:true,state:"disabled",balance:null,accounts:[]}` when the club has GoBook off, `state: "not_linked"`, `"unavailable"`, or `"available"` with Lights-only `accounts[{balance, asAt, accountName}]`. `balance` is GoBook's debtor figure: negative = member credit; reverse the sign once for display.
- `gobook-lights-topup` `{ action: "create", club_id, club_member_id, email, amount, method: "card"|"eft"|"account", confirmed: true }` — same rules, limits (R10–R10,000) and processing as the web; returns `{success:true, topup:{id, reference, status, amount}}`. Card and EFT rows wait for the existing payment flows.
Web sign-in paths are unchanged. Not tested from a physical Android device.

### Cancel, move and slot-open notices follow the club's booking rules (22 Dec 2026)
Live in Cloud (migrations 0770, 0771). Not tested from a physical Android device or with the real internal secret.
- `mobile_booking_cancel` (same arguments) now delegates to the web rule `cancel_booking_checked`. Inside the late-cancel window of a peak booking it either charges the club's late-cancel penalty or raises the club's refusal text. The result adds `penalty` (`"late_cancel"`, `"admin_late_cancel"` or null) and `fee` (number).
- `mobile_booking_cancel_preview(p_sync_secret, p_club_id, p_member_id, p_booking_id)` → `{ canCancel, lateWindow, penaltyFee, reason }`. Call it when the member taps Cancel and show `penaltyFee` before confirming, or `reason` when `canCancel` is false.
- `mobile_booking_update` (same arguments): changing the date or start time of a peak booking inside the late window is refused with a message (cancel with the penalty and book the new slot, or the club's refusal). A court-only change at the same time and every move outside the window are unchanged; the new slot is still checked by `mobile_booking_assert_ready`.
- `mobile_slot_watch_set(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_court_id, p_date, p_start, p_end, p_on)` → `{ watching }` and `mobile_slot_watch_list(p_sync_secret, p_account_user_id, p_club_id, p_member_id, p_date)` → `[{ courtId, startTime, endTime, waiting, mine }]` wrap the web `slot_watch_set` / `slot_watch_list` unchanged (booked future slot, member's own email, at most 20 open requests, numbers only). `p_account_user_id` must be the member's own login. Errors are the web texts; `42501` for a wrong secret or membership.
- Confirmation and cancellation notices in-app and by email are written by the database for every booking path. SMS / WhatsApp confirmations for bookings saved through `mobile_booking_create` are sent by the server (`booking-confirmation`, migration 0772) once the platform switch is on; the Player app sends nothing itself.

### Booking detail `light_stop`, challenges, event attendance, SportyHQ ranks (22 Dec 2026)
- `mobile_booking_detail_payload` → `booking.light_stop` is `null` without an open light session for that booking, else `{session_id, booking_id, club_id, member_id, relay_device_id, relay_mac, relay_channel, validated_at, can_stop_offline, reason}`. `reason`: `validated_single_booking_use`, `validated_cancelled_booking_stop` (booking cancelled while running, session still open), `shared_or_not_booking_owner`. Send Bluetooth OFF only when `can_stop_offline` is true and only to that relay; then call `court-lights` `terminate` with `session_id` (it answers `already_ended` when the server closed it first).
- `mobile_player_challenge_payload` / `mobile_player_challenge_create`, `events[].attendance` on `mobile_player_home_payload`, `rankings.sportyHq` on `mobile_player_competition_payload` are live. `mobile_ladder_challenge_eligibility` is internal (service role only).
- `mobile_booking_availability` / `mobile_booking_assert_ready` compare booking hours as minutes of the day (last start 23:00 with 60-minute slots works).

### Championship booking display titles (live since 29 Dec 2026)
Applied as `drizzle/migrations/0826_mobile_booking_tournament_titles.sql` (ledger ID 833), byte-identical to `supabase/tests/mobile-booking-tournament-titles/migration.sql`. Corrected before applying to the real columns (`club_champs_matches.is_bye`, `placeholder_a/b`, `club_members.name` with profile-name fallback); short titles use the web form `T. Goosen v D. Rossouw`, a bye reads `Name (bye)`, and an unknown player shows the slot placeholder.
- Existing `mobile_booking_row_payload` gains nullable `champ_compact_title`, `champ_title` and `champ_context`, matching the web court calendar: compact competitors (`A v B`), full competitors (`A vs B`) and `Tournament · Category`. Doubles, byes, TBD opponents and unnamed matches follow `src/lib/tournaments/booking-label.ts`; non-tournament bookings keep null values.
- Existing `mobile_player_home_payload_base.bookings` gains the same three values by reusing the row payload. Every legacy home field stays intact, including its `opponent_id` fallback. The attendance/notification wrappers preserve the bookings object.
- Lookup requires the real booked row, an exact `champ:<tournament-uuid>:match:<match-uuid>` link and a tournament owned by that booking's club. No admin fields, new tables, new endpoints, settings or booking behaviour.
- The GCP/Firebase `/api/mobile/player/home` source is not in this repository. The database now returns the new fields, but pass-through by that external relay cannot be confirmed until its source or a real response is checked. No Firebase/GCP deployment was made.
- Verification: `nix shell nixpkgs#postgresql -c bash supabase/tests/mobile-booking-tournament-titles/run.sh` passes against disposable PostgreSQL, including old-field equality, home/row agreement, malformed/cross-club/fabricated-link refusal, internal-secret errors, grants and function metadata.

## Booking change with a visitor, and End game (source only, not applied — 29 Dec 2026)
Migration `supabase/migrations/20261229140000_mobile_booking_update_visitor_and_end_game.sql`.
- `mobile_booking_update(..., p_light_fee_split text DEFAULT 'booker', p_guest_name text DEFAULT NULL)`: one function (the 12-argument one is dropped), granted to `anon, authenticated, service_role` as before. `p_guest_name` omitted/NULL with no opponent member leaves the saved name; a given name is trimmed to 80 characters, checked by `mobile_booking_assert_ready` and saved; `''` removes the visitor; an opponent member clears it; a saved fixture label (league / round / `A — B`) is never changed.
- `mobile_player_end_booking_game(p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid, p_booking_id uuid, p_confirm boolean DEFAULT false) RETURNS jsonb`. Execute is granted to `anon` and `service_role` only (the Firebase Player API uses the publishable key); `PUBLIC` and `authenticated` are revoked. Checks the secret, that the member is active at the club with `user_id = p_account_user_id`, and that the booking is at that club with the member as one of its players; then calls `end_booking_game` as that login and returns its result unchanged (`ended`, `already`, `no_show`, `penalty`, `penalty_is_mine`, `light_session_id`, `lights_since`, `lights_per_hour`, `lights_shared`, `may_switch_off`). `p_confirm = false` is the preview and writes nothing. Switching the lights off stays the existing separate court-lights step.

## Home notices on `mobile_player_home_payload` (29 Dec 2026 — source only, NOT applied)

Migration `supabase/migrations/20261229150000_mobile_player_home_notices.sql`. Same signature and grants; the current function is renamed to `mobile_player_home_payload_notices_base` (service role only) and every existing key is returned unchanged. One additive key:

```
homeNotices: {
  asOf: timestamptz,
  clubNotice: null | { message, expiresAt, stopBookings },
  visitorPass: null | { noticeDue, live, pass: null | { id, status, passKind, amount, validFrom, validUntil } },
  profileCompletion: null | { noticeDue, name, hasPhone, gender, genderOptions: ["Men","Ladies"], missing: ["name"|"phone"|"gender"], faceEnrolmentDue }
}
```

- `clubNotice`: the club's one `club_control_notices` row, only while its message is not blank and `expiresAt` is in the future; `null` for a pending applicant (web `ClubControlNotice notice` / `activeControlNotice`). Web titles: "No new court bookings for now" when `stopBookings`, else "Club notice". The booking stop itself is enforced by the booking RPCs, not by this field.
- `visitorPass`: `null` unless the member's role is visitor. `pass` is the newest pass (any state: `pending_payment`, `pending_approval`, `active`, `cancelled`, `expired`); `live` = active and inside its validity window; the web shows the notice when not live (web `VisitorPassNotice` / `isPassLive`).
- `profileCompletion`: `null` for visitors. Member record first, the login profile as fallback for name and phone; the phone number itself is not returned (this RPC has no account id) — use `mobile_player_profile_completion` for values. Name/phone/gender stay read-only. `faceEnrolmentDue` only when nothing else is missing, the club requires it and no picture is saved (web `ProfileCompletionMeter`).
- Not included: device-offline, account/suspension, monthly-payment and tournament court-booking notices; nothing from generic notifications. Push permission stays client-local Android state. Hiding a notice stays device-local (web keys: `club-note:<expiresAt>`, `visitor-pass:<id|none>:<status>`, `profile:<missing joined by comma|face>`).

## Visitor pass options and purchase (29 Dec 2026 — source only, NOT applied)

Migration `supabase/migrations/20261229160000_mobile_player_visitor_pass_purchase.sql` (apply after `20261229150000`). No table, column, web change or second charge writer.

`homeNotices.visitorPass` on `mobile_player_home_payload` (same signature and grants) gains four read-only fields:

```
visitorPass: null | {
  noticeDue, live, pass,                                   // unchanged
  options: [{ feeCategoryId, kind: "day"|"three_day"|"month", name, amount, free }],
  requiresApproval: boolean,
  purchaseInProgress: boolean,
  canPurchase: boolean
}
```

- `options`: the club's **active** `member_fee_categories` rows with `visitor_pass_kind`, price = `annual_fee`, ordered day / 3-day / month (web `useVisitorPassOptions` + `VisitorPassCard` `offered`). Empty = the club sells no pass ("This club hasn't set up visitor passes yet"). `free` = active with amount 0 (web "Get pass").
- `requiresApproval`: `clubs.visitor_pass_requires_approval`. `purchaseInProgress`: the same test `visitor_purchase_pass` uses (a `pending_payment` / `pending_approval` pass, or an `active` one not yet past `valid_until`). `canPurchase` is display only; the purchase call decides again.

Purchase: `mobile_player_visitor_pass_purchase(p_sync_secret text, p_account_user_id uuid, p_club_id uuid, p_member_id uuid, p_pass_kind text, p_start_date date DEFAULT NULL) RETURNS jsonb`. Execute: `anon` and `service_role` only (`PUBLIC`, `authenticated` revoked). Suggested Player API route: `POST /api/mobile/player/visitor-pass/purchase` with body `{ passKind, startDate? }`; club, member and account come from the verified session, never the body. No amount is accepted.

- Checks the secret, `p_pass_kind` in `day|three_day|month` (else `22023`), and exact web own-member ownership: `club_members.id = p_member_id`, `club_members.club_id = p_club_id`, and `club_members.user_id = p_account_user_id` (else `42501`). There is **no member-status filter**: suspended/other-status rows are not rejected by the bridge. It then calls the existing `visitor_purchase_pass(p_member_id, p_pass_kind, p_start_date)` as that verified login and returns `{ pass: { id, status, passKind, amount, validFrom, validUntil, requestedStartDate }, live, paymentDue, awaitingApproval }`.
- Refusals come from `visitor_purchase_pass` unchanged (plain messages, default error code): "Visitor passes apply to visitors only", "Choose today or a later start date", "Choose a start date within the next six months", "This club does not offer that visitor pass", "You already have a visitor pass in progress".
- Result states: paid pass → `pending_payment` with one unpaid `visitor_pass` fee row on the member account (pay through the existing account/checkout route; nothing is charged by this call); free pass → `active` at once, or `pending_approval` when the club requires approval; the existing committee email fires on `pending_approval` / `active` as on the web.

## Booking message choices (29 Dec 2026 — source only, NOT applied)

Migration `supabase/migrations/20261229170000_mobile_booking_message_choices.sql`. Needs live web migrations 0786–0789 (already live); independent of the other 29 Dec source-only migrations (`…100000`, `…140000`, `…150000`, `…160000`) and may be applied before or after them. No table, column, trigger, web change, send or charge is added. `mobile_booking_create` (12 arguments; execute `anon`, `authenticated`, `service_role`) is untouched, so old clients behave as before.

**Options:** `mobile_booking_message_options(p_sync_secret text, p_club_id uuid, p_member_id uuid) RETURNS jsonb`, `STABLE`. Execute: `anon`, `service_role` only. Suggested route: `GET /api/mobile/player/booking-message-options` (club and member from the verified session). Checks the secret (`Unauthorized`, `42501`) and that the member row belongs to the club (`Member does not belong to selected club`, `42501`), then returns the web `booking_message_options` projection unchanged:

```
{ confirmationEnabled, reminderEnabled,            // club switches
  confirmation: string[], reminder: string[],      // club default channels
  hours,                                           // reminder lead time
  smsEnabled, whatsappEnabled,
  smsPayer: "club"|"member", whatsappPayer: "club"|"member",
  smsRate, whatsappRate,                           // per message, per recipient
  currency }
```

**Create with choices:** `mobile_booking_create_with_messages(<the same 12 arguments as mobile_booking_create, same order and defaults>, p_confirmation_channels text[] DEFAULT NULL, p_reminder_channels text[] DEFAULT NULL) RETURNS jsonb`. Execute: `anon`, `service_role` only. Suggested body addition on the existing create route: `messages?: { confirmation: string[], reminder: string[] }`. A new name, not an overload, so 12-argument calls never become ambiguous.

- Checks secret and club/member as above, sets `app.booking_message_choices` for the transaction only, calls `mobile_booking_create` once, restores the setting. Sends nothing and posts nothing itself.
- Both arrays omitted (`NULL`): identical to `mobile_booking_create` — `message_choices` stays `NULL`, the club's own channels apply.
- Both arrays given, including `[]`: a real choice. `[]`/`[]` = no confirmation and no reminder for this booking (web quick-booking parity). Channels: `inapp`, `email`, `sms`, `whatsapp`; the 0786 trigger silently drops unknown values, SMS/WhatsApp the club has off, and a whole kind the club has off.
- Only one array given: refused by the 0786 trigger, "Choose confirmation and reminder channels separately".
- Payer and rate are never inputs: the trigger stamps `smsPayer`, `whatsappPayer`, `smsRate`, `whatsappRate` from the club at booking time; a member-paid message is charged to the booker for both players only when a send is logged as sent (`booking_message_charge_on_sent`).
- Response: the `mobile_booking_create` object (`bookingId`, `status: "created"`, `booking`, `balance`, `gobookSync`) plus `messageChoices: null | { confirmation: string[], reminder: string[], smsPayer, whatsappPayer, smsRate, whatsappRate }` — the saved, cleaned value. All `mobile_booking_create` refusals pass through unchanged.
- Choices cannot be changed after booking (the trigger keeps the saved value on update); `mobile_booking_update` has no choices argument.
