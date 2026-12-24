import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

const port = process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12,"0")}`;
const member=id(20), club=id(1), actor=id(100), category=id(30);

suite("membership approvers save categories without member-edit rights (isolated PostgreSQL)", () => {
 const sql=postgres({host:"127.0.0.1",port:Number(port),database:"postgres",username:"lovable",max:1,onnotice:()=>{}});
 beforeAll(async () => {
  // Exercise the real protection trigger, not a permissive mock of category updates.
  const guard=readFileSync("drizzle/migrations/0570_member_standing_permission_holder_save.sql","utf8").split("$function$;")[0]+"$function$;";
  const fields=[...new Set([...guard.matchAll(/(?:NEW|OLD)\.([a-z_]+)/g)].map(m=>m[1]))];
  const type=(f:string) => f==="role"?"club_member_role":f==="status"?"member_status":f==="suspension_status"?"member_suspension_status":
   f==="id"||f.endsWith("_id")||f==="approved_by"?"uuid":f.endsWith("_at")?"timestamptz":
   ["billing_exempt","is_league_only_membership","is_pending_approval","pending_captain_claim","suspension_manual"].includes(f)?"boolean":
   ["ranking_points","ladder_position","suspension_outstanding"].includes(f)?"numeric":"text";
  await sql.unsafe(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
   CREATE SCHEMA IF NOT EXISTS auth;
   CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.actor',true),'')::uuid$$;
   CREATE TYPE club_member_role AS ENUM('member','admin','captain','staff','temporary');
   CREATE TYPE member_status AS ENUM('active','suspended','resigned');
   CREATE TYPE member_suspension_status AS ENUM('active','manual_hold');
   CREATE TYPE app_role AS ENUM('admin');
   DO $$BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
   DO $$BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
   DO $$BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END$$;
   CREATE TABLE club_members(${fields.map(f=>`${f} ${type(f)}`).join(',')},name text);
   CREATE TABLE grants(user_id uuid,club_id uuid,permission text);
   CREATE FUNCTION has_club_permission(u uuid,c uuid,p text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM grants g WHERE g.user_id=u AND g.club_id=c AND g.permission=p)$$;
   CREATE FUNCTION is_club_admin(u uuid,c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
   CREATE FUNCTION has_role(u uuid,r app_role) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
   CREATE FUNCTION is_club_member_manager(u uuid,c uuid,t uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT has_club_permission(u,c,'members.edit')$$;
   CREATE FUNCTION allocate_next_member_number(c uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT 'TEST-1'$$;
   CREATE TABLE clubs(id uuid,auto_number_existing_onboarding boolean);
   CREATE TABLE member_fee_categories(id uuid,club_id uuid,active boolean);
   CREATE TABLE notifications(user_id uuid,type text,title text,message text,url text);
   CREATE TABLE audit_events(club_id uuid,actor_user_id uuid,entity_type text,entity_id uuid,action text,reason text,before_data jsonb,after_data jsonb);
  `);
  await sql.unsafe(guard);
  await sql.unsafe(readFileSync("drizzle/migrations/0270_require_fee_category_on_approval.sql","utf8").replace("'members'","'members.approve'"));
  await sql.unsafe(readFileSync("drizzle/migrations/0795_membership_approver_category_save.sql","utf8"));
  await sql.unsafe(`CREATE TRIGGER member_guard BEFORE UPDATE ON club_members FOR EACH ROW EXECUTE FUNCTION club_members_guard_self_fields();`);
 });
 beforeEach(async () => {
  await sql.unsafe(`TRUNCATE club_members,grants,clubs,member_fee_categories,notifications,audit_events;
   SELECT set_config('test.actor','',false);
   INSERT INTO clubs VALUES('${club}',false);
   INSERT INTO club_members(id,club_id,user_id,name,role,status,is_pending_approval) VALUES('${member}','${club}','${id(200)}','Cayden','member','active',true);
   INSERT INTO member_fee_categories VALUES('${category}','${club}',true),('${id(31)}','${id(2)}',true),('${id(32)}','${club}',false);
   INSERT INTO grants VALUES('${actor}','${club}','members.approve');
   SELECT set_config('test.actor','${actor}',false);`);
 });
 afterAll(async()=>{await sql.end();});
 const save=(c=category)=>sql`select set_membership_application_category(${member},${c}) saved`;
 it("saves the selected category and then really approves with approver-only permission",async()=>{
  expect((await save())[0].saved).toBe(category);
  await sql`select review_membership_application(${member},true)`;
  const m=(await sql`select * from club_members where id=${member}`)[0];
  expect(m.fee_category_id).toBe(category);expect(m.is_pending_approval).toBe(false);expect(m.approved_by).toBe(actor);expect(m.approved_at).not.toBeNull();
  expect(await sql`select * from notifications where type='membership_approved'`).toHaveLength(1);
 });
 it("still rejects approval without a category",async()=>{
  await expect(sql`select review_membership_application(${member},true)`).rejects.toThrow(/category/);
  expect((await sql`select is_pending_approval from club_members`)[0].is_pending_approval).toBe(true);
 });
 it.each([id(31),id(32)])("rejects another club's or inactive category %s",async(c)=>{await expect(save(c)).rejects.toThrow(/active membership category/);});
 it("does not allow viewing-only or another-club approval rights",async()=>{
  await sql`delete from grants`;await sql`insert into grants values(${actor},${id(2)},'members.approve')`;
  await expect(save()).rejects.toThrow(/Not authorised/);
 });
 it("cannot change an already approved record",async()=>{
  await save();await sql`select review_membership_application(${member},true)`;
  await expect(save()).rejects.toThrow(/pending ordinary/);
 });
 it("keeps category changes audited and retries idempotent",async()=>{
  await save();await save();expect(await sql`select * from audit_events`).toHaveLength(1);
  expect((await sql`select current_setting('app.membership_review_member',true) marker`)[0].marker).toBe('');
 });
 it("still protects categories, role and approval state on direct unscoped edits",async()=>{
  await sql`update club_members set fee_category_id=${category},role='admin',is_pending_approval=false where id=${member}`;
  expect((await sql`select fee_category_id,role,is_pending_approval from club_members`)[0]).toMatchObject({fee_category_id:null,role:'member',is_pending_approval:true});
 });
});