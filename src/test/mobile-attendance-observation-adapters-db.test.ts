import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
// Bookings are placed around "now" in Johannesburg, so do not run within 30 minutes of midnight there.
const socket = process.env.MOBILE_OBSERVATION_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0717_mobile_attendance_observation_adapters.sql", "utf8");
const trial = readFileSync("drizzle/migrations/0701_attendance_only_observation_trial.sql", "utf8");
const originals = trial.slice(trial.indexOf("CREATE OR REPLACE FUNCTION public._booking_observation_enabled"));
const geo = readFileSync("drizzle/migrations/0598_lights_arrival_check_geofence.sql", "utf8")
  .match(/CREATE OR REPLACE FUNCTION public\._geo_distance_m[\s\S]*?\n\$\$;/)![0];
// Definitions installed on the hosted database, read back after the adapter migration (15 Dec 2026).
const LIVE_MD5 = { my_observation_bookings: "52b3ecedbe8d021c875dac73c1c34da4", record_booking_observation: "8559e090e2cbd5d250057c3d15630907" };

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [club, otherClub, userA, userB, userC, memberA, memberAOther, memberB, memberInactive, court, otherCourt, booking, otherBooking] =
  Array.from({ length: 13 }, (_, i) => id(i + 1));
const SECRET = "synthetic-only-secret-for-disposable-database";
const LAT = -25.75, LNG = 28.19;

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO PUBLIC;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
  CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, geo_latitude double precision,
    geo_longitude double precision, geo_radius_m integer, attendance_observation_started_at timestamptz,
    attendance_observation_until timestamptz);
  CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, status text);
  CREATE TABLE courts(id uuid PRIMARY KEY, club_id uuid, name text);
  CREATE TABLE bookings(id uuid PRIMARY KEY, club_id uuid, court_id uuid, club_member_id uuid, opponent_member_id uuid,
    date date, start_time time, end_time time, status text, source text, booking_type text, event_id uuid);
  CREATE TABLE club_champs_matches(booking_id uuid);
  CREATE TABLE booking_arrivals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, booking_id uuid NOT NULL,
    club_member_id uuid, user_id uuid, source text NOT NULL, distance_m integer, accuracy_m integer, recorded_by uuid,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE app_settings(key text PRIMARY KEY, value text);
  INSERT INTO app_settings VALUES ('squashhub_mobile_internal_secret','${SECRET}'), ('unrelated_setting','${"x".repeat(40)}');
  -- Same body as the installed helper: never NULL, known keys only, at least 32 characters.
  CREATE FUNCTION mobile_internal_secret_ok(p_sync_secret text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
    SELECT EXISTS (SELECT 1 FROM public.app_settings s
      WHERE s.key IN ('squashhub_mobile_internal_secret','mobile_private_internal_secret','lights_private_internal_secret')
        AND s.value = p_sync_secret AND p_sync_secret IS NOT NULL AND length(p_sync_secret) >= 32); $$;
  CREATE FUNCTION _booking_arrival_checked(bookings) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
`;
const seed = `
  INSERT INTO clubs VALUES
    ('${club}',true,${LAT},${LNG},50,now()-interval '1 day',now()+interval '1 day'),
    ('${otherClub}',true,${LAT},${LNG},50,now()-interval '1 day',now()+interval '1 day');
  INSERT INTO club_members VALUES
    ('${memberA}','${club}','${userA}','active'), ('${memberAOther}','${otherClub}','${userA}','active'),
    ('${memberB}','${club}','${userB}','active'), ('${memberInactive}','${club}','${userC}','resigned');
  INSERT INTO courts VALUES ('${court}','${club}','Court 1'), ('${otherCourt}','${otherClub}','Court 9');
  INSERT INTO bookings
    SELECT x.id, x.club, x.court, x.member, NULL, n::date, (n - interval '20 minutes')::time, (n + interval '20 minutes')::time,
      'active','squashhub','match',NULL
    FROM (VALUES ('${booking}'::uuid,'${club}'::uuid,'${court}'::uuid,'${memberA}'::uuid),
                 ('${otherBooking}','${otherClub}','${otherCourt}','${memberAOther}')) x(id,club,court,member),
         (SELECT now() AT TIME ZONE 'Africa/Johannesburg' AS n) t;
`;
type Tx = postgres.TransactionSql;
async function withDb(check: (tx: Tx) => Promise<void>, applyMigration = true) {
  const sql = postgres({ host: socket, port: Number(process.env.MOBILE_OBSERVATION_TEST_PORT || 55442),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema); await tx.unsafe(geo); await tx.unsafe(originals); await tx.unsafe(seed);
      if (applyMigration) await tx.unsafe(migration);
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
const list = async (tx: Tx, secret: string, user: string | null, c: string, m: string) =>
  (await tx`SELECT mobile_my_observation_bookings(${secret},${user},${c},${m}) AS r`)[0].r;
const record = async (tx: Tx, secret: string, user: string | null, c: string, m: string, b: string, lat = LAT, lng = LNG, acc = 10) =>
  (await tx`SELECT mobile_record_booking_observation(${secret},${user},${c},${m},${b},${lat},${lng},${acc}) AS r`)[0].r;
async function refused(tx: Tx, call: () => Promise<unknown>, expected: Record<string, unknown>) {
  await tx.unsafe("SAVEPOINT refusal");
  await expect(call()).rejects.toMatchObject(expected);
  await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
}
const claims = async (tx: Tx) => (await tx`SELECT coalesce(current_setting('request.jwt.claim.sub', true),'') AS sub,
  coalesce(current_setting('request.jwt.claims', true),'') AS claims`)[0];
const arrivals = async (tx: Tx) => tx`SELECT club_id,booking_id,club_member_id,user_id,source,accuracy_m,recorded_by FROM booking_arrivals`;
const originalState = (tx: Tx) => tx`SELECT proname,pg_get_functiondef(oid) AS definition,md5(pg_get_functiondef(oid)) AS md5,
  proacl::text,proowner,prosecdef,proconfig,provolatile FROM pg_proc
  WHERE proname IN ('my_observation_bookings','record_booking_observation','_booking_observation_enabled') ORDER BY proname`;

(socket ? describe : describe.skip)("Mobile attendance observation adapters (isolated PostgreSQL)", () => {
  it("rejects a wrong or missing internal secret before any claim or attendance is set", async () => {
    await withDb(async tx => {
      for (const secret of ["wrong-secret-of-more-than-thirty-two-characters", "x".repeat(40), "", null as unknown as string]) {
        await refused(tx, () => list(tx, secret, userA, club, memberA), { code: "42501", message: "Unauthorized" });
        await refused(tx, () => record(tx, secret, userA, club, memberA, booking), { code: "42501", message: "Unauthorized" });
      }
      expect(await arrivals(tx)).toHaveLength(0);
      expect(await claims(tx)).toEqual({ sub: "", claims: "" });
    });
  });

  it("requires an active member of the requested club and a trusted account user", async () => {
    await withDb(async tx => {
      const denied = { code: "42501", message: "Active club membership required" };
      for (const [user, c, m] of [
        [userA, otherClub, memberA],        // member belongs to another club
        [userA, club, memberAOther],        // other club's member against this club
        [userC, club, memberInactive],      // resigned member
        [null, club, memberA],              // no account user
        [userA, club, id(99)],              // unknown member
      ] as [string | null, string, string][]) {
        await refused(tx, () => list(tx, SECRET, user, c, m), denied);
        await refused(tx, () => record(tx, SECRET, user, c, m, booking), denied);
      }
      expect(await arrivals(tx)).toHaveLength(0);
    });
  });

  it("lists only the requested club's rows from the existing function", async () => {
    await withDb(async tx => {
      await tx`SELECT set_config('request.jwt.claim.sub', ${userA}, true)`;
      const direct = (await tx`SELECT my_observation_bookings() AS r`)[0].r;
      await tx`SELECT set_config('request.jwt.claim.sub', '', true)`;
      expect(direct.map((r: { booking_id: string }) => r.booking_id).sort()).toEqual([booking, otherBooking].sort());

      const here = await list(tx, SECRET, userA, club, memberA);
      expect(here).toEqual(direct.filter((r: { club_id: string }) => r.club_id === club));
      expect(here).toHaveLength(1);
      expect(here[0]).toMatchObject({ booking_id: booking, club_id: club, attendance_only: true, arrived: false, grace_minutes: 10 });
      const there = await list(tx, SECRET, userA, otherClub, memberAOther);
      expect(there.map((r: { booking_id: string }) => r.booking_id)).toEqual([otherBooking]);
      // Another login at the same club is not a player of the booking: the existing rule returns nothing.
      expect(await list(tx, SECRET, userB, club, memberB)).toEqual([]);
      expect(await claims(tx)).toEqual({ sub: "", claims: "" });
    });
  });

  it("refuses a booking that is not at the requested club", async () => {
    await withDb(async tx => {
      const denied = { code: "42501", message: "Booking not found at this club" };
      await refused(tx, () => record(tx, SECRET, userA, club, memberA, otherBooking), denied);
      await refused(tx, () => record(tx, SECRET, userA, club, memberA, id(98)), denied);
      expect(await arrivals(tx)).toHaveLength(0);
    });
  });

  it("delegates recording to the existing function, which keeps its own rules", async () => {
    await withDb(async tx => {
      // Existing rules still decide: not a player, too far, inaccurate.
      await refused(tx, () => record(tx, SECRET, userB, club, memberB, booking),
        { message: "Only the players of this booking can record attendance" });
      expect(await record(tx, SECRET, userA, club, memberA, booking, LAT + 0.01, LNG)).toMatchObject({ ok: false, reason: "too_far" });
      expect(await record(tx, SECRET, userA, club, memberA, booking, LAT, LNG, 500)).toEqual({ ok: false, reason: "inaccurate" });
      expect(await arrivals(tx)).toHaveLength(0);

      expect(await record(tx, SECRET, userA, club, memberA, booking)).toEqual({ ok: true });
      expect(await arrivals(tx)).toEqual([{ club_id: club, booking_id: booking, club_member_id: memberA, user_id: userA,
        source: "geofence", accuracy_m: 10, recorded_by: userA }]);
      expect(await record(tx, SECRET, userA, club, memberA, booking)).toEqual({ ok: true, already: true });
      expect(await arrivals(tx)).toHaveLength(1);
      expect((await list(tx, SECRET, userA, club, memberA))[0]).toMatchObject({ booking_id: booking, arrived: true });
      expect(await claims(tx)).toEqual({ sub: "", claims: "" });
    });
  });

  it("keeps the 10-minute cutoff in the existing function", async () => {
    await withDb(async tx => {
      await tx`UPDATE bookings SET start_time = ((now() AT TIME ZONE 'Africa/Johannesburg') - interval '5 minutes')::time WHERE id = ${booking}`;
      expect(await record(tx, SECRET, userA, club, memberA, booking)).toEqual({ ok: false, reason: "outside_time" });
      expect(await arrivals(tx)).toHaveLength(0);
    });
  });

  it("is executable by the publishable-key role only, without opening the original functions", async () => {
    await withDb(async tx => {
      const [g] = await tx`SELECT
        has_function_privilege('anon','mobile_my_observation_bookings(text,uuid,uuid,uuid)','execute') AS list_anon,
        has_function_privilege('service_role','mobile_my_observation_bookings(text,uuid,uuid,uuid)','execute') AS list_service,
        has_function_privilege('authenticated','mobile_my_observation_bookings(text,uuid,uuid,uuid)','execute') AS list_auth,
        has_function_privilege('anon','mobile_record_booking_observation(text,uuid,uuid,uuid,uuid,double precision,double precision,double precision,boolean)','execute') AS rec_anon,
        has_function_privilege('service_role','mobile_record_booking_observation(text,uuid,uuid,uuid,uuid,double precision,double precision,double precision,boolean)','execute') AS rec_service,
        has_function_privilege('authenticated','mobile_record_booking_observation(text,uuid,uuid,uuid,uuid,double precision,double precision,double precision,boolean)','execute') AS rec_auth,
        has_function_privilege('anon','my_observation_bookings()','execute') AS orig_list_anon,
        has_function_privilege('anon','record_booking_observation(uuid,double precision,double precision,double precision,boolean)','execute') AS orig_rec_anon`;
      expect(g).toEqual({ list_anon: true, list_service: true, list_auth: false, rec_anon: true, rec_service: true, rec_auth: false,
        orig_list_anon: false, orig_rec_anon: false });

      await tx.unsafe("SET LOCAL ROLE anon");
      expect(await list(tx, SECRET, userA, club, memberA)).toHaveLength(1);
      expect(await record(tx, SECRET, userA, club, memberA, booking)).toEqual({ ok: true });
      await refused(tx, () => tx`SELECT my_observation_bookings()`, { code: "42501" });
      await refused(tx, () => tx`SELECT record_booking_observation(${booking},${LAT},${LNG},10)`, { code: "42501" });
      await tx.unsafe("RESET ROLE");
    });
  });

  it("leaves the original attendance functions, grants and settings unchanged", async () => {
    await withDb(async tx => {
      const before = await originalState(tx);
      await tx.unsafe(migration);
      const after = await originalState(tx);
      expect(after).toEqual(before);
      for (const name of Object.keys(LIVE_MD5) as (keyof typeof LIVE_MD5)[]) {
        expect(after.find(r => r.proname === name)!.md5).toBe(LIVE_MD5[name]);
      }
      expect(migration).not.toMatch(/CREATE OR REPLACE|ALTER FUNCTION|DROP FUNCTION|CREATE TABLE|ALTER TABLE/i);
    }, false);
  });
});
