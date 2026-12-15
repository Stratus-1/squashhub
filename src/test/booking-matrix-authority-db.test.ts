import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { lightSessionCharges } from "../../supabase/functions/court-lights/light-fees";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.BOOKING_MATRIX_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const premium = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const scholar = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const temporary = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const category = (member: string) => member;
const functionSql = (file: string, name: string) => {
  const source = readFileSync(`drizzle/migrations/${file}.sql`, "utf8");
  const match = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`));
  if (!match) throw new Error(`Missing installed function ${name}`);
  return match[0];
};
suite("booking matrix installed SQL authority (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });
  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
      CREATE TABLE clubs(id uuid PRIMARY KEY, external_booking_provider text, uses_gobook boolean DEFAULT false,
        max_bookings_per_day int DEFAULT 3,max_peak_bookings_per_day int DEFAULT 1,peak_limit_off_same_day boolean DEFAULT false,
        booking_limit_off_same_day boolean DEFAULT false,
        booking_days_ahead int DEFAULT 7,block_back_to_back_bookings boolean DEFAULT false,peak_late_cancel_fee numeric DEFAULT 50,
        peak_no_show_fee numeric DEFAULT 50,min_booking_balance numeric DEFAULT 25,allow_solo_bookings boolean DEFAULT true,
        require_visitor_for_member_booking boolean DEFAULT false,peak_cancel_restrict_enabled boolean DEFAULT true,
        peak_penalties_enabled boolean DEFAULT true,peak_late_cancel_allowed boolean DEFAULT true,light_fee_per_hour numeric DEFAULT 42);
      CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,fee_category_id uuid);
      CREATE TABLE club_booking_category_rules(id uuid DEFAULT gen_random_uuid(),club_id uuid,fee_category_id uuid,
        book_allowed boolean,peak_allowed boolean,max_per_day int,max_peak_per_day int,peak_limit_off_same_day boolean,booking_limit_off_same_day boolean,advance_days int,
        back_to_back_blocked boolean,late_cancel_mode text,late_cancel_penalty numeric,no_show_penalty numeric,
        min_booking_balance numeric,min_booking_balance_disabled boolean,allow_solo_bookings boolean,
        peak_light_fee_per_hour numeric,normal_light_fee_per_hour numeric);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,club_member_id uuid,opponent_member_id uuid,
        user_id uuid,opponent_id uuid,booked_by_member_id uuid,date date,start_time time,end_time time,status text DEFAULT 'active',
        source text DEFAULT 'squashhub',guest_name text,external_id text,booking_type text DEFAULT 'match');
      CREATE FUNCTION club_peak_window(clubs,date) RETURNS TABLE(peak_start time,peak_end time) LANGUAGE sql AS $$SELECT '16:00'::time,'19:00'::time$$;
      CREATE FUNCTION _booking_rule_user(uuid,uuid) RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
      CREATE FUNCTION is_club_admin_or_permitted(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;`);
    for (const [file, name] of [
      ["0702_booking_rules_per_membership_type", "_booking_category_rule"],
      ["0715_normal_hours_same_day_booking_limit", "_club_booking_rules"],
      ["0702_booking_rules_per_membership_type", "enforce_peak_booking_cap"],
      ["0705_category_balance_and_solo_booking_rules", "enforce_solo_booking_rule"],
      ["0703_light_fees_per_membership_type", "booking_light_fee_per_hour"],
    ]) await sql.unsafe(functionSql(file, name));
    await sql.unsafe(`CREATE TRIGGER peak BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION enforce_peak_booking_cap();
      CREATE TRIGGER solo BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION enforce_solo_booking_rule();`);
  });
  beforeEach(async () => {
    await sql.unsafe("TRUNCATE bookings,clubs,club_members,club_booking_category_rules");
    await sql`insert into clubs(id) values(${club})`;
    for (const member of [premium,scholar,temporary]) await sql`insert into club_members values(${member},${club},${category(member)})`;
  });
  afterAll(async () => { await sql.end(); });
  const book = async (member: string, start: string, opponent: string | null = null, days = 0) =>
    (await sql`insert into bookings(club_id,club_member_id,opponent_member_id,date,start_time,end_time)
      values(${club},${member},${opponent},(now() at time zone 'Africa/Johannesburg')::date + ${days}::int,${start}::time,${start}::time + interval '45 minutes') returning id`)[0].id;
  const resolve = async (member: string) => (await sql`select (public._club_booking_rules(c,${member})).* from clubs c where c.id=${club}`)[0];
  it("only Premium can make several peak bookings today; the exception does not apply tomorrow", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,peak_limit_off_same_day) values(${club},${premium},true)`;
    await book(premium,"16:00"); await book(premium,"17:00");
    await book(scholar,"16:00"); await expect(book(scholar,"17:00")).rejects.toThrow("Peak-hour booking limit reached");
    await book(premium,"16:00",null,1); await expect(book(premium,"17:00",null,1)).rejects.toThrow("Peak-hour booking limit reached");
  });
  it("normal-hours same-day exception resolves per member without changing the peak exception", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,booking_limit_off_same_day) values(${club},${premium},true)`;
    expect(await resolve(premium)).toMatchObject({booking_limit_off_same_day:true,peak_limit_off_same_day:false});
    expect(await resolve(scholar)).toMatchObject({booking_limit_off_same_day:false,peak_limit_off_same_day:false});
    await sql`update clubs set booking_limit_off_same_day=true where id=${club}`;
    expect(await resolve(scholar)).toMatchObject({booking_limit_off_same_day:true});
  });
  it("Scholar cannot make a peak booking but may play as Premium's opponent and book off-peak", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,peak_allowed) values(${club},${scholar},false)`;
    await expect(book(scholar,"16:00")).rejects.toThrow("can't book a court in peak time");
    await book(premium,"16:00",scholar); await book(scholar,"10:00");
    expect((await sql`select count(*)::int n from bookings`)[0].n).toBe(2);
  });
  it("solo choices are enforced for both peak and normal hours", async () => {
    await sql`update clubs set require_visitor_for_member_booking=true where id=${club}`;
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,allow_solo_bookings) values(${club},${temporary},true),(${club},${scholar},false)`;
    await expect(book(scholar,"10:00")).rejects.toThrow("does not allow solo bookings");
    await expect(book(scholar,"16:00")).rejects.toThrow("does not allow solo bookings");
    await book(temporary,"10:00"); await book(temporary,"16:00");
    expect((await resolve(temporary)).require_visitor_for_member_booking).toBe(false);
  });
  it("different minimum balances and penalties resolve from the same category without changing other members", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,min_booking_balance,late_cancel_penalty,no_show_penalty,late_cancel_mode)
      values(${club},${scholar},100,20,20,'not_allowed')`;
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,min_booking_balance_disabled,no_show_penalty) values(${club},${temporary},true,0)`;
    expect(await resolve(scholar)).toMatchObject({min_booking_balance:"100",peak_late_cancel_fee:"20",peak_no_show_fee:"20",peak_late_cancel_allowed:false});
    expect(await resolve(temporary)).toMatchObject({min_booking_balance:null,peak_no_show_fee:"0"});
    expect(await resolve(premium)).toMatchObject({min_booking_balance:"25",peak_no_show_fee:"50"});
  });
  it("light-rate lookup resolves each player separately for peak and normal games", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,peak_light_fee_per_hour,normal_light_fee_per_hour)
      values(${club},${premium},40,30),(${club},${temporary},10,20)`;
    for (const [start,expected] of [["16:00",{booker:15,opponent:3.75,total:18.75}],["10:00",{booker:11.25,opponent:7.5,total:18.75}]] as const) {
      const booking=await book(premium,start,temporary);
      const rates=(await sql`select booking_light_fee_per_hour(${booking},${premium}) booker,booking_light_fee_per_hour(${booking},${temporary}) opponent`)[0];
      expect(lightSessionCharges({durationMinutes:45,bookerFeePerHour:Number(rates.booker),opponentFeePerHour:Number(rates.opponent),feeSplit:"shared",hasOpponent:true})).toEqual(expected);
    }
  });
  it("GoBook ignores category overrides and club boundaries cannot leak rules", async () => {
    await sql`insert into club_booking_category_rules(club_id,fee_category_id,max_peak_per_day,min_booking_balance) values(${club},${scholar},5,100)`;
    await sql`update clubs set uses_gobook=true where id=${club}`;
    expect(await resolve(scholar)).toMatchObject({max_peak_bookings_per_day:1,min_booking_balance:"25"});
    await sql`update clubs set uses_gobook=false where id=${club}`;
    const other="dddddddd-dddd-dddd-dddd-dddddddddddd";
    await sql`insert into clubs(id,min_booking_balance) values(${other},7)`;
    expect((await sql`select (public._club_booking_rules(c,${scholar})).min_booking_balance balance from clubs c where c.id=${other}`)[0].balance).toBe("7");
  });
});
