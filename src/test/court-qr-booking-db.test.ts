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
      CREATE TABLE clubs(id uuid PRIMARY KEY,currency_code text DEFAULT 'ZAR',name text,uses_gobook boolean,external_booking_provider text,booking_days_ahead integer,booking_slot_minutes integer);
      CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,user_id uuid,name text,phone text,club_member_number text,status text,role text);
      CREATE TABLE court_display_tokens(token text,club_id uuid,revoked_at timestamptz);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,court_id integer,user_id uuid,club_member_id uuid,booked_by_member_id uuid,date date,start_time time,end_time time,opponent_id uuid,opponent_member_id uuid,guest_name text,is_friendly boolean,lights_requested boolean,light_fee_split text,source text,status text,gobook_sync_status text,gobook_sync_next_at timestamptz,
        CHECK(user_id IS NOT NULL OR source <> 'squashhub' OR (club_member_id IS NOT NULL AND booked_by_member_id IS NOT NULL)));
      ALTER TABLE clubs ADD COLUMN gobook_api_enabled boolean DEFAULT false;
      CREATE TABLE courts(id integer,club_id uuid,name text,is_external boolean);
      CREATE TABLE app_settings(key text,value text);
      INSERT INTO app_settings VALUES('squashhub_mobile_internal_secret',repeat('x',32));
      CREATE TABLE audit_events(club_id uuid,actor_user_id uuid,actor_label text,entity_type text,entity_id uuid,action text,reason text,after_data jsonb);
      CREATE TABLE test_account(member_id uuid PRIMARY KEY,owing numeric,allowed boolean,free boolean DEFAULT false);
      ALTER TABLE clubs ADD COLUMN min_booking_balance numeric DEFAULT 0;
      ALTER TABLE clubs ADD COLUMN allow_solo_bookings boolean DEFAULT true, ADD COLUMN require_visitor_for_member_booking boolean DEFAULT false;
      CREATE FUNCTION member_free_lights(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT COALESCE((SELECT free FROM test_account WHERE member_id=$1),false) $$;
      CREATE FUNCTION member_account_gate(uuid,numeric) RETURNS TABLE(member_id uuid,current_owing numeric,allowance numeric) LANGUAGE sql AS $$ SELECT member_id,owing,0::numeric FROM test_account WHERE member_id=$1 $$;
      CREATE FUNCTION mobile_booking_balance_gate(uuid,uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('allowed',allowed) FROM test_account WHERE member_id=$2 $$;
      CREATE FUNCTION mobile_booking_availability(text,uuid,uuid,date) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION mobile_booking_row_payload(bookings) RETURNS jsonb LANGUAGE sql AS $$ SELECT to_jsonb($1) $$;
      CREATE FUNCTION wake_booking_confirmation(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
      CREATE FUNCTION mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text) RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN
        IF $1 <> repeat('x',32) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
        IF NOT EXISTS(SELECT 1 FROM club_members WHERE id=$3 AND club_id=$2 AND status='active') THEN RAISE EXCEPTION 'Member not found'; END IF;
        IF NOT COALESCE((mobile_booking_balance_gate($2,$3)->>'allowed')::boolean, false) THEN RAISE EXCEPTION 'Please top up'; END IF;
        RETURN jsonb_build_object('memberUserId',(SELECT user_id FROM club_members WHERE id=$3),'endTime',($6+interval '30 minutes')::time);
      END $$;
      CREATE FUNCTION _club_booking_rules(c clubs, m uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT c $$;
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0733_court_qr_member_number_bookings.sql", "utf8"));
    await sql.unsafe(readFileSync("supabase/tests/court-qr-unregistered/create-baseline.sql", "utf8"));
    await sql.unsafe(readFileSync("supabase/tests/court-qr-unregistered/migration.sql", "utf8"));
    await sql.unsafe(readFileSync("supabase/tests/court-qr-unregistered/credit-not-required.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0782_court_qr_solo_and_shared_fees.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0835_court_qr_once_off_credit_grace.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0836_fix_court_qr_grace_gate_alias.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE bookings, audit_events, test_account, court_qr_booking_sessions, court_qr_booking_attempts, court_qr_booking_graces, court_display_tokens, club_members, clubs CASCADE;
      INSERT INTO clubs(id,name,uses_gobook,booking_days_ahead,court_qr_booking_enabled) VALUES('${club}','CSIR',false,7,true),('${gobookClub}','GoBook club',true,7,true);
      INSERT INTO court_display_tokens VALUES('disp','${club}',NULL),('gb','${gobookClub}',NULL);
      INSERT INTO club_members VALUES
        ('${anna}','${club}','${id(20)}','Anna','082 555 1234','CSIR123','active','member'),
        ('${ben}','${club}','${id(21)}','Ben','+27 83 111 9876','456','active','member'),
        ('${noLogin}','${club}',NULL,'Cara','0845550000','789','active','member'),
        ('${twinA}','${club}',NULL,'Dan','0845551111','A55','active','member'),
        ('${twinB}','${club}',NULL,'Eve','0845552222','B55','active','member'); INSERT INTO test_account VALUES('${noLogin}',-100,true),('${ben}',50,false);`);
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

  it("books for a verified unregistered member with credit using his own member identity", async () => {
    const r = await signIn("789", "0000");
    expect(r.ok).toBe(true);
    expect(r.hasLogin).toBe(false);
    const result = (await sql`select court_qr_booking_book(${r.token}, 1, (now() at time zone 'Africa/Johannesburg')::date, '18:00') as r`)[0].r;
    expect(result.ok).toBe(true);
    const b = (await sql`select * from bookings where id=${result.bookingId}`)[0];
    expect(b.user_id).toBeNull();
    expect(b.club_member_id).toBe(noLogin);
    expect(b.booked_by_member_id).toBe(noLogin);
    expect(b.source).toBe("squashhub");
    expect((await sql`select action from audit_events`)[0].action).toBe("court_qr_booking_made");
  });

  it("allows one warned low-credit QR booking, then refuses the next one", async () => {
    const r = await signIn("789", "0000");
    const day = (await sql`select court_qr_booking_day(${r.token}, (now() at time zone 'Africa/Johannesburg')::date) as r`)[0].r;
    expect(day.account).toMatchObject({balance:100,availableToSpend:100,bookingAllowed:true,currency:"ZAR",freeLights:false,creditRequired:true,graceAvailable:false,graceUsed:false});
    const b = await signIn("456", "9876");
    const low = (await sql`select court_qr_booking_day(${b.token}, (now() at time zone 'Africa/Johannesburg')::date) as r`)[0].r;
    expect(low.account.balance).toBe(-50);
    expect(low.account.bookingAllowed).toBe(false);
    expect(low.account.graceAvailable).toBe(true);
    expect(low.account.graceUsed).toBe(false);
    const first = (await sql`select court_qr_booking_book(${b.token}, 1, (now() at time zone 'Africa/Johannesburg')::date, '18:00') as r`)[0].r;
    expect(first.graceUsed).toBe(true);
    expect((await sql`select member_id, booking_id from court_qr_booking_graces`)[0]).toMatchObject({ member_id: ben, booking_id: first.bookingId });
    const after = (await sql`select court_qr_booking_day(${b.token}, (now() at time zone 'Africa/Johannesburg')::date) as r`)[0].r;
    expect(after.account.bookingAllowed).toBe(false);
    expect(after.account.graceAvailable).toBe(false);
    expect(after.account.graceUsed).toBe(true);
    await expect(sql`select court_qr_booking_book(${b.token}, 1, (now() at time zone 'Africa/Johannesburg')::date, '19:00')`).rejects.toThrow(/top up/);
    expect((await sql`select count(*)::int as n from court_qr_booking_graces`)[0].n).toBe(1);
    await expect(sql`select court_qr_booking_day(${id(99)}, current_date)`).rejects.toThrow(/sign in again/);
  });

  it("tells the member when he may book without credit: free court lights or no minimum for his type", async () => {
    const r = await signIn("789", "0000");
    const account = async () => (await sql`select court_qr_booking_day(${r.token}, (now() at time zone 'Africa/Johannesburg')::date) as r`)[0].r.account;
    expect(await account()).toMatchObject({ creditRequired: true, freeLights: false });
    await sql`update test_account set free=true where member_id=${noLogin}`;
    expect(await account()).toMatchObject({ creditRequired: false, freeLights: true });
    await sql`update test_account set free=false`;
    await sql`update clubs set min_booking_balance=null`;
    expect(await account()).toMatchObject({ creditRequired: false, freeLights: false });
  });

  it("still refuses suspended members and expired sessions", async () => {
    const r = await signIn("789", "0000");
    await sql`update club_members set status='suspended' where id=${noLogin}`;
    await expect(sql`select court_qr_booking_book(${r.token}, 1, current_date, '18:00')`).rejects.toThrow(/sign in again/);
    await sql`update club_members set status='active' where id=${noLogin}`;
    await sql`update court_qr_booking_sessions set expires_at=now()-interval '1 minute' where token=${r.token}`;
    await expect(sql`select court_qr_booking_book(${r.token}, 1, current_date, '18:00')`).rejects.toThrow(/sign in again/);
  });

  it("shares light fees by default with a partner and records the choice in the audit", async () => {
    const r = await signIn("789", "0000");
    const result = (await sql`select court_qr_booking_book(${r.token}, 1, (now() at time zone 'Africa/Johannesburg')::date, '18:00', ${anna}) as r`)[0].r;
    expect((await sql`select light_fee_split from bookings where id=${result.bookingId}`)[0].light_fee_split).toBe("split");
    expect((await sql`select after_data from audit_events`)[0].after_data.light_fee_split).toBe("split");
  });

  it("lets the booker pay instead and never shares a solo booking", async () => {
    const r = await signIn("789", "0000");
    for (const opponent of [anna, null]) {
      const result = (await sql`select court_qr_booking_book(${r.token}, 1, (now() at time zone 'Africa/Johannesburg')::date, '18:00', ${opponent}, ${opponent === null}) as r`)[0].r;
      expect((await sql`select light_fee_split from bookings where id=${result.bookingId}`)[0].light_fee_split).toBe("booker");
    }
  });

  it("reports the effective solo rule without changing club settings", async () => {
    const r = await signIn("789", "0000");
    const rule = async () => (await sql`select court_qr_booking_day(${r.token}, (now() at time zone 'Africa/Johannesburg')::date) as r`)[0].r.rules.soloAllowed;
    expect(await rule()).toBe(true);
    await sql`update clubs set allow_solo_bookings=false where id=${club}`;
    expect(await rule()).toBe(false);
    await sql`update clubs set allow_solo_bookings=true, require_visitor_for_member_booking=true where id=${club}`;
    expect(await rule()).toBe(false);
  });
});
