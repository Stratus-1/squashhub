import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.MOBILE_SHARED_LIGHT_FEE_TEST_PORT;
const suite = port ? describe : describe.skip;

const MIGRATION = "supabase/migrations/20261229100000_mobile_booking_shared_light_fee.sql";
const club = "11111111-1111-1111-1111-111111111111";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sam = id(1), alex = id(2), login = (member: string) => member.replace("8000", "9000");

const installed = (name: string) => {
  const match = readFileSync(MIGRATION, "utf8").match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`),
  );
  if (!match) throw new Error(`Missing function ${name} in ${MIGRATION}`);
  return match[0];
};

suite("Player app bookings store one value for a shared light fee (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, external_booking_provider text, uses_gobook boolean, gobook_api_enabled boolean,
        arrival_lights_off boolean, arrival_release_slot boolean, arrival_penalty_scope text, peak_no_show_fee numeric);
      CREATE TABLE courts(id integer PRIMARY KEY, club_id uuid, relay_device_id text);
      CREATE TABLE club_iot_device_health(club_id uuid, device_id text, online boolean);
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, court_id integer, user_id uuid,
        club_member_id uuid, booked_by_member_id uuid, date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        opponent_id uuid, opponent_member_id uuid, guest_name text, is_friendly boolean, lights_requested boolean,
        light_fee_split text DEFAULT 'booker', source text DEFAULT 'squashhub', status text DEFAULT 'active',
        gobook_sync_status text, gobook_sync_next_at timestamptz, no_show_at timestamptz);
      CREATE TABLE booking_arrivals(booking_id uuid);
      CREATE TABLE booking_penalties(booking_id uuid);
      CREATE TABLE light_sessions(id uuid DEFAULT gen_random_uuid(), booking_id uuid, user_id uuid, status text, started_at timestamptz,
        fee_per_hour numeric, opponent_fee_per_hour numeric);
      CREATE TABLE ready_calls(member_id uuid, opponent_member_id uuid, booking_id uuid);
      CREATE FUNCTION public.mobile_internal_secret_ok(s text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT s = 'secret' $$;
      -- The existing readiness authority, reduced to the secret check and the values the writers read back.
      CREATE FUNCTION public.mobile_booking_assert_ready(p_secret text, p_club uuid, p_member uuid, p_court integer, p_date date,
        p_start time, p_minutes integer, p_opponent uuid, p_booking uuid, p_guest text DEFAULT NULL)
        RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN
          IF NOT public.mobile_internal_secret_ok(p_secret) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501'; END IF;
          INSERT INTO ready_calls VALUES (p_member, p_opponent, p_booking);
          RETURN jsonb_build_object('endTime', (p_start + make_interval(mins => p_minutes))::text,
            'memberUserId', (SELECT user_id FROM club_members WHERE id = p_member),
            'opponentUserId', (SELECT user_id FROM club_members WHERE id = p_opponent), 'balance', 0);
        END $$;
      CREATE FUNCTION public.mobile_booking_row_payload(b public.bookings) RETURNS jsonb LANGUAGE sql STABLE AS $$
        SELECT jsonb_build_object('light_fee_split', (b).light_fee_split) $$;
      CREATE FUNCTION public.wake_booking_confirmation(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
      CREATE FUNCTION public.booking_peak_late_status(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{"restrict_enabled": false}'::jsonb $$;
      CREATE FUNCTION public.can_manage_club_bookings(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION public._booking_can_be_ended(public.bookings) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE FUNCTION public._club_booking_rules(c public.clubs, _m uuid) RETURNS public.clubs LANGUAGE sql STABLE AS $$ SELECT c $$;
      CREATE FUNCTION public._booking_arrival_checked(public.bookings) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION public._arrival_penalty_applies(text, boolean, boolean, numeric) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION public._post_booking_penalty(public.bookings, text, numeric, text) RETURNS void LANGUAGE sql AS $$ SELECT $$;`);
    for (const name of ["mobile_booking_create", "mobile_booking_update", "end_booking_game"]) await sql.unsafe(installed(name));
  });

  beforeEach(async () => {
    await sql.unsafe("TRUNCATE bookings, club_members, clubs, light_sessions, ready_calls");
    await sql`insert into clubs(id) values (${club})`;
    for (const m of [sam, alex]) await sql`insert into club_members values (${m}, ${club}, ${login(m)})`;
    await sql`SELECT set_config('test.uid', '', false)`;
  });

  afterAll(async () => { await sql.end(); });

  const create = async (split: string | null, opponent: string | null, secret = "secret") => {
    const [{ r }] = await sql`SELECT public.mobile_booking_create(${secret}, ${club}, ${sam}, 1, '2027-02-01', '18:00', 45,
      ${opponent}, true, true, ${split}) AS r`;
    return r as { bookingId: string; status: string; booking: { light_fee_split: string } };
  };
  const update = async (booking: string, split: string | null, opponent: string | null, start = "18:00", member = sam) => {
    const [{ r }] = await sql`SELECT public.mobile_booking_update('secret', ${club}, ${member}, ${booking}, 2, '2027-02-01', ${start}, 45,
      ${opponent}, true, true, ${split}) AS r`;
    return r as { status: string; booking: { light_fee_split: string } };
  };
  const stored = async (booking: string) =>
    (await sql`SELECT light_fee_split, court_id, start_time::text AS start, opponent_member_id FROM bookings WHERE id = ${booking}`)[0];

  it("create stores 'shared' for both wire values when an opponent member is on the booking", async () => {
    for (const wire of ["split", "shared"]) {
      const made = await create(wire, alex);
      expect(made.status).toBe("created");
      expect(made.booking.light_fee_split).toBe("shared");
      expect(await stored(made.bookingId)).toMatchObject({ light_fee_split: "shared", opponent_member_id: alex });
    }
  });

  it("create stores 'booker' without an opponent member, and for every other value", async () => {
    for (const [wire, opponent] of [["split", null], ["shared", null], ["booker", alex], [null, alex], ["anything", alex]] as const) {
      expect((await stored((await create(wire, opponent)).bookingId)).light_fee_split).toBe("booker");
    }
  });

  it("create still goes through the readiness check and its refusal", async () => {
    await expect(create("split", alex, "wrong")).rejects.toThrow("Unauthorized");
    expect(await sql`SELECT 1 FROM bookings`).toHaveLength(0);
    await create("split", alex);
    expect(await sql`SELECT member_id, opponent_member_id, booking_id FROM ready_calls`).toEqual([{ member_id: sam, opponent_member_id: alex, booking_id: null }]);
  });

  it("move/update stores 'shared' for both wire values with an opponent, and keeps the move", async () => {
    const { bookingId } = await create("booker", null);
    for (const wire of ["split", "shared"]) {
      await sql`UPDATE bookings SET light_fee_split = 'booker' WHERE id = ${bookingId}`;
      const moved = await update(bookingId, wire, alex, "19:00");
      expect(moved.status).toBe("updated");
      expect(moved.booking.light_fee_split).toBe("shared");
      expect(await stored(bookingId)).toMatchObject({ light_fee_split: "shared", court_id: 2, start: "19:00:00", opponent_member_id: alex });
    }
  });

  it("update returns to 'booker' when the opponent is removed or the booker pays", async () => {
    const { bookingId } = await create("shared", alex);
    await update(bookingId, "split", null);
    expect(await stored(bookingId)).toMatchObject({ light_fee_split: "booker", opponent_member_id: null });
    await update(bookingId, "shared", alex);
    expect((await stored(bookingId)).light_fee_split).toBe("shared");
    await update(bookingId, "booker", alex);
    expect((await stored(bookingId)).light_fee_split).toBe("booker");
  });

  it("update rewrites a legacy stored 'split' to 'shared' and still refuses another member's booking", async () => {
    const { bookingId } = await create("booker", alex);
    await sql`UPDATE bookings SET light_fee_split = 'split' WHERE id = ${bookingId}`;
    await expect(update(bookingId, "split", sam, "18:00", alex)).rejects.toThrow("cannot be changed from this account");
    expect((await stored(bookingId)).light_fee_split).toBe("split");
    await update(bookingId, "split", alex);
    expect((await stored(bookingId)).light_fee_split).toBe("shared");
  });

  it("ending a game reads a legacy stored 'split' as shared, each player at his own rate", async () => {
    // A game that is on now in Johannesburg, kept inside the same day.
    const [{ id: game }] = await sql`
      WITH t AS (SELECT (now() AT TIME ZONE 'Africa/Johannesburg') AS n)
      INSERT INTO bookings(club_id, court_id, user_id, club_member_id, opponent_id, opponent_member_id, date, start_time, end_time, light_fee_split)
      SELECT ${club}, 1, ${login(sam)}, ${sam}, ${login(alex)}, ${alex}, n::date,
        CASE WHEN n::time >= '00:20' THEN n::time - interval '20 minutes' ELSE '00:00' END,
        CASE WHEN n::time <= '23:30' THEN n::time + interval '25 minutes' ELSE '23:59:59' END, 'split'
      FROM t RETURNING id`;
    await sql`insert into light_sessions(booking_id, user_id, status, started_at, fee_per_hour, opponent_fee_per_hour)
      values (${game}, ${login(sam)}, 'active', now(), 40, 20)`;
    const preview = async (member: string) => {
      await sql`SELECT set_config('test.uid', ${login(member)}, false)`;
      const [{ r }] = await sql`SELECT public.end_booking_game(${game}, false) AS r`;
      return { shared: r.lights_shared, rate: Number(r.lights_per_hour) };
    };
    expect(await preview(alex)).toEqual({ shared: true, rate: 10 });
    expect(await preview(sam)).toEqual({ shared: true, rate: 20 });
    // Without an opponent member nothing is shared, whatever is stored.
    await sql`UPDATE bookings SET opponent_member_id = NULL WHERE id = ${game}`;
    expect(await preview(sam)).toEqual({ shared: false, rate: 40 });
    // The booker-pays choice is unchanged.
    await sql`UPDATE bookings SET opponent_member_id = ${alex}, light_fee_split = 'booker' WHERE id = ${game}`;
    expect(await preview(alex)).toEqual({ shared: false, rate: 0 });
    // Previewing changes no stored value.
    expect(await sql`SELECT 1 FROM bookings WHERE id = ${game} AND light_fee_split = 'booker'`).toHaveLength(1);
  });
});
