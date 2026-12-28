import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.END_GAME_TEST_PORT;
const suite = port ? describe : describe.skip;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const club = id(9), sam = id(1), alex = id(2), robin = id(3);
const day = "2026-06-10";

const installed = (file: string, name: string, quote = "$$") => {
  const source = readFileSync(file, "utf8"), start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const body = source.indexOf(quote, start) + quote.length;
  return `${source.slice(start, source.indexOf(quote, body) + quote.length)};`;
};

suite("playing again after End game (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "play_again", max: 1 });

  beforeAll(async () => {
    const admin = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
    await admin.unsafe("DROP DATABASE IF EXISTS play_again");
    await admin.unsafe("CREATE DATABASE play_again");
    await admin.end();
    // A clock of its own, so the test does not depend on the time of day: `now()` finds this one first.
    await sql.unsafe(`CREATE SCHEMA clock; CREATE FUNCTION clock.now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT current_setting('test.now')::timestamptz $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, allow_simultaneous_court_bookings boolean, block_back_to_back_bookings boolean DEFAULT true, booking_open_time time DEFAULT '05:00', booking_slot_minutes integer DEFAULT 45);
      CREATE FUNCTION _club_booking_rules(c clubs, uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT c $$;
      CREATE FUNCTION _booking_rule_user(uuid, uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE TABLE courts(id integer PRIMARY KEY, club_id uuid);
      CREATE TABLE club_members(id uuid PRIMARY KEY, name text);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, court_id integer, club_member_id uuid, user_id uuid,
        opponent_member_id uuid, opponent_id uuid, date date, start_time time, end_time time, status text DEFAULT 'active', source text DEFAULT 'squashhub', external_id text, booked_by_member_id uuid, booking_type text DEFAULT 'match', guest_name text);`);
    const rules = [
      ["prevent_booking_participant_overlaps", "supabase/migrations/20260825133000_booking_conflict_participant_guard.sql"],
      ["guard_player_double_booking", "drizzle/migrations/0671_optional_simultaneous_court_bookings.sql"],
      ["prevent_overlapping_bookings", "supabase/migrations/20260907212743_1f3d1be8-895f-4a8f-a87b-3dc3505356db.sql"],
    ];
    for (const [name, file] of rules) {
      await sql.unsafe(installed(file, name));
      await sql.unsafe(`CREATE TRIGGER t_${name} BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION public.${name}()`);
    }
    await sql.unsafe(installed("drizzle/migrations/0702_booking_rules_per_membership_type.sql", "enforce_no_back_to_back_booking", "$function$"));
    await sql.unsafe("ALTER TABLE bookings ADD CONSTRAINT bookings_time_boundaries CHECK (end_time > start_time AND EXTRACT(minute FROM start_time) IN (0, 30, 45))");
    // Twice: running them again must change nothing.
    for (let i = 0; i < 2; i++) for (const file of ["0809_play_again_after_end_game", "0810_book_the_rest_after_end_game"]) await sql.unsafe(readFileSync(`drizzle/migrations/${file}.sql`, "utf8"));
    for (const [name] of rules) await sql.unsafe(`ALTER FUNCTION public.${name}() SET search_path = clock, pg_catalog, public`);
    await sql`insert into clubs values (${club}, false)`;
    await sql`insert into courts values (1, ${club}), (2, ${club})`;
    await sql`insert into club_members values (${sam}, 'Sam'), (${alex}, 'Alex'), (${robin}, 'Robin')`;
  });
  beforeEach(async () => { await sql.unsafe("TRUNCATE bookings"); });
  afterAll(async () => { await sql.end(); });

  const at = (time: string) => sql`SELECT set_config('test.now', ${`${day} ${time}+02`}, false)`;
  const book = (court: number, from: string, to: string, one = sam, two = alex) => sql`insert into bookings ${sql({
    club_id: club, court_id: court, club_member_id: one, user_id: one, opponent_member_id: two, opponent_id: two, date: day, start_time: from, end_time: to })}`;

  it("lets both players book again, also with someone else, once their game has ended", async () => {
    await at("20:53");
    await book(2, "20:45", "20:52");
    await book(1, "20:45", "21:30");
    await sql.unsafe("DELETE FROM bookings WHERE court_id = 1");
    await book(1, "20:45", "21:30", robin, alex);
  });

  it("still refuses a second game while the first is on, or a later one at the same time", async () => {
    await at("20:53");
    await book(2, "20:45", "21:30");
    await expect(book(1, "20:45", "21:30")).rejects.toThrow(/already booked|conflicts/);
    await book(2, "21:30", "22:15");
    await expect(book(1, "21:30", "22:15", robin, alex)).rejects.toThrow(/already booked|conflicts/);
  });

  it("lets anyone book the rest of that time, but never the minutes that were played", async () => {
    await at("20:53");
    await book(2, "20:45", "20:52");
    await expect(book(2, "20:45", "21:30", robin, id(4))).rejects.toThrow("This court is already booked");
    await book(2, "20:52", "21:30", robin, id(4));
    await expect(book(2, "20:52", "21:30")).rejects.toThrow("This court is already booked");
  });

  it("does not count that rest as a second slot in a row, but still counts the slot after it", async () => {
    await sql.unsafe("CREATE TRIGGER t_back_to_back BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION public.enforce_no_back_to_back_booking()");
    try {
      await at("20:53");
      await book(2, "20:45", "20:52");
      await book(2, "20:52", "21:30");
      await expect(book(1, "21:30", "22:15")).rejects.toThrow("Back-to-back");
      await sql.unsafe("TRUNCATE bookings");
      await book(2, "20:00", "20:45");
      await expect(book(1, "20:45", "21:30")).rejects.toThrow("Back-to-back");
    } finally { await sql.unsafe("DROP TRIGGER t_back_to_back ON bookings"); }
  });

  it("keeps the record of games that were played", async () => {
    await at("20:53");
    await book(2, "20:45", "20:52");
    await at("22:30");
    await expect(book(1, "20:45", "21:30")).rejects.toThrow(/already booked|conflicts/);
  });
});
