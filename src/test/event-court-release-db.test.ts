import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";
const suite = process.env.EVENT_COURT_RELEASE_TEST_PORT ? describe : describe.skip;
suite("one-date event court release (isolated PostgreSQL)", () => {
 const sql = postgres({host:"127.0.0.1", port:Number(process.env.EVENT_COURT_RELEASE_TEST_PORT),username:"lovable",database:"postgres",max:1,onnotice:()=>{}});
 const organiser="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", stranger="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
 const club="11111111-1111-1111-1111-111111111111", event="22222222-2222-2222-2222-222222222222", day="33333333-3333-3333-3333-333333333333", later="44444444-4444-4444-4444-444444444444";
 const booking="55555555-5555-5555-5555-555555555555", other="66666666-6666-6666-6666-666666666666", next="77777777-7777-7777-7777-777777777777";
 beforeAll(async()=>{
  await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  CREATE FUNCTION is_club_admin(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
  CREATE FUNCTION is_platform_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
  CREATE TABLE club_events(id uuid PRIMARY KEY,club_id uuid,created_by uuid,title text,start_time time,end_time time);
  CREATE TABLE club_event_instances(id uuid PRIMARY KEY,event_id uuid,instance_date date,status text);
  CREATE TABLE courts(id integer PRIMARY KEY,club_id uuid,name text);
  CREATE TABLE bookings(id uuid PRIMARY KEY,club_id uuid,event_id uuid,court_id integer,date date,start_time time,end_time time,status text);
  CREATE TABLE light_sessions(booking_id uuid,status text);
  CREATE TABLE audit_events(id uuid DEFAULT gen_random_uuid(),created_at timestamptz DEFAULT clock_timestamp(),club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,before_data jsonb,after_data jsonb);`);
  await sql.unsafe(readFileSync("drizzle/migrations/0767_event_occurrence_court_release.sql","utf8"));
  await sql.unsafe(readFileSync("drizzle/migrations/0768_event_release_courts_alias_fix.sql","utf8"));
  await sql.unsafe(readFileSync("drizzle/migrations/0769_event_restore_released_court.sql","utf8"));
 });
 beforeEach(async()=>{
  await sql.unsafe("TRUNCATE bookings,club_event_instances,club_events,courts,light_sessions,audit_events");
  await sql`SELECT set_config('request.jwt.claim.sub',${organiser},false)`;
  await sql`INSERT INTO club_events VALUES(${event},${club},${organiser},'Test social','17:00','18:00')`;
  await sql`INSERT INTO courts VALUES(1,${club},'Court 1'),(2,${club},'Court 2')`;
  await sql`INSERT INTO club_event_instances(id,event_id,instance_date,status) VALUES(${day},${event},current_date+1,'scheduled'),(${later},${event},current_date+8,'scheduled')`;
  await sql`INSERT INTO bookings VALUES(${booking},${club},${event},1,current_date+1,'17:00','18:00','active'),(${other},${club},${event},2,current_date+1,'17:00','18:00','active'),(${next},${club},${event},1,current_date+8,'17:00','18:00','active')`;
 });
 afterAll(()=>sql.end());
 it("releases only the chosen court and day, retaining the other court and next week",async()=>{
  const [r]=await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[]) as n`; expect(r.n).toBe(1);
  expect((await sql`select status from bookings where id=${booking}`)[0].status).toBe('cancelled');
  expect((await sql`select status from bookings where id in (${other},${next})`).every(r=>r.status==='active')).toBe(true);
  expect((await sql`select released_court_ids from club_event_instances where id=${day}`)[0].released_court_ids).toEqual([1]);
  expect((await sql`select count(*)::int as n from audit_events`)[0].n).toBe(1);
  await expect(sql`update bookings set status='active' where id=${booking}`).rejects.toThrow('released');
 });
 it("denies another member release and private options",async()=>{
  await sql`SELECT set_config('request.jwt.claim.sub',${stranger},false)`;
  await expect(sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`).rejects.toThrow('Not allowed');
  await expect(sql`select event_court_release_options(${event})`).rejects.toThrow('Not allowed');
 });
 it("allows one minute before start but denies after start",async()=>{
  await sql`update club_event_instances set instance_date=(now() at time zone 'Africa/Johannesburg')::date where id=${day}`;
  await sql`update bookings set date=(now() at time zone 'Africa/Johannesburg')::date,start_time=((now()+interval '1 minute') at time zone 'Africa/Johannesburg')::time where id=${booking}`;
  expect((await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[]) as n`)[0].n).toBe(1);
  await sql`update bookings set date=(now() at time zone 'Africa/Johannesburg')::date,start_time=((now()-interval '1 second') at time zone 'Africa/Johannesburg')::time where id=${other}`;
  await expect(sql`select event_release_courts(${day},ARRAY[${other}]::uuid[])`).rejects.toThrow('before');
 });
 it("rejects mixed dates atomically without releasing the valid booking",async()=>{
  await expect(sql`select event_release_courts(${day},ARRAY[${booking},${next}]::uuid[])`).rejects.toThrow('changed');
  expect((await sql`select status from bookings where id=${booking}`)[0].status).toBe('active');
 });
 it("denies running lights and stale repeated requests",async()=>{
  await sql`insert into light_sessions values(${booking},'active')`;
  await expect(sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`).rejects.toThrow('lights running');
  await sql`delete from light_sessions`;
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  await expect(sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`).rejects.toThrow('changed');
 });
 it("does not allow partial release of a multi-slot court window",async()=>{
  const extra='88888888-8888-8888-8888-888888888888';
  await sql`insert into bookings values(${extra},${club},${event},1,current_date+1,'18:00','19:00','active')`;
  await expect(sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`).rejects.toThrow('all slots');
  expect((await sql`select event_release_courts(${day},ARRAY[${booking},${extra}]::uuid[]) as n`)[0].n).toBe(2);
 });
 it("shows and restores a released court on only that date, then permits release again",async()=>{
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  const [options]=await sql`select event_court_release_options(${event}) as dates`;
  expect(options.dates.find((d: any)=>d.id===day).released_courts).toEqual([{court_id:1,court_name:'Court 1'}]);
  expect((await sql`select event_restore_court(${day},1) as n`)[0].n).toBe(1);
  expect((await sql`select status from bookings where id=${booking}`)[0].status).toBe('active');
  expect((await sql`select released_court_ids from club_event_instances where id=${day}`)[0].released_court_ids).toEqual([]);
  expect((await sql`select status from bookings where id=${next}`)[0].status).toBe('active');
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('not released');
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
 });
 it("refuses another member, another date and a court never released",async()=>{
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  await sql`select set_config('request.jwt.claim.sub',${stranger},false)`;
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('Not allowed');
  await sql`select set_config('request.jwt.claim.sub',${organiser},false)`;
  await expect(sql`select event_restore_court(${later},1)`).rejects.toThrow('not released');
  await expect(sql`select event_restore_court(${day},2)`).rejects.toThrow('not released');
 });
 it("leaves the release intact when somebody else has booked the court",async()=>{
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  const occupied='99999999-9999-9999-9999-999999999999';
  await sql`insert into bookings values(${occupied},${club},null,1,current_date+1,'17:30','18:30','active')`;
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('already booked');
  expect((await sql`select status from bookings where id=${booking}`)[0].status).toBe('cancelled');
  expect((await sql`select released_court_ids from club_event_instances where id=${day}`)[0].released_court_ids).toEqual([1]);
 });
 it("allows adding one minute before start but refuses a started court",async()=>{
  await sql`update club_event_instances set instance_date=(now() at time zone 'Africa/Johannesburg')::date where id=${day}`;
  await sql`update bookings set date=(now() at time zone 'Africa/Johannesburg')::date,start_time=((now()+interval '1 minute') at time zone 'Africa/Johannesburg')::time where id=${booking}`;
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  expect((await sql`select event_restore_court(${day},1) as n`)[0].n).toBe(1);
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  await sql`update bookings set start_time=((now()-interval '1 second') at time zone 'Africa/Johannesburg')::time where id=${booking}`;
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('before');
 });
 it("refuses running lights or a missing original booking",async()=>{
  await sql`select event_release_courts(${day},ARRAY[${booking}]::uuid[])`;
  await sql`insert into light_sessions values(${booking},'active')`;
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('lights running');
  await sql`delete from light_sessions`;
  await sql`delete from bookings where id=${booking}`;
  await expect(sql`select event_restore_court(${day},1)`).rejects.toThrow('could not be found');
 });
});
