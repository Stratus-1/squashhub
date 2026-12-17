import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

const port = process.env.COURT_QR_BOOKING_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const club = id(1), gobookClub = id(2), anna = id(10), ben = id(11), noLogin = id(12), twinA = id(13), twinB = id(14);

suite("court QR member-number sign-in (isolated PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const signIn = async (number: string, code: string, display = "disp") =>
    (await sql`select court_qr_booking_sign_in(${display}, ${number}, ${code}) as r`)[0].r as any;

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY,name text,uses_gobook boolean,external_booking_provider text,booking_days_ahead integer,booking_slot_minutes integer);
      CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,user_id uuid,name text,phone text,club_member_number text,status text,role text);
      CREATE TABLE court_display_tokens(token text,club_id uuid,revoked_at timestamptz);
      CREATE TABLE bookings(id uuid PRIMARY KEY);
      CREATE FUNCTION _club_booking_rules(c clubs, m uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT c $$;
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0733_court_qr_member_number_bookings.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE court_qr_booking_sessions, court_qr_booking_attempts, court_display_tokens, club_members, clubs CASCADE;
      INSERT INTO clubs(id,name,uses_gobook,booking_days_ahead,court_qr_booking_enabled) VALUES('${club}','CSIR',false,7,true),('${gobookClub}','GoBook club',true,7,true);
      INSERT INTO court_display_tokens VALUES('disp','${club}',NULL),('gb','${gobookClub}',NULL);
      INSERT INTO club_members VALUES
        ('${anna}','${club}','${id(20)}','Anna','082 555 1234','CSIR123','active','member'),
        ('${ben}','${club}','${id(21)}','Ben','+27 83 111 9876','456','active','member'),
        ('${noLogin}','${club}',NULL,'Cara','0845550000','789','active','member'),
        ('${twinA}','${club}',NULL,'Dan','0845551111','A55','active','member'),
        ('${twinB}','${club}',NULL,'Eve','0845552222','B55','active','member');`);
  });
  afterAll(async () => { await sql.end(); });

  it("accepts the member number with the last four digits of the saved cell number", async () => {
    const r = await signIn("456", "9876");
    expect(r.ok).toBe(true);
    expect(r.name).toBe("Ben");
    expect(r.token).toBeTruthy();
  });

  it("accepts the numeric part of a prefixed member number", async () => {
    expect((await signIn("123", "1234")).name).toBe("Anna");
    expect((await signIn("csir123", "1234")).name).toBe("Anna");
  });

  it("refuses a wrong password, an unknown number and a number shared by two members with one message", async () => {
    for (const [n, c] of [["456", "0000"], ["999", "9876"], ["55", "1111"], ["456", "98"]] as const) {
      const r = await signIn(n, c);
      expect(r.ok).toBe(false);
      expect(r.error).toBe("Member number or password is not correct");
    }
  });

  it("locks the member number after five wrong tries, even for the right password", async () => {
    for (let i = 0; i < 4; i++) expect((await signIn("456", "0000")).error).toMatch(/not correct/);
    expect((await signIn("456", "0000")).error).toMatch(/Too many wrong tries/);
    expect((await signIn("456", "9876")).ok).toBe(false);
    expect((await signIn("123", "1234")).ok).toBe(true);
  });

  it("is refused when the club switched it off or books through GoBook", async () => {
    expect((await signIn("456", "9876", "gb")).ok).toBe(false);
    await sql`update clubs set court_qr_booking_enabled = false where id = ${club}`;
    expect((await signIn("456", "9876")).ok).toBe(false);
    expect((await sql`select court_qr_booking_state('disp') as r`)[0].r.enabled).toBe(false);
  });

  it("gives a booking-only session that ends on log out and cannot be read directly", async () => {
    const r = await signIn("456", "9876");
    const found = (await sql`select court_qr_booking_search(${r.token}, 'an') as r`)[0].r;
    expect(found.map((m: any) => m.display_name)).toEqual(["Anna", "Dan"]);
    expect(Object.keys(found[0]).sort()).toEqual(["display_name", "id"]);
    await sql`select court_qr_booking_sign_out(${r.token})`;
    await expect(sql`select court_qr_booking_search(${r.token}, 'an')`).rejects.toThrow(/sign in again/);
    await expect(sql`select court_qr_booking_search(${id(99)}, 'an')`).rejects.toThrow(/sign in again/);
    const grants = await sql`select has_table_privilege('anon','court_qr_booking_sessions','select') as a, has_table_privilege('authenticated','court_qr_booking_attempts','select') as b`;
    expect(grants[0]).toEqual({ a: false, b: false });
  });

  it("does not book for a member whose SquashHub login is not activated", async () => {
    const r = await signIn("789", "0000");
    expect(r.ok).toBe(true);
    expect(r.hasLogin).toBe(false);
    await expect(sql`select court_qr_booking_book(${r.token}, 1, current_date, '18:00')`).rejects.toThrow(/not activated/);
  });
});
