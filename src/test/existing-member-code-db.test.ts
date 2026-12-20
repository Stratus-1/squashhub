import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Isolated database rules for the existing-member registration code.
// Run with EXISTING_MEMBER_CODE_TEST_PORT pointing at a disposable PostgreSQL (pgcrypto available).
const port = process.env.EXISTING_MEMBER_CODE_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const m1 = "11111111-1111-4111-8111-111111111111";
const m2 = "22222222-2222-4222-8222-222222222222";
const m3 = "33333333-3333-4333-8333-333333333333";
const uid = "99999999-9999-4999-8999-999999999999";
const email = "member@example.invalid";

suite("existing-member registration code (isolated database)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
      DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
      CREATE TABLE auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      CREATE TABLE public.club_members(id uuid primary key default gen_random_uuid(), club_id uuid, user_id uuid, name text, email text, phone text, club_member_number text, updated_at timestamptz);
      CREATE TABLE public.member_association_affiliations(club_member_id uuid, league_association_number text, active boolean);`);
    await sql.unsafe(readFileSync("src/test/fixtures/lookup-existing-member-for-signup.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0759_existing_member_signup_codes.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0760_existing_member_signup_codes_private.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe("TRUNCATE club_members CASCADE; TRUNCATE auth.users; TRUNCATE member_association_affiliations");
    await sql`INSERT INTO club_members(id,club_id,name,email,phone,club_member_number) VALUES (${m1},${club},'Toby Example',${email},'082 123 4567','WSC001')`;
  });
  afterAll(async () => { await sql.end(); });

  const issue = async (code = "123456", o: { email?: string; number?: string | null; phone?: string | null; member?: string | null } = {}) =>
    (await sql`SELECT public.existing_member_code_issue(${club}::uuid, ${o.email ?? email}, ${o.number ?? null}, ${"phone" in o ? o.phone : "0821234567"}, ${o.member ?? null}::uuid, ${code}) r`)[0].r;
  const check = async (code: string, member: string | null = m1) =>
    (await sql`SELECT public.existing_member_code_check(${club}::uuid, ${email}, null, '0821234567', ${member}::uuid, ${code}) r`)[0].r;
  const codes = async () => (await sql`SELECT count(*)::int n FROM member_signup_codes`)[0].n;

  it("issues a code for the one matching member and returns the saved number", async () => {
    expect(await issue()).toMatchObject({ status: "ok", member_id: m1, phone: "082 123 4567" });
    const row = (await sql`SELECT code_hash, attempts, extract(epoch FROM expires_at - created_at)::int secs FROM member_signup_codes`)[0];
    expect(row.code_hash).not.toContain("123456");
    expect(row).toMatchObject({ attempts: 0, secs: 600 });
  });
  it("matches on the member number as well as the cell number", async () => {
    expect(await issue("123456", { number: "wsc001", phone: null })).toMatchObject({ status: "ok", member_id: m1 });
  });
  it("sends nothing when the details do not match the club's list", async () => {
    expect(await issue("123456", { phone: "0829999999" })).toEqual({ status: "no_match" });
    expect(await issue("123456", { email: "someone@example.invalid" })).toEqual({ status: "no_match" });
    expect(await codes()).toBe(0);
  });
  it("sends nothing to a member who already has a login", async () => {
    await sql`UPDATE club_members SET user_id = ${uid}`;
    expect(await issue()).toEqual({ status: "no_match" });
  });
  it("falls back to email when the member has no saved cell number", async () => {
    await sql`UPDATE club_members SET phone = null`;
    expect(await issue("123456", { number: "WSC001", phone: null })).toEqual({ status: "no_phone" });
    expect(await codes()).toBe(0);
  });
  it("falls back to email when another unclaimed member shares the address, at this or another club", async () => {
    await sql`INSERT INTO club_members(id,club_id,name,email,phone) VALUES (${m2},${other},'Robin Example',${" Member@Example.invalid"},'083 000 0000')`;
    expect(await issue()).toEqual({ status: "shared_email" });
    expect(await codes()).toBe(0);
  });
  it("falls back when a login already uses the address", async () => {
    await sql`INSERT INTO auth.users VALUES (${uid}, 'Member@Example.invalid', null)`;
    expect(await issue()).toEqual({ status: "login_exists" });
  });
  it("asks which member when two match, and accepts only a matching choice", async () => {
    await sql`INSERT INTO club_members(id,club_id,name,email,phone,club_member_number) VALUES (${m2},${club},'Robin Example',${email},'082 123 4567','WSC002')`;
    expect(await issue()).toEqual({ status: "ambiguous" });
    // Two members on one address: even the chosen one confirms by email.
    expect(await issue("123456", { member: m1 })).toEqual({ status: "shared_email" });
    expect(await issue("123456", { member: m3 })).toEqual({ status: "no_match" });
  });
  it("allows four codes an hour and cancels the earlier code", async () => {
    for (let i = 0; i < 4; i++) expect((await issue(`00000${i}`)).status).toBe("ok");
    expect(await issue("000009")).toEqual({ status: "too_many" });
    expect((await sql`SELECT count(*)::int n FROM member_signup_codes WHERE consumed_at IS NULL`)[0].n).toBe(1);
    expect((await check("000000")).status).toBe("wrong");
    expect((await check("000003")).status).toBe("ok");
  });
  it("rejects anything that is not six digits", async () => {
    await expect(issue("12345")).rejects.toThrow("Invalid code");
    await issue();
    expect((await check("123456 ")).status).toBe("wrong");
  });
  it("accepts the right code and counts down wrong tries, then locks", async () => {
    await issue();
    expect(await check("000000")).toEqual({ status: "wrong", tries_left: 4 });
    expect(await check("000001")).toEqual({ status: "wrong", tries_left: 3 });
    expect(await check("000002")).toEqual({ status: "wrong", tries_left: 2 });
    expect(await check("000003")).toEqual({ status: "wrong", tries_left: 1 });
    expect(await check("000004")).toEqual({ status: "locked", tries_left: 0 });
    expect(await check("123456")).toEqual({ status: "locked" });
  });
  it("refuses an expired code and a code for another member", async () => {
    await issue();
    expect(await check("123456", m3)).toEqual({ status: "no_match" });
    expect(await check("123456", null)).toEqual({ status: "no_match" });
    await sql`UPDATE member_signup_codes SET expires_at = now() - interval '1 second'`;
    expect(await check("123456")).toEqual({ status: "expired" });
  });
  it("finishing uses the code once and links only the verified member", async () => {
    await sql`INSERT INTO club_members(id,club_id,name,email,phone) VALUES (${m2},${other},'Somebody Else','else@example.invalid','082 123 4567')`;
    await issue();
    const ok = await check("123456");
    expect(ok).toMatchObject({ status: "ok", member_id: m1, name: "Toby Example" });
    const finish = () => sql`SELECT public.existing_member_code_finish(${ok.code_id}::uuid, ${m1}::uuid, ${uid}::uuid) r`;
    expect((await finish())[0].r).toBe(true);
    expect((await sql`SELECT id FROM club_members WHERE user_id = ${uid}`).map((r) => r.id)).toEqual([m1]);
    expect((await finish())[0].r).toBe(false);
    expect(await check("123456")).toEqual({ status: "no_match" });
  });
  it("finishing reports failure when the member was claimed by another login meanwhile", async () => {
    await issue();
    const ok = await check("123456");
    await sql`UPDATE club_members SET user_id = ${other} WHERE id = ${m1}`;
    expect((await sql`SELECT public.existing_member_code_finish(${ok.code_id}::uuid, ${m1}::uuid, ${uid}::uuid) r`)[0].r).toBe(false);
    expect((await sql`SELECT user_id FROM club_members WHERE id = ${m1}`)[0].user_id).toBe(other);
  });
  it("only the server may call the code functions or read the codes", async () => {
    const fns = ["_existing_member_code_target(uuid,text,text,text,uuid)", "existing_member_code_issue(uuid,text,text,text,uuid,text)", "existing_member_code_check(uuid,text,text,text,uuid,text)", "existing_member_code_finish(uuid,uuid,uuid)"];
    for (const f of fns) for (const role of ["anon", "authenticated"]) {
      expect((await sql.unsafe(`SELECT has_function_privilege('${role}','public.${f}','EXECUTE') ok`))[0].ok).toBe(false);
    }
    for (const role of ["anon", "authenticated"]) {
      expect((await sql.unsafe(`SELECT has_table_privilege('${role}','public.member_signup_codes','SELECT') ok`))[0].ok).toBe(false);
    }
    expect((await sql`SELECT relrowsecurity r FROM pg_class WHERE relname = 'member_signup_codes'`)[0].r).toBe(true);
  });
});
