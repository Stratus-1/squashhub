import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.END_GAME_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sam = id(1), alex = id(2), robin = id(3), login = (member: string) => member.replace("8000", "9000");

const installed = (migration: string, name: string) => {
  const source = readFileSync(`drizzle/migrations/${migration}.sql`, "utf8");
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const quote = source.slice(start).match(/AS (\$[a-zA-Z_]*\$)/)![1];
  const body = source.indexOf(quote, start) + quote.length;
  return `${source.slice(start, source.indexOf(quote, body) + quote.length)};`;
};

/** The rules for making a booking that also run when its end time changes, with the triggers as they were made. */
const rules = [
  ["supabase/migrations/20260825133000_booking_conflict_participant_guard", "prevent_booking_participant_overlaps_trigger"],
  ["supabase/migrations/20260509183316_78a346bd-6059-4b5d-ab4c-57fd3e02b8ff", "trg_enforce_peak_booking_cap"],
  ["supabase/migrations/20260907212743_1f3d1be8-895f-4a8f-a87b-3dc3505356db", "trg_prevent_overlapping_bookings"],
  ["drizzle/migrations/0163_member_credit_eligibility_allowances", "zz_enforce_booking_credit_allowance"],
  ["drizzle/migrations/0193_protect_scheduled_championship_slots", "trg_guard_scheduled_championship_booking"],
  ["drizzle/migrations/0318_prevent_player_double_booking", "trg_guard_player_double_booking"],
  ["drizzle/migrations/0586_enforce_no_back_to_back_bookings", "trg_enforce_no_back_to_back_booking"],
].map(([file, trigger]) => {
  const made = readFileSync(`${file}.sql`, "utf8").match(new RegExp(`CREATE TRIGGER ${trigger}\\s[^;]*EXECUTE (?:FUNCTION|PROCEDURE) (?:public\\.)?(\\w+)\\(\\);`))!;
  return { trigger, sql: made[0], check: made[1] };
});

suite("ending a game that is on (isolated)", () => {
  let startOnly = "";
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, geo_latitude numeric, geo_longitude numeric,
        arrival_lights_off boolean, arrival_release_slot boolean, arrival_penalty_scope text, peak_no_show_fee numeric);
      CREATE TABLE courts(id integer PRIMARY KEY, club_id uuid, arrival_check_enabled boolean, relay_device_id text);
      CREATE TABLE club_iot_device_health(club_id uuid, device_id text, online boolean);
      CREATE TABLE club_members(id uuid PRIMARY KEY, user_id uuid);
      CREATE TABLE club_champs_matches(id uuid, booking_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, user_id uuid,
        opponent_id uuid, opponent_member_id uuid, court_id integer DEFAULT 1, date date NOT NULL, start_time time NOT NULL,
        end_time time NOT NULL, status text NOT NULL DEFAULT 'active', source text DEFAULT 'squashhub', external_id text, event_id uuid,
        booking_type text DEFAULT 'match', lights_requested boolean DEFAULT true, light_fee_split text DEFAULT 'booker', no_show_at timestamptz, guest_name text,
        CONSTRAINT bookings_time_boundaries CHECK (end_time > start_time AND EXTRACT(minute FROM start_time) IN (0, 30) AND EXTRACT(minute FROM end_time) IN (0, 30)));
      CREATE TABLE booking_arrivals(booking_id uuid);
      CREATE TABLE light_sessions(id uuid DEFAULT gen_random_uuid(), booking_id uuid, user_id uuid, status text, started_at timestamptz,
        fee_per_hour numeric, opponent_fee_per_hour numeric);
      CREATE TABLE booking_penalties(booking_id uuid UNIQUE, club_id uuid, club_member_id uuid, kind text, amount numeric, status text,
        reason text, actor_user_id uuid, booking_date date, booking_start time, court_id integer, waived_by uuid, waived_at timestamptz, waive_reason text);
      CREATE FUNCTION public.can_manage_club_bookings(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.admin', true), '') = '1' $$;
      CREATE FUNCTION public.mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1 = 'secret' $$;
      CREATE FUNCTION public._club_booking_rules(c public.clubs, _m uuid) RETURNS public.clubs LANGUAGE sql STABLE AS $$ SELECT c $$;
      CREATE FUNCTION public.booking_peak_late_status(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
        SELECT '{"restrict_enabled": false, "penalties_active": true, "peak": true}'::jsonb $$;
      CREATE FUNCTION public._post_booking_penalty(_b public.bookings, _kind text, _amount numeric, _reason text) RETURNS void LANGUAGE sql AS $$
        INSERT INTO booking_penalties(booking_id, club_member_id, kind, amount) VALUES ((_b).id, (_b).club_member_id, _kind, _amount) $$;`);
    await sql.unsafe(installed("0598_lights_arrival_check_geofence", "_booking_arrival_checked"));
    await sql.unsafe(installed("0638_arrival_no_show_penalty_scope", "_arrival_penalty_applies"));
    for (const rule of rules) {
      await sql.unsafe(`CREATE FUNCTION public.${rule.check}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF current_setting('test.rules', true) = '1' THEN RAISE EXCEPTION 'refused by ${rule.trigger}'; END IF; RETURN NEW; END $$; ${rule.sql}`);
    }
    // Twice: running it again must change nothing.
    for (let i = 0; i < 2; i++) await sql.unsafe(readFileSync("drizzle/migrations/0808_end_game.sql", "utf8"));
    [{ limit: startOnly }] = await sql`SELECT pg_get_constraintdef(oid) AS limit FROM pg_constraint WHERE conname = 'bookings_time_boundaries'`;
    await sql.unsafe("ALTER TABLE bookings DROP CONSTRAINT bookings_time_boundaries"); // the games here start at any minute
  });

  beforeEach(async () => {
    await sql.unsafe("TRUNCATE clubs, courts, club_members, club_champs_matches, bookings, booking_arrivals, light_sessions, booking_penalties, club_iot_device_health");
    await sql`insert into clubs values (${club}, true, -33, 18, true, true, 'peak', 50)`;
    await sql`insert into courts values (1, ${club}, false, 'relay')`;
    for (const member of [sam, alex, robin]) await sql`insert into club_members values (${member}, ${login(member)})`;
    await as(sam);
  });
  afterAll(async () => { await sql.end(); });

  const as = (member: string, admin = "") => sql`SELECT set_config('test.uid', ${login(member)}, false), set_config('test.admin', ${admin}, false)`;
  /** A game of Sam and Alex, `from` and `to` in minutes from now. */
  const book = async (from: number, to: number, more: Record<string, unknown> = {}) => (await sql`
    WITH n AS (SELECT now() at time zone 'Africa/Johannesburg' AS t)
    INSERT INTO bookings ${sql({ club_id: club, club_member_id: sam, user_id: login(sam), opponent_member_id: alex, opponent_id: login(alex), date: "2000-01-01", start_time: "00:00", end_time: "00:01", ...more })}
    RETURNING id`.then(async ([{ id: made }]) => sql`
      UPDATE bookings SET date = (now() at time zone 'Africa/Johannesburg')::date,
        start_time = ((now() at time zone 'Africa/Johannesburg') + make_interval(mins => ${from}))::time(0),
        end_time = ((now() at time zone 'Africa/Johannesburg') + make_interval(mins => ${to}))::time(0) WHERE id = ${made} RETURNING id`))[0].id as string;
  const end = async (booking: string, confirm = true) => (await sql`SELECT public.end_booking_game(${booking}::uuid, ${confirm}) AS r`)[0].r;
  const cancel = (booking: string) => sql`SELECT public.cancel_booking_checked(${booking}::uuid)`;
  const row = async (booking: string) => (await sql`SELECT status, no_show_at, lights_requested,
    (date + end_time) <= (now() at time zone 'Africa/Johannesburg') AS over, end_time > start_time AS lasts FROM bookings WHERE id = ${booking}`)[0];

  it("only tells what it costs until it is confirmed", async () => {
    const game = await book(-20, 25);
    await sql`insert into light_sessions(booking_id, user_id, status, started_at, fee_per_hour) values (${game}, ${login(sam)}, 'active', now(), 40)`;
    expect(await end(game, false)).toMatchObject({ ended: false, no_show: false, penalty: 0, lights_per_hour: 40, may_switch_off: true });
    expect(await row(game)).toMatchObject({ over: false });
  });

  it("ends it now, for either player, and it stays on the record", async () => {
    const game = await book(-20, 25);
    await as(alex);
    expect(await end(game)).toMatchObject({ ended: true });
    expect(await row(game)).toEqual({ status: "active", no_show_at: null, lights_requested: false, over: true, lasts: true });
    expect(await end(game)).toEqual({ ended: true, already: true });
  });

  it("is not stopped by the rules for making a booking, which hold for every other change", async () => {
    const game = await book(-20, 25);
    await as(alex);
    await sql`SELECT set_config('test.rules', '1', false)`;
    try {
      expect(await end(game)).toMatchObject({ ended: true });
      expect(await row(game)).toMatchObject({ status: "active", over: true });
      for (const { trigger } of rules) {
        await sql.unsafe(`ALTER TABLE bookings DISABLE TRIGGER USER; ALTER TABLE bookings ENABLE TRIGGER ${trigger}`);
        await expect(sql`UPDATE bookings SET end_time = end_time + interval '1 minute'`).rejects.toThrow(`refused by ${trigger}`);
      }
    } finally { await sql.unsafe("SELECT set_config('test.rules', '', false); ALTER TABLE bookings ENABLE TRIGGER USER"); }
    // The old limit of whole and half hours holds for the start only.
    expect(startOnly).toContain("start_time");
    expect(startOnly).not.toMatch(/minute FROM end_time/i);
  });

  it("splits shared lights, and asks nothing of a partner who does not pay", async () => {
    const game = await book(-20, 25);
    await sql`insert into light_sessions(booking_id, user_id, status, started_at, fee_per_hour, opponent_fee_per_hour) values (${game}, ${login(sam)}, 'active', now(), 40, 20)`;
    await as(alex);
    expect(await end(game, false)).toMatchObject({ lights_per_hour: 0, may_switch_off: false });
    await sql`UPDATE bookings SET light_fee_split = 'shared'`;
    expect(await end(game, false)).toMatchObject({ lights_per_hour: 10, lights_shared: true });
    await as(sam);
    expect(await end(game, false)).toMatchObject({ lights_per_hour: 20 });
  });

  it("refuses strangers, games still to come and bookings with their own rules", async () => {
    const game = await book(-20, 25);
    await as(robin, "1");
    await expect(end(game)).rejects.toThrow("Only the players");
    await as(sam);
    await expect(end(await book(5, 50))).rejects.toThrow("not started");
    for (const other of [{ source: "gobook" }, { event_id: id(9) }, { booking_type: "league" }, { external_id: "champ:x:match:y" }]) {
      await expect(end(await book(-20, 25, other))).rejects.toThrow("can't be ended here");
    }
    await sql`insert into club_champs_matches values (${id(8)}, ${game})`;
    await expect(end(game)).rejects.toThrow("can't be ended here");
  });

  it("is a no-show with the club's penalty when nobody was seen, once", async () => {
    await sql`UPDATE courts SET arrival_check_enabled = true`;
    const game = await book(-5, 40);
    expect(await end(game, false)).toMatchObject({ no_show: true, penalty: 50, penalty_is_mine: true });
    expect(await sql`SELECT 1 FROM booking_penalties`).toHaveLength(0);
    await end(game); await end(game);
    expect(await sql`SELECT club_member_id, kind, amount::int FROM booking_penalties`).toEqual([{ club_member_id: sam, kind: "no_show", amount: 50 }]);
    expect((await row(game)).no_show_at).not.toBeNull();
  });

  it("is no no-show when a player was seen or the lights box is offline", async () => {
    await sql`UPDATE courts SET arrival_check_enabled = true`;
    const game = await book(-5, 40);
    await sql`insert into club_iot_device_health values (${club}, 'relay', false)`;
    expect(await end(game, false)).toMatchObject({ no_show: false });
    await sql`UPDATE club_iot_device_health SET online = true`;
    await sql`insert into booking_arrivals values (${game})`;
    expect(await end(game, false)).toMatchObject({ no_show: false });
  });

  it("no longer lets a member cancel once the game has started", async () => {
    const game = await book(-20, 25);
    await expect(cancel(game)).rejects.toThrow("End the game instead");
    const player = async (booking: string) => (await sql`SELECT public.mobile_booking_cancel_preview('secret', ${club}::uuid, ${sam}::uuid, ${booking}::uuid) AS r`)[0].r;
    expect(await player(game)).toMatchObject({ canCancel: false, reason: expect.stringContaining("already started") });
    await as(robin, "1");
    await cancel(game);
    expect(await row(game)).toMatchObject({ status: "cancelled" });
    await as(sam);
    const later = await book(5, 50), event = await book(-20, 25, { event_id: id(9) });
    expect(await player(later)).toMatchObject({ canCancel: true });
    await cancel(later); await cancel(event);
    expect([(await row(later)).status, (await row(event)).status]).toEqual(["cancelled", "cancelled"]);
  });
});
