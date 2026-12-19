import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const port = process.env.COURT_QR_CHANGE_TEST_PORT;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
describe.skipIf(!port)("QR court-only changes (disposable PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const options = async () => (await sql`SELECT court_qr_booking_change_options(${id(20)},${id(30)}) AS r`)[0].r;
  const move = async (court = 2, from = 1, token = id(20)) => (await sql`SELECT court_qr_booking_change_court(${token},${id(30)},${court},${from}) AS r`)[0].r;
  const booking = async () => (await sql`SELECT to_jsonb(b) AS b FROM bookings b WHERE id=${id(30)}`)[0].b;
  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY,name text,uses_gobook boolean DEFAULT false,external_booking_provider text,booking_slot_minutes integer DEFAULT 60, booking_days_ahead integer DEFAULT 7,lights_integration_enabled boolean DEFAULT true);
      CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,name text,user_id uuid,status text DEFAULT 'active',phone text,club_member_number text,role text);
      CREATE TABLE court_display_tokens(token text,club_id uuid,revoked_at timestamptz);
      CREATE TABLE courts(id integer PRIMARY KEY,club_id uuid,name text,is_external boolean DEFAULT false,relay_device_id text);
      CREATE TABLE bookings(id uuid PRIMARY KEY,club_id uuid,court_id integer,date date,start_time time,end_time time,status text DEFAULT 'active',club_member_id uuid,opponent_member_id uuid,user_id uuid,opponent_id uuid,guest_name text,source text DEFAULT 'squashhub',booking_type text DEFAULT 'match',event_id uuid,challenge_id uuid,ops_purpose text,external_id text,lights_requested boolean DEFAULT true,light_fee_split text DEFAULT 'shared');
      CREATE TABLE light_sessions(id uuid DEFAULT gen_random_uuid(),booking_id uuid,court_id integer,status text,manual_by_member_id uuid);
      CREATE TABLE club_champs_matches(booking_id uuid);
      CREATE TABLE app_settings(key text,value text);
      CREATE TABLE audit_events(club_id uuid,actor_user_id uuid,actor_label text,entity_type text,entity_id uuid,action text,reason text,before_data jsonb,after_data jsonb);
      CREATE TABLE checks(court integer,member uuid,opponent uuid,ignored uuid,start_at time);
      CREATE FUNCTION _club_booking_rules(c clubs,m uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT c $$;
      -- Stub only the existing readiness authority: verify delegation and rollback here.
      CREATE FUNCTION mobile_booking_assert_ready(secret text,club uuid,member uuid,court integer,d date,t time,mins integer,opponent uuid,ignored uuid,guest text) RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO checks VALUES(court,member,opponent,ignored,t);
        IF d+t+make_interval(mins=>mins)<=now() AT TIME ZONE 'Africa/Johannesburg' THEN RAISE EXCEPTION 'Cannot book a past time'; END IF;
        IF EXISTS(SELECT 1 FROM app_settings WHERE key='deny') THEN RAISE EXCEPTION 'Club rule refuses booking' USING ERRCODE='23514'; END IF;
        IF EXISTS(SELECT 1 FROM bookings b WHERE b.court_id=court AND b.date=d AND b.status='active' AND b.id<>ignored AND b.start_time<t+make_interval(mins=>mins) AND b.end_time>t) THEN RAISE EXCEPTION 'Court already booked'; END IF;
        RETURN '{}'::jsonb;
      END $$;
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0733_court_qr_member_number_bookings.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0753_court_qr_change_court.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0754_court_qr_change_active_extended_booking.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE clubs,club_members,courts,bookings,light_sessions,club_champs_matches,app_settings,audit_events,checks,court_qr_booking_sessions CASCADE;
      INSERT INTO clubs(id,name,court_qr_booking_enabled) VALUES('${id(1)}','Club A',true),('${id(2)}','Club B',true);
      INSERT INTO club_members(id,club_id,name,user_id) VALUES('${id(10)}','${id(1)}','Anna','${id(100)}'),('${id(11)}','${id(1)}','Ben','${id(101)}'),('${id(12)}','${id(2)}','Cara','${id(102)}');
      INSERT INTO courts(id,club_id,name,relay_device_id) VALUES(1,'${id(1)}','Court 1','relay1'),(2,'${id(1)}','Court 2','relay2'),(3,'${id(2)}','Court 3','relay3');
      INSERT INTO court_qr_booking_sessions(token,club_id,member_id) VALUES('${id(20)}','${id(1)}','${id(10)}'),('${id(21)}','${id(1)}','${id(11)}'),('${id(22)}','${id(2)}','${id(12)}');
      INSERT INTO bookings(id,club_id,court_id,date,start_time,end_time,club_member_id,opponent_member_id,user_id,opponent_id) VALUES('${id(30)}','${id(1)}',1,(now() AT TIME ZONE 'Africa/Johannesburg')::date+1,'10:00','11:00','${id(10)}','${id(11)}','${id(100)}','${id(101)}');
      INSERT INTO app_settings VALUES('lights_private_internal_secret',repeat('x',40));`);
  });
  afterAll(async () => { await sql.end(); });
  it("offers another court in the same club and checks the existing booking's players", async () => {
    expect(await options()).toEqual({ courtId: 1, courts: [{ id: 2, name: "Court 2" }] });
    expect((await sql`SELECT * FROM checks`)[0]).toMatchObject({ court: 2, member: id(10), opponent: id(11), ignored: id(30) });
  });
  it("changes only court, preserving time, players, payer, light choice and booking identity", async () => {
    const original = await booking();
    expect((await move()).ok).toBe(true);
    expect(await booking()).toEqual({ ...original, court_id: 2 });
    expect((await sql`SELECT action FROM audit_events`)[0].action).toBe("court_qr_booking_court_changed");
  });
  it("lets either booked member change court but refuses another club and invalid sessions", async () => {
    await expect(move(2,1,id(22))).rejects.toThrow(/not yours/);
    await expect(move(2,1,id(99))).rejects.toThrow(/sign in again/);
    expect((await move(2,1,id(21))).ok).toBe(true);
  });
  it("rechecks occupancy after the preview and rolls back on refusal", async () => {
    await options();
    await sql`INSERT INTO bookings(id,club_id,court_id,date,start_time,end_time) SELECT ${id(31)},club_id,2,date,'10:30','11:30' FROM bookings WHERE id=${id(30)}`;
    const original = await booking();
    await expect(move()).rejects.toThrow(/already booked/);
    expect(await booking()).toEqual(original);
    expect(await sql`SELECT * FROM audit_events`).toHaveLength(0);
  });
  it("preserves the original on club-rule rejection and excludes unavailable targets", async () => {
    const original = await booking();
    await sql`INSERT INTO app_settings VALUES('deny','yes')`;
    expect((await options()).courts).toEqual([]);
    await expect(move()).rejects.toThrow(/Club rule/);
    expect(await booking()).toEqual(original);
  });
  it("rejects stale confirmation and cross-club targets", async () => {
    await expect(move(3)).rejects.toThrow(/another court/);
    await expect(move(2,4)).rejects.toThrow(/changed/);
    expect((await booking()).court_id).toBe(1);
  });
  it("protects challenges, events, external and completed bookings", async () => {
    for (const patch of [{ challenge_id: id(55) },{ event_id: id(55) },{ source: "gobook" },{ status: "cancelled" },{ external_id: "fixture" }]) {
      await sql`UPDATE bookings SET ${sql(patch)} WHERE id=${id(30)}`;
      await expect(options()).rejects.toThrow(/ordinary/);
      await sql`UPDATE bookings SET challenge_id=NULL,event_id=NULL,source='squashhub',status='active',external_id=NULL WHERE id=${id(30)}`;
    }
  });
  it("allows an active old session but blocks a second move until the light transfer finishes", async () => {
    await sql`INSERT INTO light_sessions(booking_id,court_id,status) VALUES(${id(30)},1,'active')`;
    expect((await move()).ok).toBe(true);
    await expect(options()).rejects.toThrow(/previous light change/);
    await sql`UPDATE light_sessions SET status='completed'`;
    expect((await options()).courts).toEqual([{ id: 1, name: "Court 1" }]);
  });
  it("checks every slot of a longer booking and refuses an overlap midway through it", async () => {
    await sql`UPDATE bookings SET end_time='12:00' WHERE id=${id(30)}`;
    await options();
    expect((await sql`SELECT start_at::text FROM checks ORDER BY start_at`).map((r) => r.start_at)).toEqual(["10:00:00", "11:00:00"]);
    await sql`INSERT INTO bookings(id,club_id,court_id,date,start_time,end_time) SELECT ${id(31)},club_id,2,date,'11:30','12:30' FROM bookings WHERE id=${id(30)}`;
    await expect(move()).rejects.toThrow(/already booked/);
    expect((await booking()).end_time).toBe("12:00:00");
  });
  it("changes an ongoing longer booking without trying to rebook its finished first slot", async () => {
    await sql.unsafe(`UPDATE bookings SET date=(now() AT TIME ZONE 'Africa/Johannesburg')::date,
      start_time=(date_trunc('hour',now() AT TIME ZONE 'Africa/Johannesburg')-interval '1 hour')::time,
      end_time=(date_trunc('hour',now() AT TIME ZONE 'Africa/Johannesburg')+interval '1 hour')::time WHERE id='${id(30)}'`);
    const original = await booking();
    expect((await move()).ok).toBe(true);
    expect(await booking()).toEqual({ ...original, court_id: 2 });
    expect(await sql`SELECT * FROM checks`).toHaveLength(1);
  });
  it("refuses expired or revoked sessions and a court without configured lights", async () => {
    await sql`UPDATE court_qr_booking_sessions SET expires_at=now()-interval '1 second' WHERE token=${id(20)}`;
    await expect(options()).rejects.toThrow(/sign in again/);
    await sql`UPDATE court_qr_booking_sessions SET expires_at=now()+interval '10 minutes',revoked_at=now() WHERE token=${id(20)}`;
    await expect(options()).rejects.toThrow(/sign in again/);
    await sql`UPDATE court_qr_booking_sessions SET revoked_at=NULL WHERE token=${id(20)}`;
    await sql`UPDATE courts SET relay_device_id=NULL WHERE id=2`;
    expect((await options()).courts).toEqual([]);
    await expect(move()).rejects.toThrow(/not configured/);
  });
});