import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Disposable local database only; never connect these tests to Lovable Cloud.
const socket = process.env.STAFF_TEST_SOCKET;
const club = "00000000-0000-4000-8000-000000000001";
const otherClub = "00000000-0000-4000-8000-000000000002";
const staff = "10000000-0000-4000-8000-000000000001";
const player = "10000000-0000-4000-8000-000000000002";
const login = "20000000-0000-4000-8000-000000000001";
const manager = "30000000-0000-4000-8000-000000000001";
const category = "40000000-0000-4000-8000-000000000001";
const migration = readFileSync("drizzle/migrations/0680_non_playing_staff_and_service_providers.sql", "utf8");
const schema = `
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TYPE club_member_role AS ENUM ('member','visitor','admin','captain','staff');
 CREATE TYPE member_status AS ENUM ('active','suspended','resigned');
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE FUNCTION is_club_admin_or_permitted(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${manager}'::uuid AND $2='${club}'::uuid $$;
 CREATE TABLE member_fee_categories(id uuid PRIMARY KEY,club_id uuid,annual_fee numeric DEFAULT 100,monthly_fee numeric,pro_rate boolean DEFAULT true,
 recurring_enabled boolean DEFAULT true,debit_order_eligible boolean DEFAULT true,free_court_lights boolean DEFAULT true,show_on_landing boolean DEFAULT true,
 qualifying_min_age integer,qualifying_under_age integer,age_move_to_category_id uuid);
 CREATE TABLE club_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid,user_id uuid,role club_member_role DEFAULT 'member',name text,email text,phone text,club_member_number text,fee_category_id uuid,billing_exempt boolean DEFAULT false,
 is_pending_approval boolean DEFAULT false,applied_at timestamptz,approved_at timestamptz,approved_by uuid,join_source text,join_kind text,
 plays_league boolean DEFAULT false,ladder_position integer,cross_gender_ladder_position integer,status member_status DEFAULT 'active',suspension_manual boolean DEFAULT false,suspension_status text DEFAULT 'active');
 CREATE TABLE courts(id uuid,club_id uuid);
 CREATE TABLE bookings(id uuid DEFAULT gen_random_uuid(),club_id uuid,court_id uuid,user_id uuid,opponent_id uuid,club_member_id uuid,opponent_member_id uuid,
 booking_type text DEFAULT 'match',event_id uuid,status text DEFAULT 'active');
 CREATE TABLE member_league_registrations(club_member_id uuid);
 CREATE TABLE club_champs_registrations(club_member_id uuid,partner_member_id uuid);
 CREATE TABLE club_champs_entries(club_member_id uuid,partner_member_id uuid);
 CREATE TABLE champ_doubles_pairs(member_a uuid,member_b uuid);
 CREATE TABLE challenges(challenger_member_id uuid,opponent_member_id uuid);
 CREATE TABLE club_member_fee_payments(club_member_id uuid,amount numeric);
 CREATE TABLE clubs(id uuid PRIMARY KEY,tenant_type text DEFAULT 'club');
 CREATE TABLE audit_events(club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,before_data jsonb,after_data jsonb);
 CREATE TABLE club_member_permissions(club_member_id uuid,custom_permissions text[],permission_role_id uuid,is_full_admin boolean DEFAULT false);
 CREATE TABLE club_permission_roles(id uuid,permissions text[],is_full_admin boolean DEFAULT false);
 CREATE FUNCTION public.is_club_admin(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${manager}'::uuid AND $2='${club}'::uuid $$;
 CREATE FUNCTION public.is_club_chairman(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
 CREATE FUNCTION public.perm_slug_granted(text[],text) RETURNS boolean LANGUAGE sql AS $$ SELECT $2=ANY($1) $$;
 CREATE FUNCTION public.club_accepts_membership_applications(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
 CREATE FUNCTION public.member_access_blocked(_user_id uuid,_club_id uuid,_member_id uuid DEFAULT NULL) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT 1 FROM club_members m WHERE m.club_id=_club_id AND ((_member_id IS NOT NULL AND m.id=_member_id) OR (_member_id IS NULL AND m.user_id=_user_id)) AND (m.status IN ('suspended','resigned') OR (m.suspension_manual AND m.suspension_status IN ('suspended','manual_hold'))))
 AND NOT EXISTS(SELECT 1 FROM club_members m2 WHERE m2.club_id=_club_id AND _member_id IS NULL AND m2.user_id=_user_id AND m2.status = 'active' AND NOT (m2.suspension_manual AND m2.suspension_status IN ('suspended','manual_hold')));
 $$;
 CREATE FUNCTION public.has_club_permission(_user_id uuid,_club_id uuid,_slug text) RETURNS boolean LANGUAGE sql AS $$
 SELECT public.is_club_chairman(_user_id,_club_id) OR EXISTS (
 SELECT 1 FROM club_member_permissions cmp JOIN club_members cm ON cm.id=cmp.club_member_id LEFT JOIN club_permission_roles r ON r.id=cmp.permission_role_id
 WHERE cm.user_id = _user_id AND cm.club_id = _club_id AND (cmp.is_full_admin OR COALESCE(r.is_full_admin,false) OR public.perm_slug_granted(COALESCE(cmp.custom_permissions,'{}') || COALESCE(r.permissions,'{}'),_slug)));
 $$;
 CREATE FUNCTION public._member_perm_slugs(_member_id uuid) RETURNS text[] LANGUAGE sql AS $$
 SELECT COALESCE(array_agg(DISTINCT s),'{}') FROM (
 SELECT unnest(p.custom_permissions) s FROM club_member_permissions p WHERE p.club_member_id=_member_id
 UNION SELECT unnest(r.permissions) FROM club_member_permissions p JOIN club_permission_roles r ON r.id=p.permission_role_id WHERE p.club_member_id=_member_id
 ) x
 $$;
 CREATE FUNCTION can_open_club_door(_user_id uuid,_club_id uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT public.is_club_admin_or_permitted(_user_id, _club_id, 'devices') $$;
 CREATE TABLE signup_cases(id uuid,email text,raw_user_meta_data jsonb);
 CREATE FUNCTION handle_new_user() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE v_reg_type text:=NEW.raw_user_meta_data->>'club_registration_type'; v_club_id uuid:=(NEW.raw_user_meta_data->>'test_club_id')::uuid; v_lookup text:=NEW.raw_user_meta_data->>'name'; v_phone text:=NEW.raw_user_meta_data->>'phone';
 BEGIN
 IF EXISTS(SELECT 1 FROM club_members WHERE user_id=NEW.id AND club_id=v_club_id) THEN RETURN NEW; END IF;
    IF NOT public.club_accepts_membership_applications(v_club_id) THEN RETURN NEW; END IF;
 INSERT INTO club_members(club_id,user_id,name,email,role) VALUES(v_club_id,NEW.id,v_lookup,NEW.email,'member');
 RETURN NEW; END $$;
 CREATE TRIGGER signup_test AFTER INSERT ON signup_cases FOR EACH ROW EXECUTE FUNCTION handle_new_user();

`;
async function withDb(check: (tx: postgres.TransactionSql) => Promise<void>) {
 const sql=postgres({host:socket,port:55441,user:"postgres",database:"postgres",max:1,onnotice:()=>{}});
 try {
  await sql.begin(async tx=>{
   await tx.unsafe(schema); await tx.unsafe(migration);
   await tx.unsafe(readFileSync("drizzle/migrations/0683_staff_role_registration_and_approval.sql","utf8"));
   await tx.unsafe(readFileSync("drizzle/migrations/0684_approved_staff_basic_maintenance_permission.sql","utf8"));
   await tx.unsafe(readFileSync("drizzle/migrations/0685_approved_staff_door_authority.sql","utf8"));
   await tx`INSERT INTO clubs(id) VALUES (${club}),(${otherClub})`;
   await tx`INSERT INTO member_fee_categories(id,club_id,is_non_playing) VALUES (${category},${club},true)`;
   await tx`INSERT INTO club_members(id,club_id,user_id,role) VALUES (${staff},${club},${login},'staff'),(${player},${club},${login},'member')`;
   await check(tx); throw new Error("ROLLBACK_TEST");
  }).catch(e=>{if(e.message!=="ROLLBACK_TEST") throw e;});
 } finally {await sql.end();}
}
describe.skipIf(!socket)("Non-playing staff server safeguards",()=>{
 it("normalises staff categories to no membership charges or playing-light entitlement",async()=>withDb(async tx=>{
  const [row]=await tx`SELECT annual_fee,monthly_fee,recurring_enabled,debit_order_eligible,free_court_lights,show_on_landing FROM member_fee_categories`;
  expect(Number(row.annual_fee)).toBe(0); expect(row).toMatchObject({monthly_fee:null,recurring_enabled:false,debit_order_eligible:false,free_court_lights:false,show_on_landing:false});
 }));
 it("derives non-playing and billable exclusion without changing other family members",async()=>withDb(async tx=>{
  await tx`UPDATE club_members SET is_non_playing=false,plays_league=true,ladder_position=1 WHERE id=${staff}`;
  expect((await tx`SELECT is_non_playing,billing_exempt,plays_league,ladder_position FROM club_members WHERE id=${staff}`)[0]).toEqual({is_non_playing:true,billing_exempt:true,plays_league:false,ladder_position:null});
  expect((await tx`SELECT is_non_playing,billing_exempt FROM club_members WHERE id=${player}`)[0]).toEqual({is_non_playing:false,billing_exempt:false});
 }));
 it("refuses self-assignment and another club's manager, but allows the authorised manager",async()=>withDb(async tx=>{
  for(const actor of [login, "30000000-0000-4000-8000-000000000002"]){
   await tx`SELECT set_config('test.uid',${actor},true)`;
   await expect(tx.savepoint(sp=>sp`UPDATE club_members SET role='staff' WHERE id=${player}`)).rejects.toMatchObject({code:"42501"});
  }
  await tx`SELECT set_config('test.uid',${manager},true)`;
  await tx`UPDATE club_members SET role='staff' WHERE id=${player}`;
  expect((await tx`SELECT is_non_playing FROM club_members WHERE id=${player}`)[0].is_non_playing).toBe(true);
 }));
 it("refuses staff as either court player while retaining maintenance and organiser records",async()=>withDb(async tx=>{
  await expect(tx.savepoint(sp=>sp`INSERT INTO bookings(club_id,club_member_id) VALUES (${club},${staff})`)).rejects.toMatchObject({code:"42501"});
  await expect(tx.savepoint(sp=>sp`INSERT INTO bookings(club_id,club_member_id,opponent_member_id) VALUES (${club},${player},${staff})`)).rejects.toMatchObject({code:"42501"});
  await tx`INSERT INTO bookings(club_id,club_member_id,booking_type) VALUES (${club},${staff},'ops'),(${club},${staff},'event')`;
  expect((await tx`SELECT count(*)::int AS n FROM bookings`)[0].n).toBe(2);
 }));
 it("handles legacy login-only bookings without blocking a playing relative or another club",async()=>withDb(async tx=>{
  await tx`INSERT INTO bookings(club_id,user_id) VALUES (${club},${login}),(${otherClub},${login})`;
  await tx`UPDATE club_members SET status='resigned' WHERE id=${player}`;
  await expect(tx.savepoint(sp=>sp`INSERT INTO bookings(club_id,user_id) VALUES (${club},${login})`)).rejects.toMatchObject({code:"42501"});
 }));
 it("refuses league, championship, doubles and challenge playing entries",async()=>withDb(async tx=>{
  for(const table of ['member_league_registrations','club_champs_registrations','club_champs_entries']){
   await expect(tx.savepoint(sp=>sp.unsafe(`INSERT INTO ${table}(club_member_id) VALUES ('${staff}')`))).rejects.toMatchObject({code:"42501"});
  }
  await expect(tx.savepoint(sp=>sp`INSERT INTO champ_doubles_pairs VALUES (${player},${staff})`)).rejects.toMatchObject({code:"42501"});
  await expect(tx.savepoint(sp=>sp`INSERT INTO challenges VALUES (${player},${staff})`)).rejects.toMatchObject({code:"42501"});
  await tx`INSERT INTO member_league_registrations VALUES (${player})`;
  expect((await tx`SELECT count(*)::int AS n FROM member_league_registrations`)[0].n).toBe(1);
 }));
 it("skips new staff membership invoices while preserving existing fee records",async()=>withDb(async tx=>{
  await tx`INSERT INTO club_member_fee_payments VALUES (${staff},100),(${player},200)`;
  expect((await tx`SELECT count(*)::int AS n FROM club_member_fee_payments`)[0].n).toBe(1);
  await tx`UPDATE club_members SET role='staff' WHERE id=${player}`;
  expect(Number((await tx`SELECT amount FROM club_member_fee_payments WHERE club_member_id=${player}`)[0].amount)).toBe(200);
 }));
 it("creates a staff signup as pending with no membership category or automatic admin grant",async()=>withDb(async tx=>{
  const newLogin="20000000-0000-4000-8000-000000000009";
  await tx`INSERT INTO signup_cases VALUES (${newLogin},'synthetic@example.invalid',${tx.json({club_registration_type:"staff",test_club_id:club,name:"Synthetic Staff"})})`;
  const [row]=await tx`SELECT role,is_pending_approval,is_non_playing,billing_exempt,fee_category_id,club_member_number FROM club_members WHERE user_id=${newLogin}`;
  expect(row).toEqual({role:"staff",is_pending_approval:true,is_non_playing:true,billing_exempt:true,fee_category_id:null,club_member_number:null});
  expect((await tx`SELECT member_access_blocked(${newLogin},${club},NULL) AS blocked`)[0].blocked).toBe(true);
  expect((await tx`SELECT has_club_permission(${newLogin},${club},'ops_booking') AS allowed`)[0].allowed).toBe(false);
 }));
 it("approves staff only through an authorised decision and assigns no full-admin or extra permissions",async()=>withDb(async tx=>{
  await tx`UPDATE club_members SET is_pending_approval=true WHERE id=${staff}`;
  await tx`SELECT set_config('test.uid',${login},true)`;
  await expect(tx.savepoint(sp=>sp`SELECT review_staff_application(${staff},true)`)).rejects.toMatchObject({code:"42501"});
  await tx`SELECT set_config('test.uid',${manager},true)`;
  await tx`SELECT review_staff_application(${staff},true)`;
  expect((await tx`SELECT is_pending_approval,approved_by FROM club_members WHERE id=${staff}`)[0]).toEqual({is_pending_approval:false,approved_by:manager});
  expect((await tx`SELECT count(*)::int AS n FROM club_member_permissions`)[0].n).toBe(0);
  expect((await tx`SELECT has_club_permission(${login},${club},'ops_booking') AS allowed`)[0].allowed).toBe(true);
  expect((await tx`SELECT has_club_permission(${login},${club},'devices') AS allowed`)[0].allowed).toBe(false);
  await expect(tx.savepoint(sp=>sp`SELECT review_staff_application(${staff},true)`)).rejects.toThrow(/already been reviewed/);
 }));
 it("declines staff without deleting their history or granting work access",async()=>withDb(async tx=>{
  await tx`UPDATE club_members SET is_pending_approval=true WHERE id=${staff}`;
  await tx`SELECT set_config('test.uid',${manager},true)`;
  await tx`SELECT review_staff_application(${staff},false)`;
  expect((await tx`SELECT status,is_pending_approval FROM club_members WHERE id=${staff}`)[0]).toEqual({status:"resigned",is_pending_approval:false});
  expect((await tx`SELECT has_club_permission(${login},${club},'ops_booking') AS allowed`)[0].allowed).toBe(false);
 }));
 it("keeps staff base permissions club-scoped and disabled while pending or suspended",async()=>withDb(async tx=>{
  expect((await tx`SELECT has_club_permission(${login},${club},'ops_booking') AS allowed`)[0].allowed).toBe(true);
  expect((await tx`SELECT has_club_permission(${login},${otherClub},'ops_booking') AS allowed`)[0].allowed).toBe(false);
  await tx`UPDATE club_members SET is_pending_approval=true WHERE id=${staff}`;
  expect((await tx`SELECT _member_perm_slugs(${staff}) AS slugs`)[0].slugs).toEqual([]);
  await tx`UPDATE club_members SET is_pending_approval=false,status='suspended' WHERE id=${staff}`;
  expect((await tx`SELECT has_club_permission(${login},${club},'ops_booking') AS allowed`)[0].allowed).toBe(false);
 }));

 it("permits approved staff door access but blocks pending and suspended staff",async()=>withDb(async tx=>{
  await tx`UPDATE club_members SET status='resigned' WHERE id=${player}`;
  expect((await tx`SELECT can_open_club_door(${login},${club}) AS allowed`)[0].allowed).toBe(true);
  expect((await tx`SELECT can_open_club_door(${login},${otherClub}) AS allowed`)[0].allowed).toBe(false);
  await tx`UPDATE club_members SET is_pending_approval=true WHERE id=${staff}`;
  expect((await tx`SELECT can_open_club_door(${login},${club}) AS allowed`)[0].allowed).toBe(false);
  await tx`UPDATE club_members SET is_pending_approval=false,status='suspended' WHERE id=${staff}`;
  expect((await tx`SELECT can_open_club_door(${login},${club}) AS allowed`)[0].allowed).toBe(false);
 }));

});
