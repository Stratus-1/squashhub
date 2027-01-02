import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import postgres from 'postgres';
import {readFileSync} from 'node:fs';
const port=process.env.STITCH_RECEIPT_TEST_PORT;
const suite=port?describe:describe.skip;
const club='11111111-1111-1111-1111-111111111111',member='22222222-2222-2222-2222-222222222222',mandate='33333333-3333-3333-3333-333333333333';
suite('atomic Stitch receipt posting',()=>{
 const db=postgres({host:'127.0.0.1',port:Number(port),username:'lovable',database:'postgres',max:2,onnotice:()=>{}});
 beforeAll(async()=>{
 await db.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP ROLE IF EXISTS anon; DROP ROLE IF EXISTS authenticated; DROP ROLE IF EXISTS service_role;`);
 await db.unsafe(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE TABLE stitch_mandates(id uuid primary key,club_id uuid,club_member_id uuid,created_at timestamptz,authorised_at timestamptz,initial_payment_tx_id uuid,initial_amount_cents int,max_amount_cents int,mandate_type text,last_collection_at timestamptz,consecutive_failures int);
 CREATE TABLE stitch_collections(id uuid primary key default gen_random_uuid(),club_id uuid,mandate_id uuid,club_member_id uuid,amount_cents int,due_date date,status text,approval_required bool,attempt_number int,stitch_collection_id text,settled_at timestamptz,created_at timestamptz,posted_at timestamptz,unique(mandate_id,due_date));
 CREATE TABLE postings(collection_id uuid primary key,amount int,paid_at timestamptz);
 CREATE FUNCTION record_collection_payment(_collection_id uuid) RETURNS jsonb LANGUAGE plpgsql AS $f$ BEGIN
 INSERT INTO postings SELECT id,amount_cents,settled_at FROM stitch_collections WHERE id=_collection_id;
 UPDATE stitch_collections SET posted_at=now() WHERE id=_collection_id;RETURN '{"ok":true}'::jsonb;END $f$;`);
 await db.unsafe(readFileSync('drizzle/migrations/0847_stitch_verified_receipt_capture.sql','utf8'));
 });
 beforeEach(async()=>{await db.unsafe(`TRUNCATE stitch_mandates,stitch_collections,postings;INSERT INTO stitch_mandates(id,club_id,club_member_id,created_at,authorised_at,initial_amount_cents,max_amount_cents,mandate_type) VALUES('${mandate}','${club}','${member}','2026-12-01','2026-12-01',23500,23500,'subscription');`)});
 afterAll(async()=>{await db.end()});
 const capture=(id='payment-1',amount=23500)=>db`select capture_stitch_receipt(${mandate},${id},${amount},'2027-01-01T09:07:25Z') as r`;
 it('posts a recovered January receipt once, preserving the provider paid date',async()=>{await capture();await capture();expect(await db`select amount,paid_at::text from postings`).toEqual([{amount:23500,paid_at:'2027-01-01 09:07:25+00'}]);});
 it('concurrent callback and recovery cannot double-credit',async()=>{await Promise.all([capture(),capture()]);expect((await db`select count(*)::int as n from postings`)[0].n).toBe(1)});
 it('links an already-recorded activation without crediting again',async()=>{await db`update stitch_mandates set authorised_at='2027-01-01T09:08:00Z',initial_payment_tx_id=${mandate}`;const [r]=await capture();expect(r.r.reason).toBe('initial_charge_recorded');expect((await db`select count(*)::int as n from postings`)[0].n).toBe(0)});
 it('rejects a second provider payment competing for the same day',async()=>{await capture();await expect(capture('payment-2')).rejects.toThrow('conflicts');expect((await db`select count(*)::int as n from postings`)[0].n).toBe(1)});
 it('rolls back the receipt when posting fails, allowing safe retry',async()=>{await db.unsafe(`CREATE FUNCTION fail_post() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'simulated posting failure';END $f$;CREATE TRIGGER fail BEFORE INSERT ON postings FOR EACH ROW EXECUTE FUNCTION fail_post();`);await expect(capture()).rejects.toThrow('simulated');expect((await db`select count(*)::int as n from stitch_collections`)[0].n).toBe(0);await db.unsafe('DROP TRIGGER fail ON postings;DROP FUNCTION fail_post()');await capture();expect((await db`select count(*)::int as n from postings`)[0].n).toBe(1)});
});
