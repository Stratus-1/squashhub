import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { memberLightFeePerHour } from "@/lib/bookings/category-rules";
import { isPeakSlot } from "@/lib/peak-hours";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
const socket = process.env.MOBILE_AVAILABILITY_TEST_SOCKET;
const read = (file: string) => readFileSync(`drizzle/migrations/${file}.sql`, "utf8");
const functionSql = (file: string, name: string) => {
  const match = read(file).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`));
  if (!match) throw new Error(`Missing installed function ${name}`);
  return match[0];
};
const migration = read("0718_mobile_availability_slot_light_fee");
// The availability function as installed before this change: 0702 plus the two 0715 in-place patches.
const replaceOnce = (source: string, from: string, to: string) => {
  if (source.split(from).length !== 2) throw new Error(`Anchor not unique: ${from}`);
  return source.replace(from, to);
};
const availabilityBefore = replaceOnce(replaceOnce(functionSql("0702_booking_rules_per_membership_type", "mobile_booking_availability"),
  "WHEN NOT permission.limits_bypassed AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day",
  "WHEN NOT permission.limits_bypassed AND NOT (COALESCE(v_club.booking_limit_off_same_day, false) AND p_date = v_now) AND v_club.max_bookings_per_day IS NOT NULL AND g.daily_count >= v_club.max_bookings_per_day"),
  "'maxBookingsPerDay',v_club.max_bookings_per_day,'maxPeakBookingsPerDay'",
  "'maxBookingsPerDay',v_club.max_bookings_per_day,'bookingLimitOffSameDay',COALESCE(v_club.booking_limit_off_same_day, false),'maxPeakBookingsPerDay'");
// Checksum of the hosted definition read immediately before migration 0718 was applied (15 Dec 2026).
const LIVE_MD5_BEFORE = "ca52546685f6db3223d3d03cc98eb872";
const ADDED = ", 'lightFeePerHour', CASE WHEN COALESCE(v_club.lights_integration_enabled, false) THEN GREATEST(0, COALESCE(CASE WHEN g.peak_slot THEN (public._booking_category_rule(p_member_id)).peak_light_fee_per_hour ELSE (public._booking_category_rule(p_member_id)).normal_light_fee_per_hour END, v_club.light_fee_per_hour, 0)) ELSE 0 END, 'currency', COALESCE(v_club.currency_symbol,'R')";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [club, gobookClub, noLightsClub, court, court2, gobookCourt, noLightsCourt,
  standard, premium, scholar, zero, gobookMember, noLightsMember, catPremium, catScholar, catZero, catGobook, catNoLights, user] =
  Array.from({ length: 19 }, (_, i) => id(i + 1));
const SECRET = "synthetic-only";
const WEEKDAY = "2030-01-09"; // Wednesday: peak 16:00-19:00
const WEEKEND = "2030-01-12"; // Saturday: peak 08:00-12:00
const OVERRIDE_OFF = "2030-01-10"; // Thursday: peak switched off for the day
const SIG = "mobile_booking_availability(text,uuid,uuid,date)";

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TYPE app_role AS ENUM ('admin','moderator','user');
  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${user}'::uuid $$;
  CREATE TABLE clubs(id uuid PRIMARY KEY, external_booking_provider text, uses_gobook boolean DEFAULT false,
    booking_slot_minutes int DEFAULT 60, booking_open_time time DEFAULT '06:00', booking_last_slot_time time DEFAULT '21:00',
    peak_day_overrides jsonb NOT NULL DEFAULT '{}', peak_weekday_start time, peak_weekday_end time, peak_weekend_start time, peak_weekend_end time,
    max_bookings_per_day int DEFAULT 3, max_peak_bookings_per_day int DEFAULT 1, peak_limit_off_same_day boolean DEFAULT false,
    booking_limit_off_same_day boolean DEFAULT false, booking_days_ahead int DEFAULT 7, block_back_to_back_bookings boolean DEFAULT false,
    peak_late_cancel_fee numeric, peak_no_show_fee numeric, min_booking_balance numeric, allow_solo_bookings boolean DEFAULT true,
    require_visitor_for_member_booking boolean DEFAULT false, peak_cancel_restrict_enabled boolean, peak_late_cancel_allowed boolean,
    allow_simultaneous_court_bookings boolean DEFAULT false, visitor_booking_fee numeric DEFAULT 80, currency_symbol text,
    lights_integration_enabled boolean DEFAULT true, light_fee_per_hour numeric DEFAULT 42);
  CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, fee_category_id uuid, user_id uuid);
  CREATE TABLE courts(id uuid PRIMARY KEY, club_id uuid, is_external boolean DEFAULT false);
  CREATE TABLE club_booking_category_rules(id uuid DEFAULT gen_random_uuid(), club_id uuid, fee_category_id uuid,
    book_allowed boolean, peak_allowed boolean, max_per_day int, max_peak_per_day int, peak_limit_off_same_day boolean,
    booking_limit_off_same_day boolean, advance_days int, back_to_back_blocked boolean, late_cancel_mode text,
    late_cancel_penalty numeric, no_show_penalty numeric, min_booking_balance numeric, min_booking_balance_disabled boolean,
    allow_solo_bookings boolean, peak_light_fee_per_hour numeric, normal_light_fee_per_hour numeric);
  CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, court_id uuid, club_member_id uuid,
    opponent_member_id uuid, date date, start_time time, end_time time, status text DEFAULT 'active', source text DEFAULT 'squashhub', guest_name text);
  CREATE TABLE maintenance(club_id uuid, note text);
  CREATE TABLE permissions(user_id uuid, permission text);
  CREATE FUNCTION mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE($1 = '${SECRET}', false) $$;
  CREATE FUNCTION club_booking_maintenance(uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT note FROM maintenance WHERE club_id = $1 $$;
  CREATE FUNCTION is_club_admin_or_permitted(uuid,uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM permissions p WHERE p.user_id = $1 AND p.permission = $3) $$;
  CREATE FUNCTION is_club_member(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
  CREATE FUNCTION has_role(uuid,app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
`;
const seed = `
  INSERT INTO clubs(id, uses_gobook, lights_integration_enabled, peak_day_overrides) VALUES
    ('${club}', false, true, '{"4":{"off":true}}'), ('${gobookClub}', true, true, '{}'), ('${noLightsClub}', false, false, '{}');
  INSERT INTO courts(id, club_id) VALUES ('${court}','${club}'), ('${court2}','${club}'), ('${gobookCourt}','${gobookClub}'), ('${noLightsCourt}','${noLightsClub}');
  INSERT INTO club_members(id, club_id, fee_category_id, user_id) VALUES
    ('${standard}','${club}',NULL,NULL), ('${premium}','${club}','${catPremium}','${user}'), ('${scholar}','${club}','${catScholar}',NULL),
    ('${zero}','${club}','${catZero}',NULL), ('${gobookMember}','${gobookClub}','${catGobook}',NULL), ('${noLightsMember}','${noLightsClub}','${catNoLights}',NULL);
  INSERT INTO club_booking_category_rules(club_id, fee_category_id, peak_allowed, max_per_day, peak_light_fee_per_hour, normal_light_fee_per_hour) VALUES
    ('${club}','${catPremium}',NULL,NULL,60,NULL),
    ('${club}','${catScholar}',false,1,NULL,20.5),
    ('${club}','${catZero}',NULL,NULL,0,0),
    ('${gobookClub}','${catGobook}',false,NULL,99,99),
    ('${noLightsClub}','${catNoLights}',NULL,NULL,60,30);
  INSERT INTO bookings(club_id, court_id, club_member_id, date, start_time, end_time) VALUES
    ('${club}','${court}','${standard}','${WEEKDAY}','17:00','18:00'),
    ('${club}','${court2}','${scholar}','${WEEKDAY}','09:00','10:00');
`;
type Tx = postgres.TransactionSql;
type Slot = { startTime: string; available: boolean; reason: string | null; lightFeePerHour?: number; currency?: string };
type Availability = { date: string; policy: Record<string, unknown>; courts: { courtId: string; slots: Slot[] }[] };
async function withDb(check: (tx: Tx) => Promise<void>, applyMigration = true) {
  const sql = postgres({ host: socket, port: Number(process.env.MOBILE_AVAILABILITY_TEST_PORT || 55442),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema);
      await tx.unsafe(functionSql("0076_peak_day_overrides", "club_peak_window"));
      await tx.unsafe(functionSql("0702_booking_rules_per_membership_type", "_booking_category_rule"));
      await tx.unsafe(functionSql("0715_normal_hours_same_day_booking_limit", "_club_booking_rules"));
      await tx.unsafe(functionSql("0715_normal_hours_same_day_booking_limit", "booking_rules_for_member"));
      await tx.unsafe(availabilityBefore);
      await tx.unsafe(`REVOKE ALL ON FUNCTION ${SIG} FROM PUBLIC; GRANT EXECUTE ON FUNCTION ${SIG} TO anon,authenticated,service_role;`);
      await tx.unsafe(seed);
      if (applyMigration) await tx.unsafe(migration);
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
const availability = async (tx: Tx, c: string, m: string, date: string, secret = SECRET): Promise<Availability> =>
  (await tx`SELECT mobile_booking_availability(${secret},${c},${m},${date}::date) AS r`)[0].r;
const slotsOf = (a: Availability, courtId?: string) => (courtId ? a.courts.find(c => c.courtId === courtId)! : a.courts[0]).slots;
const fees = (a: Availability, courtId?: string) => Object.fromEntries(slotsOf(a, courtId).map(s => [s.startTime, s.lightFeePerHour]));
const strip = (a: Availability) => {
  for (const c of a.courts) for (const s of c.slots) { delete s.lightFeePerHour; delete s.currency; }
  return a;
};
const state = (tx: Tx) => tx`SELECT pg_get_functiondef(oid) AS definition, md5(pg_get_functiondef(oid)) AS md5, proacl::text, proowner,
  prosecdef, proconfig, provolatile, prorettype FROM pg_proc WHERE oid = ${SIG}::regprocedure`;
const others = (tx: Tx) => tx`SELECT proname, md5(pg_get_functiondef(oid)) AS md5, proacl::text FROM pg_proc
  WHERE proname IN ('_booking_category_rule','_club_booking_rules','club_peak_window','booking_rules_for_member') ORDER BY proname`;
const CASES: [string, string, string][] = [
  [club, standard, WEEKDAY], [club, premium, WEEKDAY], [club, scholar, WEEKDAY], [club, zero, WEEKDAY],
  [club, premium, WEEKEND], [club, scholar, WEEKEND], [club, premium, OVERRIDE_OFF],
  [gobookClub, gobookMember, WEEKDAY], [noLightsClub, noLightsMember, WEEKDAY],
];

(socket ? describe : describe.skip)("Mobile availability slot light fee (isolated PostgreSQL)", () => {
  it("uses the membership type's peak fee in peak slots and the club standard as the normal-hours fallback", async () => {
    await withDb(async tx => {
      const f = fees(await availability(tx, club, premium, WEEKDAY));
      expect(f["15:00"]).toBe(42);   // normal: no type amount → club standard
      expect(f["16:00"]).toBe(60);   // peak starts (inclusive)
      expect(f["18:00"]).toBe(60);
      expect(f["19:00"]).toBe(42);   // peak ends (exclusive)
      // Weekend window is 08:00–12:00; a day with peak switched off is normal throughout.
      const weekend = fees(await availability(tx, club, premium, WEEKEND));
      expect([weekend["07:00"], weekend["08:00"], weekend["11:00"], weekend["12:00"], weekend["17:00"]]).toEqual([42, 60, 60, 42, 42]);
      expect(new Set(Object.values(fees(await availability(tx, club, premium, OVERRIDE_OFF))))).toEqual(new Set([42]));
    });
  });

  it("uses the type's normal fee outside peak and the club standard as the peak fallback, and the club standard without a type", async () => {
    await withDb(async tx => {
      const f = fees(await availability(tx, club, scholar, WEEKDAY));
      expect([f["15:00"], f["16:00"], f["18:00"], f["19:00"]]).toEqual([20.5, 42, 42, 20.5]);
      expect(new Set(Object.values(fees(await availability(tx, club, standard, WEEKDAY))))).toEqual(new Set([42]));
      // Both courts carry the same member amounts, booked and blocked slots included.
      const a = await availability(tx, club, scholar, WEEKDAY);
      expect(fees(a, court)).toEqual(fees(a, court2));
      expect(slotsOf(a, court).find(s => s.startTime === "17:00")).toMatchObject({ available: false, reason: "Court already booked", lightFeePerHour: 42, currency: "R" });
    });
  });

  it("returns zero for a zero type fee, no club fee, a negative amount and clubs without SquashHub lights", async () => {
    await withDb(async tx => {
      expect(new Set(Object.values(fees(await availability(tx, club, zero, WEEKDAY))))).toEqual(new Set([0]));
      expect(new Set(Object.values(fees(await availability(tx, noLightsClub, noLightsMember, WEEKDAY))))).toEqual(new Set([0]));
      await tx`UPDATE clubs SET light_fee_per_hour = NULL WHERE id = ${club}`;
      expect(new Set(Object.values(fees(await availability(tx, club, standard, WEEKDAY))))).toEqual(new Set([0]));
      const f = fees(await availability(tx, club, premium, WEEKDAY));
      expect([f["15:00"], f["16:00"]]).toEqual([0, 60]);
      await tx`UPDATE clubs SET light_fee_per_hour = -5 WHERE id = ${club}`;
      expect(new Set(Object.values(fees(await availability(tx, club, standard, WEEKDAY))))).toEqual(new Set([0]));
    });
  });

  it("keeps GoBook clubs on the club standard and returns the club's currency symbol on every slot", async () => {
    await withDb(async tx => {
      const a = await availability(tx, gobookClub, gobookMember, WEEKDAY);
      expect(new Set(Object.values(fees(a)))).toEqual(new Set([42])); // the type's 99 is ignored, as before
      expect(slotsOf(a).every(s => s.reason !== "Your membership type cannot book in peak time")).toBe(true);
      expect(new Set(slotsOf(a).map(s => s.currency))).toEqual(new Set(["R"]));
      await tx`UPDATE clubs SET currency_symbol = '$' WHERE id = ${club}`;
      const b = await availability(tx, club, premium, WEEKDAY);
      expect(new Set(slotsOf(b).map(s => s.currency))).toEqual(new Set(["$"]));
      expect(b.policy.visitorFeeCurrency).toBe("$");
    });
  });

  it("matches the web price: booking_rules_for_member + memberLightFeePerHour + isPeakSlot for every slot", async () => {
    await withDb(async tx => {
      for (const [c, m, date] of CASES) {
        const [clubRow] = await tx`SELECT * FROM clubs WHERE id = ${c}`;
        const rules = (await tx`SELECT booking_rules_for_member(${m}) AS r`)[0].r;
        const a = await availability(tx, c, m, date);
        expect(slotsOf(a).length).toBeGreaterThan(10);
        for (const s of slotsOf(a)) {
          const web = clubRow.lights_integration_enabled
            ? memberLightFeePerHour(rules, clubRow, isPeakSlot(new Date(`${date}T12:00:00`), s.startTime, clubRow as never))
            : 0;
          expect({ m, date, slot: s.startTime, fee: s.lightFeePerHour }).toEqual({ m, date, slot: s.startTime, fee: web });
        }
      }
    });
  });

  it("preserves every existing field, value and availability decision", async () => {
    await withDb(async tx => {
      const scenarios: [string, string][] = [
        ["baseline", "SELECT 1"],
        ["maintenance", `INSERT INTO maintenance VALUES ('${club}','Floor sanding')`],
        ["unlimited", `INSERT INTO permissions VALUES ('${user}','bookings_unlimited')`],
        ["back-to-back", `UPDATE clubs SET block_back_to_back_bookings = true`],
      ];
      for (const [, setup] of scenarios) {
        await tx.unsafe("SAVEPOINT scenario");
        await tx.unsafe(setup);
        const before: Availability[] = [];
        for (const [c, m, date] of CASES) before.push(await availability(tx, c, m, date));
        await tx.unsafe(migration);
        for (const [i, [c, m, date]] of CASES.entries()) {
          const after = await availability(tx, c, m, date);
          for (const s of after.courts.flatMap(x => x.slots)) {
            expect(Object.keys(s).sort()).toEqual(["available", "currency", "lightFeePerHour", "reason", "startTime"]);
          }
          expect(strip(after)).toEqual(before[i]);
        }
        await tx.unsafe("ROLLBACK TO SAVEPOINT scenario");
      }
      // The synthetic data really exercises the decisions being preserved.
      const reasons = new Set((await availability(tx, club, scholar, WEEKDAY)).courts.flatMap(x => x.slots).map(s => s.reason));
      expect(reasons).toContain("Your membership type cannot book in peak time");
      expect(reasons).toContain("Daily limit reached");
      expect(reasons).toContain("Court already booked");
    }, false);
  });

  it("changes only the slot JSON builder and keeps grants, owner, security mode and the rule functions", async () => {
    await withDb(async tx => {
      const [before] = await state(tx);
      expect(before.md5).toBe(LIVE_MD5_BEFORE);
      const rulesBefore = await others(tx);
      await tx.unsafe(migration);
      const [after] = await state(tx);
      expect(after.definition.split(ADDED)).toHaveLength(2);
      expect({ ...after, definition: after.definition.replace(ADDED, ""), md5: before.md5 }).toEqual(before);
      expect(await others(tx)).toEqual(rulesBefore);
      expect(migration).not.toMatch(/CREATE (TABLE|FUNCTION|OR REPLACE)|ALTER TABLE|DROP |GRANT |REVOKE /i);
      await tx.unsafe("SAVEPOINT twice");
      await expect(tx.unsafe(migration)).rejects.toMatchObject({ message: "mobile_booking_availability already returns lightFeePerHour" });
      await tx.unsafe("ROLLBACK TO SAVEPOINT twice");
    }, false);
  });

  it("keeps the secret and club-membership authorization", async () => {
    await withDb(async tx => {
      for (const [secret, c, m, message] of [
        ["wrong-secret", club, premium, "Unauthorized"],
        [null as unknown as string, club, premium, "Unauthorized"],
        [SECRET, gobookClub, premium, "Member does not belong to selected club"],
        [SECRET, club, id(99), "Member does not belong to selected club"],
      ] as [string, string, string, string][]) {
        await tx.unsafe("SAVEPOINT refusal");
        await expect(availability(tx, c, m, WEEKDAY, secret)).rejects.toMatchObject({ code: "42501", message });
        await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
      }
      await tx.unsafe("SET LOCAL ROLE anon");
      expect((await availability(tx, club, premium, WEEKDAY)).courts).toHaveLength(2);
      await tx.unsafe("RESET ROLE");
    });
  });
});
