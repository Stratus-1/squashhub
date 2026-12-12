import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Disposable PostgreSQL only; never connect these fixtures to Lovable Cloud.
const port = process.env.CLUB_MAINTENANCE_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";
const admin = "33333333-3333-3333-3333-333333333333";
const member = "44444444-4444-4444-4444-444444444444";
suite("temporary maintenance booking stop", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
  beforeAll(async () => {
    await sql.unsafe(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE clubs(id uuid PRIMARY KEY, booking_slot_minutes integer);
      CREATE TABLE club_members(id uuid PRIMARY KEY,user_id uuid,club_id uuid);
      CREATE TABLE courts(id integer PRIMARY KEY,club_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),court_id integer,status text,source text);
      CREATE FUNCTION is_club_admin(u uuid,c uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT u='${admin}'::uuid AND c='${club}'::uuid $$;
      GRANT SELECT ON club_members TO authenticated;
      INSERT INTO clubs VALUES('${club}',45),('${other}',45);
      INSERT INTO courts VALUES(1,'${club}'),(2,'${other}');
      INSERT INTO club_members VALUES('${member}','${member}','${club}');
      CREATE FUNCTION mobile_booking_assert_ready(p_sync_secret text,p_club_id uuid,p_member_id uuid,p_court_id integer,p_date date,p_start_time time,p_duration_minutes integer,p_opponent_member_id uuid,p_ignore_booking_id uuid,p_guest_name text) RETURNS jsonb LANGUAGE plpgsql AS $$
      DECLARE v_slot_minutes integer; v_club clubs%ROWTYPE; BEGIN
      SELECT * INTO v_club FROM clubs WHERE id=p_club_id;
  v_slot_minutes := COALESCE(v_club.booking_slot_minutes, 30);
      RETURN '{}'::jsonb; END $$;
      CREATE FUNCTION mobile_booking_availability(p_sync_secret text,p_club_id uuid,p_member_id uuid,p_date date) RETURNS jsonb LANGUAGE plpgsql AS $$
      DECLARE reason text; BEGIN SELECT CASE WHEN NOT g.court_open THEN 'Court already booked' ELSE NULL END INTO reason FROM (SELECT true AS court_open) g;
      RETURN jsonb_build_object('available',reason IS NULL,'reason',reason); END $$;
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0672_temporary_club_control_notices.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0673_club_maintenance_optional_booking_stop.sql", "utf8"));
  });
  beforeEach(async () => { await sql`TRUNCATE club_control_notices,bookings`; });
  afterAll(async () => { await sql.end(); });
  const note = (stop = true) => sql`INSERT INTO club_control_notices VALUES(${club},'Repairs underway',now()+interval '4 hours',${stop})`;
  const book = (court = 1, source = "squashhub", status = "active") => sql`INSERT INTO bookings(court_id,status,source) VALUES(${court},${status},${source}) RETURNING id`;
  it("allows bookings without a note", async () => { expect(await book()).toHaveLength(1); });
  it("a note alone does not stop bookings", async () => { await note(false); expect(await book()).toHaveLength(1); });
  it("explicit stop refuses new bookings with the note", async () => { await note(); await expect(book()).rejects.toMatchObject({ message: "New bookings temporarily unavailable: Repairs underway" }); });
  it("stops new event court bookings too", async () => { await note(); await expect(book(1, "club_event")).rejects.toMatchObject({ code: "P0001" }); });
  it("does not stop another club", async () => { await note(); expect(await book(2)).toHaveLength(1); });
  it("preserves existing bookings and allows cancellation", async () => {
    const [b] = await book(); await note();
    await sql`UPDATE bookings SET status='active' WHERE id=${b.id}`;
    await sql`UPDATE bookings SET status='cancelled' WHERE id=${b.id}`;
    await expect(sql`UPDATE bookings SET status='active' WHERE id=${b.id}`).rejects.toMatchObject({ code: "P0001" });
  });
  it("does not falsify GoBook imports", async () => { await note(); expect(await book(1,"gobook")).toHaveLength(1); });
  it("removing the note restores booking", async () => { await note(); await sql`DELETE FROM club_control_notices WHERE club_id=${club}`; expect(await book()).toHaveLength(1); });
  it("expired notes do not stop bookings", async () => {
    await note(); // Simulate time passing, not an invalid admin save.
    await sql`ALTER TABLE club_control_notices DISABLE TRIGGER validate_club_control_notice`;
    await sql`UPDATE club_control_notices SET expires_at=now()-interval '1 second'`;
    await sql`ALTER TABLE club_control_notices ENABLE TRIGGER validate_club_control_notice`;
    expect(await book()).toHaveLength(1);
  });
  it("phone preflight honours the stop", async () => {
    await note();
    await expect(sql`SELECT mobile_booking_assert_ready('test',${club},${member},1,current_date,'09:00',45,NULL,NULL,NULL)`).rejects.toMatchObject({ code: "P0001" });
    const [r] = await sql`SELECT mobile_booking_availability('test',${club},${member},current_date) AS result`;
    expect(r.result).toEqual({ available: false, reason: "New bookings temporarily unavailable: Repairs underway" });
  });
  it("validates message length and expiry at the server", async () => {
    await expect(sql`INSERT INTO club_control_notices VALUES(${club},' ',now()+interval '1 day',false)`).rejects.toMatchObject({ code: "P0001" });
    await expect(sql`INSERT INTO club_control_notices VALUES(${club},${"a".repeat(501)},now()+interval '1 day',false)`).rejects.toMatchObject({ code: "P0001" });
    await expect(sql`INSERT INTO club_control_notices VALUES(${club},'Repairs',now()-interval '1 hour',false)`).rejects.toMatchObject({ code: "P0001" });
    await expect(sql`INSERT INTO club_control_notices VALUES(${club},'Repairs',now()+interval '31 days',false)`).rejects.toMatchObject({ code: "P0001" });
  });
  it("a member can read but cannot create a note", async () => {
    await note(); await sql`SELECT set_config('test.user',${member},false)`;
    await sql.unsafe("SET ROLE authenticated");
    try {
      expect(await sql`SELECT * FROM club_control_notices`).toHaveLength(1);
      await expect(sql`UPDATE club_control_notices SET message='Changed' WHERE club_id=${club} RETURNING club_id`).resolves.toHaveLength(0);
      await expect(sql`INSERT INTO club_control_notices VALUES(${other},'Changed',now()+interval '1 hour',false)`).rejects.toMatchObject({ code: "42501" });
    } finally { await sql.unsafe("RESET ROLE"); }
  });
  it("only the scoped admin can create and remove a note", async () => {
    await sql`SELECT set_config('test.user',${admin},false)`; await sql.unsafe("SET ROLE authenticated");
    try {
      await note();
      expect(await sql`DELETE FROM club_control_notices WHERE club_id=${club} RETURNING club_id`).toHaveLength(1);
      await expect(sql`INSERT INTO club_control_notices VALUES(${other},'Changed',now()+interval '1 hour',false)`).rejects.toMatchObject({ code: "42501" });
    } finally { await sql.unsafe("RESET ROLE"); }
  });
});