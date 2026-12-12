import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Disposable PostgreSQL only: never connect this regression suite to live data.
const port = process.env.SIMULTANEOUS_BOOKING_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";
const member = "33333333-3333-3333-3333-333333333333";

suite("optional same-time bookings on different courts", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
  beforeAll(async () => {
    await sql.unsafe(`CREATE TABLE clubs(id uuid PRIMARY KEY,block_back_to_back_bookings boolean DEFAULT false);
      CREATE TABLE courts(id integer PRIMARY KEY,club_id uuid);
      CREATE TABLE club_members(id uuid PRIMARY KEY,name text);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,court_id integer,date date,start_time time,end_time time,status text,source text,booking_type text,club_member_id uuid,opponent_member_id uuid,guest_name text);
      INSERT INTO clubs VALUES('${club}'),('${other}');
      INSERT INTO courts VALUES(1,'${club}'),(2,'${club}'),(3,'${other}');
      INSERT INTO club_members VALUES('${member}','Parent');
      -- Reduced RPC fixture retains the live overlap and adjacency clauses exactly.
      CREATE FUNCTION mobile_booking_assert_ready(p_club_id uuid,p_member_id uuid,p_court_id integer,p_opponent_member_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
      DECLARE v_club clubs%ROWTYPE; p_ignore_booking_id uuid; p_date date := '2026-12-12'; v_end_time time := '09:45'; p_start_time time := '09:00';
      BEGIN
        SELECT * INTO v_club FROM clubs WHERE id=p_club_id;
        IF EXISTS (SELECT 1 FROM bookings b WHERE b.club_id=p_club_id AND b.court_id=p_court_id AND b.date=p_date AND b.status='active' AND b.start_time<v_end_time AND b.end_time>p_start_time) THEN
          RAISE EXCEPTION 'Court already booked' USING ERRCODE='23P01';
        END IF;
        IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
    AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id) AND b.start_time < v_end_time AND b.end_time > p_start_time
    AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id)) THEN
    RAISE EXCEPTION 'You already have a booking that overlaps this time' USING ERRCODE = '23P01';
  END IF;
  IF p_opponent_member_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
    AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id) AND b.start_time < v_end_time AND b.end_time > p_start_time
    AND (b.club_member_id=p_opponent_member_id OR b.opponent_member_id=p_opponent_member_id)) THEN
    RAISE EXCEPTION 'Opponent already has a booking that overlaps this time' USING ERRCODE = '23P01';
  END IF;
  IF COALESCE(v_club.block_back_to_back_bookings, false) THEN
    IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND (b.club_member_id=p_member_id OR b.opponent_member_id=p_member_id)
      AND (b.end_time=p_start_time OR b.start_time=v_end_time)) THEN
      RAISE EXCEPTION 'Back-to-back bookings are not allowed' USING ERRCODE = '23514';
    END IF;
    IF p_opponent_member_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.club_id=p_club_id AND b.date=p_date AND COALESCE(b.status,'active')='active'
      AND (p_ignore_booking_id IS NULL OR b.id <> p_ignore_booking_id)
      AND (b.club_member_id=p_opponent_member_id OR b.opponent_member_id=p_opponent_member_id)
      AND (b.end_time=p_start_time OR b.start_time=v_end_time)) THEN
      RAISE EXCEPTION 'Opponent has a booking directly before or after this slot' USING ERRCODE = '23514';
    END IF;
  END IF;
      END $$;
      CREATE FUNCTION mobile_booking_availability() RETURNS jsonb LANGUAGE plpgsql AS $$
      DECLARE v_club clubs%ROWTYPE; BEGIN RETURN jsonb_build_object('blockBackToBack',COALESCE(v_club.block_back_to_back_bookings,false)); END $$;
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0671_optional_simultaneous_court_bookings.sql", "utf8"));
    await sql.unsafe(`CREATE TRIGGER trg_guard_player_double_booking BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION guard_player_double_booking();`);
    await sql.unsafe(readFileSync("supabase/migrations/20260907212743_1f3d1be8-895f-4a8f-a87b-3dc3505356db.sql", "utf8"));
  });
  beforeEach(async () => { await sql`TRUNCATE bookings`; await sql`UPDATE clubs SET allow_simultaneous_court_bookings=false,block_back_to_back_bookings=false`; });
  afterAll(async () => { await sql.end(); });
  const book = (court: number, start = "09:00", end = "09:45", opponent = false) => sql`
    INSERT INTO bookings(club_id,court_id,date,start_time,end_time,status,source,booking_type,club_member_id,opponent_member_id)
    VALUES(${court === 3 ? other : club},${court},'2026-12-12',${start},${end},'active','squashhub','match',${opponent ? null : member},${opponent ? member : null}) RETURNING id`;
  it("phone overlap check rejects a second court when off", async () => {
    await book(1);
    await expect(sql`SELECT mobile_booking_assert_ready(${club},${member},2)`).rejects.toMatchObject({ code: "23P01" });
  });
  it("phone overlap check permits a spare court when enabled", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1);
    await sql`SELECT mobile_booking_assert_ready(${club},${member},2)`;
    await expect(sql`SELECT mobile_booking_assert_ready(${club},${member},1)`).rejects.toMatchObject({ code: "23P01" });
  });
  it("phone adjacency rule still applies with simultaneous courts enabled", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true,block_back_to_back_bookings=true WHERE id=${club}`;
    await book(1,"08:15","09:00");
    await expect(sql`SELECT mobile_booking_assert_ready(${club},${member},2)`).rejects.toMatchObject({ code: "23514" });
    await expect(sql`SELECT mobile_booking_assert_ready(${club},NULL,2,${member})`).rejects.toMatchObject({ code: "23514" });
  });
  it("starts off and rejects the parent's second simultaneous court", async () => {
    await book(1); await expect(book(2)).rejects.toMatchObject({ code: "P0001" });
  });
  it("allows the parent's spare court when the club opts in", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); await book(2); expect((await sql`SELECT count(*)::int AS n FROM bookings`)[0].n).toBe(2);
  });
  it("allows partial overlaps on different courts when enabled", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); await book(2, "09:30", "10:15"); expect((await sql`SELECT count(*)::int AS n FROM bookings`)[0].n).toBe(2);
  });
  it("never allows another booking on an occupied court", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); await expect(book(1)).rejects.toMatchObject({ code: "P0001" });
  });
  it("keeps court occupancy protected even for different players", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); await expect(sql`INSERT INTO bookings(club_id,court_id,date,start_time,end_time,status,source,booking_type) VALUES(${club},1,'2026-12-12','09:00','09:45','active','squashhub','match')`).rejects.toMatchObject({ code: "23P01" });
  });
  it("does not lend the setting to another club", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); await expect(book(3)).rejects.toMatchObject({ code: "P0001" });
  });
  it("rechecks when moving to a club with the setting off", async () => {
    await sql`UPDATE clubs SET allow_simultaneous_court_bookings=true WHERE id=${club}`;
    await book(1); const [b] = await book(2);
    await expect(sql`UPDATE bookings SET court_id=3,club_id=${other} WHERE id=${b.id}`).rejects.toMatchObject({ code: "P0001" });
  });
  it("still rejects opponent overlap when off", async () => {
    await book(1, "09:00", "09:45", true); await expect(book(2)).rejects.toMatchObject({ code: "P0001" });
  });
  it("allows adjacent non-overlapping slots without opt-in", async () => {
    await book(1); await book(2, "09:45", "10:30"); expect((await sql`SELECT count(*)::int AS n FROM bookings`)[0].n).toBe(2);
  });
});
