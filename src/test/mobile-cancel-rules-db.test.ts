import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable local database (supabase/tests/mobile-cancel-rules/run.sh);
// never uses app credentials.
const socket = process.env.MOBILE_CANCEL_RULES_TEST_SOCKET;
const port = process.env.MOBILE_CANCEL_RULES_TEST_PORT;
const suite = socket && port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const member = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const user = "99999999-9999-9999-9999-999999999999";
const other = "88888888-8888-8888-8888-888888888888";

const functionSql = (file: string, name: string) => {
  const source = readFileSync(`drizzle/migrations/${file}.sql`, "utf8");
  const match = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`),
  );
  if (!match) throw new Error(`Missing installed function ${name}`);
  return match[0];
};

suite("Player app cancel, move and slot-open notices follow the club rules (isolated)", () => {
  const sql = postgres({ host: socket!, port: Number(port), username: "lovable", database: "postgres", max: 1 });

  // The club's rule for the booking under test, as booking_peak_late_status() would report it.
  const rule = async (r: Record<string, unknown>) => {
    await sql`SELECT set_config('test.rule', ${JSON.stringify(r)}, false)`;
  };
  const late = { restrict_enabled: true, peak: true, in_late_window: true, started: false };

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, status text DEFAULT 'active');
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, user_id uuid,
        opponent_id uuid, opponent_member_id uuid, court_id integer DEFAULT 1, date date NOT NULL, start_time time NOT NULL,
        end_time time NOT NULL, status text NOT NULL DEFAULT 'active', source text DEFAULT 'squashhub', external_id text,
        is_friendly boolean, lights_requested boolean, light_fee_split text);
      CREATE TABLE booking_penalties(booking_id uuid UNIQUE, club_id uuid, club_member_id uuid, kind text, amount numeric,
        status text, reason text, actor_user_id uuid, booking_date date, booking_start time, court_id integer,
        waived_by uuid, waived_at timestamptz, waive_reason text);
      CREATE TABLE watch_calls(uid uuid, member_id uuid, court_id integer, on_ boolean);
      CREATE FUNCTION public.can_manage_club_bookings(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT coalesce(current_setting('test.admin', true), '') = '1' $$;
      CREATE FUNCTION public.booking_peak_late_status(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
        SELECT coalesce(nullif(current_setting('test.rule', true), ''), '{"restrict_enabled": false}')::jsonb $$;
      CREATE FUNCTION public._post_booking_penalty(_b public.bookings, _kind text, _amount numeric, _reason text) RETURNS void
        LANGUAGE sql AS $$ INSERT INTO booking_penalties(booking_id, club_member_id, kind, amount, status, reason, actor_user_id)
          VALUES ((_b).id, (_b).club_member_id, _kind, _amount, 'charged', _reason, auth.uid()) $$;
      CREATE FUNCTION public.mobile_internal_secret_ok(s text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT s = 'secret' $$;
      CREATE FUNCTION public.unschedule_champ_match(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
      CREATE FUNCTION public.mobile_booking_assert_ready(text, uuid, uuid, integer, date, time, integer, uuid, uuid)
        RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('endTime', ($6 + make_interval(mins => $7))::text) $$;
      CREATE FUNCTION public.mobile_booking_row_payload(public.bookings) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.slot_watch_set(p_member_id uuid, p_court_id integer, p_date date, p_start time, p_end time, p_on boolean)
        RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN
          INSERT INTO watch_calls VALUES (auth.uid(), p_member_id, p_court_id, p_on); RETURN p_on; END $$;
      CREATE FUNCTION public.slot_watch_list(p_club_id uuid, p_date date, p_member_id uuid DEFAULT NULL)
        RETURNS TABLE (court_id integer, start_time time, end_time time, waiting integer, mine boolean) LANGUAGE sql STABLE AS $$
          SELECT 2, '18:00'::time, '19:00'::time, 3, auth.uid() = '${user}'::uuid $$;`);
    await sql.unsafe(functionSql("0756_no_cancel_after_booking_ends", "cancel_booking_checked"));
    for (const name of ["mobile_booking_cancel", "mobile_booking_cancel_preview", "mobile_slot_watch_set", "mobile_slot_watch_list"]) {
      await sql.unsafe(functionSql("0770_mobile_cancel_rules_and_slot_watch", name));
    }
    await sql.unsafe(functionSql("0771_mobile_booking_move_late_window", "mobile_booking_update"));
  });

  beforeEach(async () => {
    await sql.unsafe("TRUNCATE bookings, club_members, booking_penalties, watch_calls");
    await sql`insert into club_members values (${member}, ${club}, ${user})`;
    await sql`SELECT set_config('test.admin', '', false), set_config('test.rule', '', false),
      set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`;
  });

  afterAll(async () => { await sql.end(); });

  const book = async () =>
    (await sql`insert into bookings(club_id, club_member_id, user_id, date, start_time, end_time)
      values (${club}, ${member}, ${user}, (now() at time zone 'Africa/Johannesburg')::date + 1, '18:00', '19:00')
      returning id, date::text as date`)[0];
  const cancel = (id: string) => sql`SELECT public.mobile_booking_cancel('secret', ${club}::uuid, ${member}::uuid, ${id}::uuid) AS r`;
  const preview = async (id: string) =>
    (await sql`SELECT public.mobile_booking_cancel_preview('secret', ${club}::uuid, ${member}::uuid, ${id}::uuid) AS r`)[0].r;
  const move = (id: string, court: number, date: string, start: string) =>
    sql`SELECT public.mobile_booking_update('secret', ${club}::uuid, ${member}::uuid, ${id}::uuid, ${court}::int,
      ${date}::date, ${start}::time, 60, NULL, true, false, 'booker') AS r`;
  const status = async (id: string) => (await sql`SELECT status FROM bookings WHERE id = ${id}`)[0].status;

  it("cancels freely outside the late-cancel window, with no penalty", async () => {
    const b = await book();
    expect(await preview(b.id)).toMatchObject({ canCancel: true, lateWindow: false, penaltyFee: 0 });
    const r = (await cancel(b.id))[0].r;
    expect(r).toMatchObject({ status: "cancelled", fee: 0 });
    expect(await status(b.id)).toBe("cancelled");
    expect(await sql`SELECT 1 FROM booking_penalties`).toHaveLength(0);
  });

  it("charges the club's late-cancel penalty once when late cancelling is allowed", async () => {
    const b = await book();
    await rule({ ...late, penalties_active: true, late_cancel_allowed: true, late_cancel_fee: 50 });
    expect(await preview(b.id)).toMatchObject({ canCancel: true, lateWindow: true, penaltyFee: 50 });
    const r = (await cancel(b.id))[0].r;
    expect(r).toMatchObject({ status: "cancelled", penalty: "late_cancel", fee: 50 });
    const rows = await sql`SELECT kind, amount::int AS amount, actor_user_id FROM booking_penalties`;
    expect(rows).toEqual([{ kind: "late_cancel", amount: 50, actor_user_id: user }]);
    // The member's login is asserted only for the delegated call.
    expect((await sql`SELECT coalesce(current_setting('request.jwt.claim.sub', true), '') AS s`)[0].s).toBe("");
  });

  it("refuses a late cancel when the club does not allow it, and keeps the booking", async () => {
    const b = await book();
    await rule({ ...late, penalties_active: false, late_cancel_allowed: false });
    expect(await preview(b.id)).toMatchObject({ canCancel: false, lateWindow: true, penaltyFee: 0 });
    await expect(cancel(b.id)).rejects.toThrow("Peak bookings can't be cancelled once the previous slot has started");
    expect(await status(b.id)).toBe("active");
  });

  it("refuses to cancel a peak booking that has already started", async () => {
    const b = await book();
    await rule({ ...late, started: true, penalties_active: true, late_cancel_allowed: true, late_cancel_fee: 50 });
    expect((await preview(b.id)).canCancel).toBe(false);
    await expect(cancel(b.id)).rejects.toThrow("already started");
    expect(await status(b.id)).toBe("active");
  });

  it("refuses moving a peak booking to another time inside the late window, but allows a court-only change", async () => {
    const b = await book();
    await rule({ ...late, penalties_active: true, late_cancel_allowed: true, late_cancel_fee: 50 });
    await expect(move(b.id, 1, b.date, "20:00")).rejects.toThrow("inside the late-cancellation window");
    await rule({ ...late, penalties_active: false, late_cancel_allowed: false });
    await expect(move(b.id, 1, b.date, "20:00")).rejects.toThrow("can't be moved once the previous slot has started");
    await move(b.id, 2, b.date, "18:00");
    const row = (await sql`SELECT court_id, start_time::text AS t FROM bookings WHERE id = ${b.id}`)[0];
    expect(row).toEqual({ court_id: 2, t: "18:00:00" });
  });

  it("moves a booking to another time outside the late window", async () => {
    const b = await book();
    await move(b.id, 1, b.date, "20:00");
    expect((await sql`SELECT start_time::text AS t, end_time::text AS e FROM bookings WHERE id = ${b.id}`)[0])
      .toEqual({ t: "20:00:00", e: "21:00:00" });
  });

  it("slot-open notices act as the member himself and refuse another account or a wrong secret", async () => {
    const d = (await book()).date;
    const on = (await sql`SELECT public.mobile_slot_watch_set('secret', ${user}::uuid, ${club}::uuid, ${member}::uuid, 2, ${d}::date, '18:00', '19:00', true) AS r`)[0].r;
    expect(on).toEqual({ watching: true });
    expect(await sql`SELECT uid, member_id, court_id, on_ FROM watch_calls`).toEqual([{ uid: user, member_id: member, court_id: 2, on_: true }]);
    const list = (await sql`SELECT public.mobile_slot_watch_list('secret', ${user}::uuid, ${club}::uuid, ${member}::uuid, ${d}::date) AS r`)[0].r;
    expect(list).toEqual([{ courtId: 2, startTime: "18:00", endTime: "19:00", waiting: 3, mine: true }]);
    await expect(
      sql`SELECT public.mobile_slot_watch_set('secret', ${other}::uuid, ${club}::uuid, ${member}::uuid, 2, ${d}::date, '18:00', '19:00', true)`,
    ).rejects.toThrow("Active club membership required");
    await expect(
      sql`SELECT public.mobile_slot_watch_list('wrong', ${user}::uuid, ${club}::uuid, ${member}::uuid, ${d}::date)`,
    ).rejects.toThrow("Unauthorized");
  });
});
