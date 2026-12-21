import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, it, expect } from "vitest";

// Only the runner's disposable Unix socket is permitted. Never use hosted credentials.
const socket = process.env.BOOKING_HOURS_TEST_SOCKET;
const suite = socket?.startsWith("/tmp/booking-hours.") ? describe : describe.skip;
const read = (p: string) => readFileSync(p, "utf8");
const source = (tag: string) => read(`drizzle/migrations/${tag}.sql`);
const staged = read("docs/sql/booking_hours_no_midnight_wrap.sql");
const extract = (tag: string, name: string) => {
  const m = source(tag).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-zA-Z_]*\\$)[\\s\\S]*?\\1;`));
  if (!m) throw new Error(`Missing ${name} in ${tag}`);
  return m[0];
};
const club = "00000000-0000-0000-0000-000000000001";
const member = "00000000-0000-0000-0000-000000000011";
const other = "00000000-0000-0000-0000-000000000012";
const category = "00000000-0000-0000-0000-000000000041";
const availabilitySig = "public.mobile_booking_availability(text,uuid,uuid,date)";
const readySig = "public.mobile_booking_assert_ready(text,uuid,uuid,integer,date,time,integer,uuid,uuid,text)";
type Tx = postgres.TransactionSql;
type Slot = {startTime: string; available: boolean; reason: string | null};

async function withDb(check: (tx: Tx) => Promise<void>, apply = true, freeze = true) {
  const sql = postgres({host: socket, port: Number(process.env.BOOKING_HOURS_TEST_PORT), username:"lovable", database:"postgres", max:1, onnotice:()=>{}});
  try {
    await sql.begin(async tx => {
      await tx.unsafe(read("supabase/tests/mobile-booking-permissions/stubs.sql"));
      await tx.unsafe(`ALTER TABLE clubs ADD external_booking_provider text, ADD uses_gobook boolean DEFAULT false,
        ADD lights_integration_enabled boolean DEFAULT true, ADD light_fee_per_hour numeric DEFAULT 42,
        ADD peak_limit_off_same_day boolean DEFAULT false, ADD booking_limit_off_same_day boolean DEFAULT false,
        ADD booking_days_ahead int DEFAULT 7, ADD peak_late_cancel_fee numeric, ADD peak_no_show_fee numeric,
        ADD min_booking_balance numeric, ADD peak_cancel_restrict_enabled boolean, ADD peak_late_cancel_allowed boolean,
        ADD allow_simultaneous_court_bookings boolean DEFAULT false, ADD gobook_api_enabled boolean DEFAULT false;
      ALTER TABLE club_members ADD fee_category_id uuid;
      ALTER TABLE bookings ADD user_id uuid, ADD opponent_id uuid, ADD is_friendly boolean, ADD lights_requested boolean,
        ADD light_fee_split text, ADD gobook_sync_status text, ADD gobook_sync_next_at timestamptz;
      CREATE TABLE club_booking_category_rules(id uuid DEFAULT gen_random_uuid(),club_id uuid,fee_category_id uuid,
        book_allowed boolean,peak_allowed boolean,max_per_day int,max_peak_per_day int,peak_limit_off_same_day boolean,
        booking_limit_off_same_day boolean,advance_days int,back_to_back_blocked boolean,late_cancel_mode text,
        late_cancel_penalty numeric,no_show_penalty numeric,min_booking_balance numeric,min_booking_balance_disabled boolean,
        allow_solo_bookings boolean,peak_light_fee_per_hour numeric,normal_light_fee_per_hour numeric);
      CREATE TABLE maintenance(club_id uuid,note text);
      CREATE FUNCTION club_booking_maintenance(uuid) RETURNS text LANGUAGE sql AS $$SELECT note FROM maintenance WHERE club_id=$1$$;
      CREATE FUNCTION mobile_booking_row_payload(bookings) RETURNS jsonb LANGUAGE sql AS $$SELECT to_jsonb($1)$$;`);
      await tx.unsafe(extract("0702_booking_rules_per_membership_type","_booking_category_rule"));
      await tx.unsafe(extract("0715_normal_hours_same_day_booking_limit","_club_booking_rules"));
      await tx.unsafe(extract("0702_booking_rules_per_membership_type","mobile_booking_assert_ready"));
      await tx.unsafe(extract("0702_booking_rules_per_membership_type","mobile_booking_availability"));
      // Replay only the two existing RPC patches, not unrelated context/table changes.
      const capPatch = source("0715_normal_hours_same_day_booking_limit");
      await tx.unsafe(capPatch.slice(capPatch.indexOf("DO $migrate$"),capPatch.indexOf("  SELECT pg_catalog.pg_get_functiondef('public.mobile_player_club_context")) + "END $migrate$;");
      for (const tag of ["0718_mobile_availability_slot_light_fee","0738_mobile_booking_started_slot_bookable","0739_mobile_booking_started_slot_compare_fix"]) await tx.unsafe(source(tag));
      await tx.unsafe(extract("0713_gobook_unsynced_booking_retry","mobile_booking_create"));
      await tx.unsafe(`REVOKE ALL ON FUNCTION ${availabilitySig},${readySig} FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION ${availabilitySig},${readySig} TO anon,authenticated,service_role;
        INSERT INTO clubs(id,booking_slot_minutes,booking_open_time,booking_last_slot_time,max_bookings_per_day,max_peak_bookings_per_day,block_back_to_back_bookings)
          VALUES('${club}',60,'05:00','23:00',20,20,false);
        INSERT INTO club_members(id,club_id,user_id) VALUES('${member}','${club}','00000000-0000-0000-0000-000000000021'),('${other}','${club}','00000000-0000-0000-0000-000000000022');
        INSERT INTO courts(id,club_id) VALUES(1,'${club}'),(2,'${club}');`);
      if (apply) await tx.unsafe(staged);
      if (freeze) await setClock(tx,"2026-12-21 12:00:00+02");
      await check(tx);
      throw new Error("ROLLBACK_TEST");
    }).catch(e=>{if(e.message!=="ROLLBACK_TEST") throw e;});
  } finally {await sql.end();}
}
// Fixture-only clock substitution, after source/metadata verification. No clock in proposed SQL.
async function setClock(tx: Tx, time: string) {
  await tx.unsafe(`CREATE OR REPLACE FUNCTION public.booking_test_now() RETURNS timestamptz LANGUAGE sql STABLE AS $$SELECT current_setting('test.booking_clock')::timestamptz$$;`);
  await tx`SELECT set_config('test.booking_clock',${time},true)`;
  for (const sig of [availabilitySig,readySig]) {
    const [r] = await tx`SELECT pg_get_functiondef(${sig}::regprocedure) d`;
    await tx.unsafe(r.d.replace(/\bnow\(\)/g,"public.booking_test_now()"));
  }
}
async function slots(tx: Tx, date = "2026-12-22"): Promise<Slot[]> {
  const [r] = await tx`SELECT mobile_booking_availability('test-only',${club},${member},${date}::date) r`;
  expect(r.r.policy).toMatchObject({openingTime:"05:00:00",lastSlotTime:"23:00:00",slotMinutes:60});
  return r.r.courts.find((c: {courtId: number})=>c.courtId===2).slots;
}
async function ready(tx: Tx, start: string, duration = 60, date = "2026-12-22", secret = "test-only", c = club) {
  return (await tx`SELECT mobile_booking_assert_ready(${secret},${c},${member},2,${date}::date,${start}::time,${duration},NULL,NULL,NULL) r`)[0].r;
}
async function refused(tx: Tx, action:()=>Promise<unknown>, message: string) {
  await tx.unsafe("SAVEPOINT refusal");
  await expect(action()).rejects.toThrow(message);
  await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
}
async function metadata(tx: Tx) {
  return tx`SELECT proname,md5(pg_get_functiondef(oid)) hash,pg_get_functiondef(oid) definition,
    proacl::text,proowner,prosecdef,proconfig,provolatile,prorettype FROM pg_proc
    WHERE oid IN (${availabilitySig}::regprocedure,${readySig}::regprocedure) ORDER BY proname`;
}

suite("Booking hours without midnight wrap (isolated PostgreSQL)",()=>{
  it("reconstructs the exact live/main RPC sources and reproduces the Gordons Bay failure",async()=>withDb(async tx=>{
    const before = await metadata(tx);
    expect(before.map(r=>r.hash)).toEqual(["09e2670c49e8e09047c7bbfd8beb1410","df8ea66da04361d23b5386599ef6312b"]);
    await setClock(tx,"2026-12-21 12:00:00+02");
    const s=await slots(tx);
    expect(s.filter(x=>x.reason==="Outside booking hours").map(x=>x.startTime)).toEqual(Array.from({length:18},(_,i)=>`${String(i+5).padStart(2,"0")}:00`));
    expect(s.find(x=>x.startTime==="23:00")).toMatchObject({available:true,reason:null});
    await refused(tx,()=>ready(tx,"05:00"),"outside the club booking hours");
  },false,false));

  for (const date of ["2026-12-22","2026-12-23"]) it(`returns and validates every 60-minute start 05:00–23:00 on ${date}`,async()=>withDb(async tx=>{
    const s=await slots(tx,date);
    expect(s).toHaveLength(19);
    expect(s.every(x=>x.available && x.reason===null)).toBe(true);
    for(const x of s) expect(await ready(tx,x.startTime,60,date)).toHaveProperty("endTime");
    expect((await ready(tx,"23:00",60,date)).endTime).toBe("00:00:00"); // existing wire representation unchanged
  }));

  for(const [duration,open,last,lastGrid,end] of [[30,"05:00","22:00","22:00","22:30:00"],[40,"05:00","22:20","22:20","23:00:00"],[45,"05:00","22:15","22:15","23:00:00"],[60,"05:00","21:00","21:00","22:00:00"],[30,"05:00","23:30","23:30","00:00:00"],[40,"05:00","23:00","23:00","23:40:00"]] as const) {
    it(`keeps ${duration}-minute grid and last-start ${last} semantics`,async()=>withDb(async tx=>{
      await tx`UPDATE clubs SET booking_slot_minutes=${duration},booking_open_time=${open}::time,booking_last_slot_time=${last}::time`;
      const [a]=await tx`SELECT mobile_booking_availability('test-only',${club},${member},'2026-12-22') r`;
      const s:Slot[]=a.r.courts[0].slots;
      expect(s[0].startTime).toBe(open); expect(s.at(-1)?.startTime).toBe(lastGrid);
      expect(s.every(x=>x.available)).toBe(true);
      expect((await ready(tx,lastGrid,duration)).endTime).toBe(end);
      const nextMinutes=Number(lastGrid.slice(0,2))*60+Number(lastGrid.slice(3))+duration;
      if(nextMinutes<1440) await refused(tx,()=>ready(tx,`${String(Math.floor(nextMinutes/60)).padStart(2,"0")}:${String(nextMinutes%60).padStart(2,"0")}`,duration),"outside the club booking hours");
      await refused(tx,()=>ready(tx,"04:00",duration),duration===40 || duration===45 ? "booking grid" : "outside the club booking hours");
      await refused(tx,()=>ready(tx,"05:01",duration),"booking grid");
      await refused(tx,()=>ready(tx,"05:00",duration===60?30:60),"minute slots");
    }));
  }

  it("preserves started-but-not-ended slots, excludes ended slots and past dates",async()=>withDb(async tx=>{
    await setClock(tx,"2026-12-22 10:30:00+02");
    const s=await slots(tx);
    expect(s.find(x=>x.startTime==="09:00")).toMatchObject({available:false,reason:"Outside booking hours"});
    expect(s.find(x=>x.startTime==="10:00")).toMatchObject({available:true});
    await refused(tx,()=>ready(tx,"09:00"),"Cannot book a past time");
    await ready(tx,"10:00");
    await setClock(tx,"2026-12-22 11:00:00+02");
    await refused(tx,()=>ready(tx,"10:00"),"Cannot book a past time");
    expect((await slots(tx)).find(x=>x.startTime==="10:00")?.available).toBe(false);
    await refused(tx,()=>ready(tx,"23:00",60,"2026-12-21"),"Cannot book a past date");
  }));

  it("does not treat the final midnight-ending slot as already ended today",async()=>withDb(async tx=>{
    await setClock(tx,"2026-12-22 23:30:00+02");
    expect((await slots(tx)).find(x=>x.startTime==="23:00")).toMatchObject({available:true,reason:null});
    await ready(tx,"23:00");
  }));

  it("keeps secret, membership, suspension, maintenance, balance and collision guards",async()=>withDb(async tx=>{
    await refused(tx,()=>ready(tx,"10:00",60,"2026-12-22","wrong"),"Unauthorized");
    await refused(tx,()=>ready(tx,"10:00",60,"2026-12-22","test-only",other),"Member does not belong");
    await tx`UPDATE club_members SET status='suspended' WHERE id=${member}`;
    await refused(tx,()=>ready(tx,"10:00"),"cannot book courts");
    await tx`UPDATE club_members SET status='active' WHERE id=${member}`;
    await tx`INSERT INTO maintenance VALUES(${club},'Floor sanding')`;
    expect((await slots(tx)).every(s=>s.reason?.includes("Floor sanding"))).toBe(true);
    await refused(tx,()=>ready(tx,"10:00"),"Floor sanding");
    await tx.unsafe("TRUNCATE maintenance; SELECT set_config('test.balance_allowed','false',true)");
    await refused(tx,()=>ready(tx,"10:00"),"below the minimum");
    await tx.unsafe("SELECT set_config('test.balance_allowed','true',true)");
    await tx`INSERT INTO bookings(club_id,court_id,date,start_time,end_time,club_member_id) VALUES(${club},2,'2026-12-22','10:00','11:00',${other})`;
    expect((await slots(tx)).find(x=>x.startTime==="10:00")).toMatchObject({available:false,reason:"Court already booked"});
    await refused(tx,()=>ready(tx,"10:00"),"already booked");
  }));

  it("retains effective member-category limits and configured same-day exceptions",async()=>withDb(async tx=>{
    await tx`UPDATE club_members SET fee_category_id=${category} WHERE id=${member}`;
    await tx`INSERT INTO club_booking_category_rules(club_id,fee_category_id,max_per_day) VALUES(${club},${category},1)`;
    await tx`INSERT INTO bookings(club_id,court_id,date,start_time,end_time,club_member_id) VALUES(${club},1,'2026-12-22','08:00','09:00',${member})`;
    expect((await slots(tx)).find(x=>x.startTime==="10:00")?.reason).toBe("Daily limit reached");
    await refused(tx,()=>ready(tx,"10:00"),"Daily booking limit");
    await tx`UPDATE club_booking_category_rules SET booking_limit_off_same_day=true`;
    await setClock(tx,"2026-12-22 10:30:00+02");
    await ready(tx,"10:00"); expect((await slots(tx)).find(x=>x.startTime==="10:00")?.available).toBe(true);
  }));

  it("the existing creation RPC now accepts a previously rejected ordinary slot",async()=>withDb(async tx=>{
    const [r]=await tx`SELECT mobile_booking_create('test-only',${club},${member},2,'2026-12-22','05:00',60) r`;
    expect(r.r.status).toBe("created");
    expect((await tx`SELECT start_time,end_time FROM bookings`)[0]).toMatchObject({start_time:"05:00:00",end_time:"06:00:00"});
  }));

  it("changes only three expressions and preserves RPC identity, grants, owner and configuration",async()=>withDb(async tx=>{
    const before=await metadata(tx);
    await tx.unsafe(staged);
    const after=await metadata(tx);
    for(let i=0;i<2;i++) {
      const {definition:oldDef,hash:oldHash,...oldMeta}=before[i];
      const {definition:newDef,hash:newHash,...newMeta}=after[i];
      expect(newMeta).toEqual(oldMeta); expect(newHash).not.toBe(oldHash);
      expect(newDef.includes("lightFeePerHour")).toBe(oldDef.includes("lightFeePerHour"));
    }
    const oldAvail=before[1].definition;
    expect(after[1].definition).toBe(oldAvail.replace("slot.t + make_interval(mins => v_step) > v_last + make_interval(mins => v_step)","slot.t::interval + make_interval(mins => v_step) > v_last::interval + make_interval(mins => v_step)"));
    expect(after[0].definition).toBe(before[0].definition
      .replace("v_end_time > COALESCE(v_club.booking_last_slot_time, time '22:00') + (v_slot_minutes::text || ' minutes')::interval",
        "p_date + p_start_time + make_interval(mins => p_duration_minutes) > p_date + COALESCE(v_club.booking_last_slot_time, time '22:00') + make_interval(mins => v_slot_minutes)")
      .replace("v_end_time > p_start_time AND v_end_time <= (now() AT TIME ZONE 'Africa/Johannesburg')::time",
        "p_date + p_start_time + make_interval(mins => p_duration_minutes) <= (now() AT TIME ZONE 'Africa/Johannesburg')"));
    expect(staged).not.toMatch(/CREATE TABLE|ALTER TABLE|INSERT INTO|UPDATE public\.|DELETE FROM|GRANT |REVOKE /i);
    await refused(tx,()=>tx.unsafe(staged),"expected unique anchor");
  },false,false));

  it("refuses drift in the second RPC before changing the first RPC",async()=>withDb(async tx=>{
    const before=await metadata(tx);
    await tx.unsafe(before[0].definition.replace("v_end_time > p_start_time AND v_end_time <=","v_end_time > p_start_time AND v_end_time <"));
    const drifted=await metadata(tx);
    await refused(tx,()=>tx.unsafe(staged),"expected unique anchor 3");
    expect(await metadata(tx)).toEqual(drifted);
  },false,false));
});
