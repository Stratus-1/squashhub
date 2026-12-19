import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.PAST_BOOKING_CANCEL_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const member = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const user = "99999999-9999-9999-9999-999999999999";

const migration = "0756_no_cancel_after_booking_ends";
const functionSql = (name: string) => {
  const source = readFileSync(`drizzle/migrations/${migration}.sql`, "utf8");
  const match = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`),
  );
  if (!match) throw new Error(`Missing installed function ${name}`);
  return match[0];
};

suite("finished bookings cannot be cancelled (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, user_id uuid,
        court_id uuid, date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        status text NOT NULL DEFAULT 'active', source text DEFAULT 'squashhub', external_id text);
      CREATE TABLE booking_penalties(booking_id uuid, club_id uuid, club_member_id uuid, kind text, amount numeric,
        status text, reason text, actor_user_id uuid, booking_date date, booking_start time, court_id uuid,
        waived_by uuid, waived_at timestamptz, waive_reason text);
      CREATE FUNCTION public.can_manage_club_bookings(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION public.booking_peak_late_status(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
        SELECT '{"restrict_enabled": false}'::jsonb $$;
      CREATE FUNCTION public._post_booking_penalty(public.bookings, text, numeric, text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
      CREATE FUNCTION public.mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE FUNCTION public.unschedule_champ_match(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;`);
    await sql.unsafe(functionSql("cancel_booking_checked"));
    await sql.unsafe(functionSql("mobile_booking_cancel"));
  });

  beforeEach(async () => {
    await sql.unsafe("TRUNCATE bookings, club_members");
    await sql`insert into club_members values (${member}, ${club}, ${user})`;
    await sql`SELECT set_config('test.uid', ${user}, false)`;
  });

  afterAll(async () => { await sql.end(); });

  const book = async (days: number, start: string) =>
    (await sql`insert into bookings(club_id, club_member_id, user_id, date, start_time, end_time)
      values (${club}, ${member}, ${user},
        (now() at time zone 'Africa/Johannesburg')::date + ${days}::int, ${start}::time, ${start}::time + interval '45 minutes')
      returning id`)[0].id;

  it("refuses to cancel a booking whose game has already finished", async () => {
    const past = await book(-1, "08:00");
    await expect(sql`SELECT public.cancel_booking_checked(${past}::uuid)`).rejects.toThrow(
      "This booking has already ended and can no longer be cancelled",
    );
    expect((await sql`SELECT status FROM bookings WHERE id = ${past}`)[0].status).toBe("active");
  });

  it("still cancels a booking whose game has not finished yet", async () => {
    const future = await book(1, "08:00");
    await sql`SELECT public.cancel_booking_checked(${future}::uuid)`;
    expect((await sql`SELECT status FROM bookings WHERE id = ${future}`)[0].status).toBe("cancelled");
  });

  it("the Player app path refuses a finished game and still cancels a future one", async () => {
    const past = await book(-1, "10:00");
    const future = await book(1, "10:00");
    await expect(
      sql`SELECT public.mobile_booking_cancel('secret', ${club}::uuid, ${member}::uuid, ${past}::uuid)`,
    ).rejects.toThrow("This booking has already ended and can no longer be cancelled");
    expect((await sql`SELECT status FROM bookings WHERE id = ${past}`)[0].status).toBe("active");
    await sql`SELECT public.mobile_booking_cancel('secret', ${club}::uuid, ${member}::uuid, ${future}::uuid)`;
    expect((await sql`SELECT status FROM bookings WHERE id = ${future}`)[0].status).toBe("cancelled");
  });
});
