import { beforeAll,beforeEach,afterAll,describe,it,expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";
const port=process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite=port?describe:describe.skip;
const id=(n:number)=>`00000000-0000-0000-0000-${String(n).padStart(12,"0")}`;
suite("pending membership approval notices (isolated PostgreSQL)",()=>{
 const sql=postgres({host:"127.0.0.1",port:Number(port),database:"postgres",username:"lovable",max:1,onnotice:()=>{}});
 beforeAll(async()=>{
  await sql.unsafe(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
   CREATE TABLE club_members(id uuid primary key,club_id uuid,user_id uuid,name text,role text,status text default 'active',is_pending_approval boolean default false,fee_category_id uuid);
   CREATE TABLE club_family_members(club_member_id uuid,status text);
   CREATE TABLE notifications(id uuid default gen_random_uuid(),user_id uuid,type text,title text,message text,url text,data jsonb,read boolean default false);
   CREATE TABLE email_calls(member_id uuid);
   CREATE TABLE grants(user_id uuid,club_id uuid);
   CREATE FUNCTION has_club_permission(u uuid,c uuid,p text) RETURNS boolean LANGUAGE sql AS $$ SELECT p='members.approve' AND EXISTS(SELECT 1 FROM grants g WHERE g.user_id=u AND g.club_id=c) $$;
   CREATE FUNCTION _membership_application_email_committee(m uuid) RETURNS void LANGUAGE sql AS $$ INSERT INTO email_calls VALUES(m) $$;`);
  await sql.unsafe(readFileSync("drizzle/migrations/0793_membership_pending_notices_before_category.sql","utf8"));
  await sql.unsafe(`CREATE TRIGGER application_notices AFTER INSERT OR UPDATE OF fee_category_id ON club_members FOR EACH ROW EXECUTE FUNCTION notify_club_admins_of_application();`);
 });
 beforeEach(async()=>{
  await sql.unsafe(`TRUNCATE club_members,club_family_members,notifications,email_calls,grants;
   INSERT INTO club_members(id,club_id,user_id,name,role) VALUES('${id(10)}','${id(1)}','${id(100)}','Admin','admin'),('${id(11)}','${id(1)}','${id(101)}','Deon','member'),('${id(12)}','${id(1)}','${id(102)}','Viewer','member'),('${id(13)}','${id(2)}','${id(103)}','Other club','admin');
   INSERT INTO grants VALUES('${id(101)}','${id(1)}');`);
 });
 afterAll(async()=>{await sql.end();});
 const apply=()=>sql`insert into club_members(id,club_id,user_id,name,role,is_pending_approval) values(${id(20)},${id(1)},${id(200)},'Cayden','member',true)`;
 it("notifies authorised approvers before a category is chosen, never other-club admins or view-only members",async()=>{
  await apply();expect((await sql`select user_id from notifications order by user_id`).map(r=>r.user_id)).toEqual([id(100),id(101)]);
 });
 it("keeps unfinished application prompts in-app without email or phone push",async()=>{
  await apply();expect(await sql`select * from email_calls`).toHaveLength(0);expect((await sql`select data from notifications`).every(r=>r.data.suppress_email===true&&r.data.suppress_push===true)).toBe(true);
 });
 it("category completion keeps one notice per approver and invokes the existing email path once",async()=>{
  await apply();await sql`update club_members set fee_category_id=${id(30)} where id=${id(20)}`;
  expect(await sql`select * from notifications`).toHaveLength(2);expect(await sql`select * from email_calls`).toHaveLength(1);
  await sql`update club_members set fee_category_id=${id(30)} where id=${id(20)}`;
  expect(await sql`select * from notifications`).toHaveLength(2);expect(await sql`select * from email_calls`).toHaveLength(1);
 });
 it("does not notify for approved members",async()=>{
  await sql`insert into club_members(id,club_id,name,role,is_pending_approval,fee_category_id) values(${id(20)},${id(1)},'Approved','member',false,${id(30)})`;
  expect(await sql`select * from notifications`).toHaveLength(0);
 });
 it("preserves the separate family request path",async()=>{
  await sql`insert into club_family_members values(${id(20)},'invited')`;await apply();expect(await sql`select * from notifications`).toHaveLength(0);
 });
 it("retries can notify a newly authorised approver without duplicating existing notices",async()=>{
  await apply();await sql`insert into grants values(${id(102)},${id(1)})`;await sql`update club_members set fee_category_id=null where id=${id(20)}`;
  expect(await sql`select * from notifications`).toHaveLength(3);expect(await sql`select * from email_calls`).toHaveLength(0);
 });
});
