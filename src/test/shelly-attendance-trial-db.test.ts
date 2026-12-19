import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

// Explicit opt-in: synthetic local PostgreSQL only, never hosted data.
const socket = process.env.SHELLY_ATTENDANCE_TEST_SOCKET;
const trial = readFileSync('drizzle/migrations/0701_attendance_only_observation_trial.sql', 'utf8');
const originals = trial.slice(trial.indexOf('CREATE OR REPLACE FUNCTION public._booking_observation_enabled'));
const migration = readFileSync('drizzle/migrations/0755_shelly_open_ended_attendance_trial.sql', 'utf8');
const door = readFileSync('drizzle/migrations/0722_door_opening_feeds_attendance_trial.sql', 'utf8');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [club, other, user, member, partner, stranger, court, booking] = Array.from({ length: 8 }, (_, i) => id(i + 1));
const schema = `
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE TABLE clubs(id uuid PRIMARY KEY,shelly_integration_enabled boolean DEFAULT false,lights_integration_enabled boolean DEFAULT false,
 geo_latitude double precision,geo_longitude double precision,geo_radius_m integer DEFAULT 50,attendance_observation_started_at timestamptz,attendance_observation_until timestamptz);
 CREATE TABLE club_devices(club_id uuid,enabled boolean,provider text,category text,shelly_device_id text);
 CREATE TABLE courts(id uuid PRIMARY KEY,club_id uuid,name text,relay_device_id text);
 CREATE TABLE bookings(id uuid PRIMARY KEY,club_id uuid,court_id uuid,club_member_id uuid,opponent_member_id uuid,date date,start_time time,end_time time,status text,source text,booking_type text,event_id uuid);
 CREATE TABLE club_champs_matches(booking_id uuid);
 CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,user_id uuid,status text);
 CREATE TABLE booking_arrivals(club_id uuid,booking_id uuid,club_member_id uuid,user_id uuid,source text,distance_m integer,accuracy_m integer,recorded_by uuid);
 CREATE TABLE access_events(club_id uuid,club_member_id uuid,event_type text,raw jsonb);
 CREATE FUNCTION _booking_arrival_checked(bookings) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
 CREATE FUNCTION _geo_distance_m(double precision,double precision,double precision,double precision) RETURNS double precision LANGUAGE sql IMMUTABLE AS $$ SELECT sqrt(power($1-$3,2)+power($2-$4,2))*111000 $$;
 INSERT INTO clubs(id,geo_latitude,geo_longitude,attendance_observation_started_at) VALUES ('${club}',-25.75,28.27,now()-interval '1 minute'),('${other}',-25.75,28.27,NULL);
 INSERT INTO courts VALUES ('${court}','${club}','Court 1',NULL);
 INSERT INTO club_members VALUES ('${member}','${club}','${user}','active'),('${partner}','${club}','${id(9)}','active'),('${stranger}','${other}','${id(10)}','active');
 INSERT INTO bookings SELECT '${booking}','${club}','${court}','${member}','${partner}',n::date,(n+interval '15 minutes')::time,(n+interval '60 minutes')::time,'active','squashhub','match',NULL FROM (SELECT now() AT TIME ZONE 'Africa/Johannesburg' n) t;
`;
type Tx = postgres.TransactionSql;
async function withDb(check: (tx: Tx) => Promise<void>) {
 const sql = postgres({host:socket,port:55448,username:'nobody',database:'postgres',max:1,onnotice:()=>{}});
 try {
  await sql.begin(async tx => {
   await tx.unsafe(schema); await tx.unsafe(originals); await tx.unsafe(migration); await tx.unsafe(door);
   await tx.unsafe('CREATE TRIGGER test_door AFTER INSERT ON access_events FOR EACH ROW EXECUTE FUNCTION arrival_from_door_event()');
   await check(tx); throw new Error('SYNTHETIC_ROLLBACK');
  }).catch(e=>{if(e.message!=='SYNTHETIC_ROLLBACK')throw e;});
 } finally {await sql.end();}
}
const capable = async (tx: Tx) => (await tx`SELECT _club_shelly_attendance_capable(${club}::uuid) value`)[0].value;
const observed = async (tx: Tx) => (await tx`SELECT _booking_observation_enabled(b) value FROM bookings b WHERE id=${booking}`)[0].value;
const enableDoor = (tx: Tx) => tx`INSERT INTO club_devices VALUES (${club},true,'shelly','access','synthetic-door')`;
const signedIn = (tx: Tx, who = user) => tx`SELECT set_config('request.jwt.claim.sub',${who},true)`;
(socket ? describe : describe.skip)('Open-ended Shelly attendance trial (isolated PostgreSQL)',()=>{
 it('detects door-only clubs but excludes disabled, non-Shelly, gadgets and unconfigured devices',async()=>withDb(async tx=>{
  expect(await capable(tx)).toBe(false);
  await tx`INSERT INTO club_devices VALUES (${club},false,'shelly','access','x'),(${club},true,'sonoff','access','x'),(${club},true,'shelly','gadgets','x'),(${club},true,'shelly','access','')`;
  expect(await capable(tx)).toBe(false);
  await enableDoor(tx); expect(await capable(tx)).toBe(true); expect(await observed(tx)).toBe(true);
 }));
 it('accepts active legacy Shelly doors and configured integrated court lights, not a light switch alone',async()=>withDb(async tx=>{
  await tx`UPDATE clubs SET lights_integration_enabled=true WHERE id=${club}`; expect(await capable(tx)).toBe(false);
  await tx`UPDATE courts SET relay_device_id='synthetic-light'`; expect(await capable(tx)).toBe(true);
  await tx`UPDATE clubs SET lights_integration_enabled=false,shelly_integration_enabled=true WHERE id=${club}`; expect(await capable(tx)).toBe(true);
 }));
 it('continues with no end date, stops when the start is cleared and respects explicit expiry',async()=>withDb(async tx=>{
  await enableDoor(tx); expect(await observed(tx)).toBe(true);
  await tx`UPDATE clubs SET attendance_observation_started_at=NULL WHERE id=${club}`; expect(await observed(tx)).toBe(false);
  await tx`UPDATE clubs SET attendance_observation_started_at=now()-interval '1 day',attendance_observation_until=now()-interval '1 hour' WHERE id=${club}`; expect(await observed(tx)).toBe(false);
 }));
 it('records either booked player opening the door without a saved location; other members do not count',async()=>withDb(async tx=>{
  await enableDoor(tx); await tx`UPDATE clubs SET geo_latitude=NULL,geo_longitude=NULL WHERE id=${club}`;
  await tx`INSERT INTO access_events VALUES (${club},${stranger},'shelly_pulse','{}')`; expect(await tx`SELECT * FROM booking_arrivals`).toHaveLength(0);
  await tx`INSERT INTO access_events VALUES (${club},${partner},'shelly_pulse','{}')`;
  expect(await tx`SELECT source,club_member_id FROM booking_arrivals`).toEqual([{source:'door',club_member_id:partner}]);
  await tx`INSERT INTO access_events VALUES (${club},${member},'shelly_pulse','{}')`; expect(await tx`SELECT * FROM booking_arrivals`).toHaveLength(1);
 }));
 it('does not request GPS without a club pin or let a missing pin record false attendance',async()=>withDb(async tx=>{
  await enableDoor(tx); await signedIn(tx);
  await tx`UPDATE bookings SET start_time=((now() AT TIME ZONE 'Africa/Johannesburg')-interval '15 minutes')::time`;
  await tx`UPDATE clubs SET attendance_observation_started_at=now()-interval '1 day',geo_latitude=NULL WHERE id=${club}`;
  expect((await tx`SELECT my_observation_bookings() value`)[0].value).toEqual([]);
  expect((await tx`SELECT record_booking_observation(${booking},-25.75,28.27,10,false) value`)[0].value).toEqual({ok:false,reason:'no_position'});
  expect(await tx`SELECT * FROM booking_arrivals`).toHaveLength(0);
 }));
 it('records permitted phone attendance, rejects outsiders and excludes external/event/cancelled bookings',async()=>withDb(async tx=>{
  await enableDoor(tx); await signedIn(tx);
  await tx`UPDATE clubs SET attendance_observation_started_at=now()-interval '1 day' WHERE id=${club}`;
  await tx`UPDATE bookings SET start_time=((now() AT TIME ZONE 'Africa/Johannesburg')-interval '15 minutes')::time`;
  expect((await tx`SELECT record_booking_observation(${booking},-25.75,28.27,10,false) value`)[0].value).toEqual({ok:true});
  await tx`DELETE FROM booking_arrivals`;
  await signedIn(tx,id(10));
  await expect(tx.savepoint(async sp=>{await sp`SELECT record_booking_observation(${booking},-25.75,28.27,10,false)`;})).rejects.toThrow('Only the players');
  for(const [column,value] of [['source','gobook'],['booking_type','event'],['status','cancelled']]){
   await tx.unsafe(`UPDATE bookings SET ${column}='${value}'`);expect(await observed(tx)).toBe(false);
   await tx`UPDATE bookings SET source='squashhub',booking_type='match',status='active'`;
  }
  expect((await tx`SELECT has_function_privilege('anon','_club_shelly_attendance_capable(uuid)','execute') value`)[0].value).toBe(false);
 }));
});
