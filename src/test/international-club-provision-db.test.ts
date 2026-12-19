import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
const port = process.env.INTERNATIONAL_CLUB_TEST_PORT;
const suite = port ? describe : describe.skip;
const uid = "99999999-9999-9999-9999-999999999999";
suite("international club atomic provisioning (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });
  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
      CREATE TABLE auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      CREATE TABLE public.clubs(id uuid primary key default gen_random_uuid(),name text,subdomain text unique,created_by uuid,tenant_type text,currency_code text,currency_symbol text,club_captain_member_id uuid);
      CREATE TABLE public.club_members(id uuid primary key default gen_random_uuid(),club_id uuid,user_id uuid,role text,name text,email text,status text,is_pending_approval boolean);
      CREATE TABLE public.subscription_plans(id uuid primary key default gen_random_uuid(),active boolean,is_default boolean,trial_days int);
      CREATE TABLE public.club_subscriptions(club_id uuid unique,plan_id uuid,status text,trial_ends_at timestamptz,current_period_start timestamptz,current_period_end timestamptz,member_count int,amount_due numeric);
      CREATE TABLE public.national_body_fees(club_id uuid,abbreviation text,active boolean);`);
    await sql.unsafe(readFileSync("drizzle/migrations/0757_international_club_registration.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0758_international_club_currencies.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe("TRUNCATE clubs,club_members,club_subscriptions,subscription_plans,auth.users,national_body_fees");
    await sql`INSERT INTO auth.users VALUES (${uid},'owner@example.invalid',now())`;
    await sql`INSERT INTO subscription_plans(active,is_default,trial_days) VALUES(true,true,90)`;
  });
  afterAll(async () => { await sql.end(); });
  const create = (country = "GB") => sql`SELECT public.provision_international_club(${uid}::uuid,'Example Club','example-club',${country},'GBP','Example Owner') result`;
  it("creates only club-scoped admin and a 90-day free trial", async () => {
    await create();
    expect((await sql`SELECT country_code,currency_code FROM clubs`)[0]).toMatchObject({ country_code: "GB", currency_code: "GBP" });
    expect((await sql`SELECT role,is_pending_approval,email FROM club_members`)[0]).toMatchObject({ role: "admin", is_pending_approval: false, email: "owner@example.invalid" });
    expect((await sql`SELECT status,amount_due,extract(day FROM trial_ends_at-current_period_start)::int days FROM club_subscriptions`)[0]).toMatchObject({ status: "trial", amount_due: "0", days: 90 });
  });
  it.each(["JPY", "BWP", "AED", "INR", "ZWG", "XCG"])("saves %s without inventing dollar symbols or charges", async currency => {
    await sql`SELECT public.provision_international_club(${uid}::uuid,'Example Club','example-club','GB',${currency},'Example Owner')`;
    expect((await sql`SELECT currency_code,currency_symbol FROM clubs`)[0]).toEqual({ currency_code: currency, currency_symbol: currency });
    expect((await sql`SELECT amount_due,status FROM club_subscriptions`)[0]).toEqual({ amount_due: "0", status: "trial" });
  });
  it.each(["ZZZ", "usd", "USD<script>"])("refuses invalid saved currency %s", async currency => {
    await expect(sql`SELECT public.provision_international_club(${uid}::uuid,'Example Club','example-club','GB',${currency},'Example Owner')`).rejects.toThrow("supported club currency");
    expect((await sql`SELECT count(*)::int n FROM clubs`)[0].n).toBe(0);
  });
  it("retries without duplicating a club or restarting the trial", async () => {
    const first = (await create())[0].result;
    const deadline = (await sql`SELECT trial_ends_at FROM club_subscriptions`)[0].trial_ends_at;
    expect((await create())[0].result).toEqual(first);
    expect((await sql`SELECT count(*)::int n FROM clubs`)[0].n).toBe(1);
    expect((await sql`SELECT trial_ends_at FROM club_subscriptions`)[0].trial_ends_at).toEqual(deadline);
  });
  it("rejects South African self-creation", async () => { await expect(create("ZA")).rejects.toThrow("South African clubs"); });
  it("requires a confirmed email", async () => {
    await sql`UPDATE auth.users SET email_confirmed_at=null`;
    await expect(create()).rejects.toThrow("Confirm your email");
  });
  it("cannot claim another club", async () => {
    await sql`INSERT INTO clubs(name,subdomain,created_by) VALUES('Other Club','example-club','11111111-1111-1111-1111-111111111111')`;
    await expect(create()).rejects.toThrow("already in use");
    expect((await sql`SELECT count(*)::int n FROM club_members`)[0].n).toBe(0);
  });
  it("rolls back the club and administrator if trial saving fails", async () => {
    await sql.unsafe("ALTER TABLE club_subscriptions ADD CONSTRAINT fail_trial CHECK (status <> 'trial')");
    try {
      await expect(create()).rejects.toThrow();
      expect((await sql`SELECT count(*)::int n FROM clubs`)[0].n).toBe(0);
      expect((await sql`SELECT count(*)::int n FROM club_members`)[0].n).toBe(0);
    } finally { await sql.unsafe("ALTER TABLE club_subscriptions DROP CONSTRAINT fail_trial"); }
  });
  it("does not allow anonymous or browser callers to invoke the writer", async () => {
    expect((await sql`SELECT has_function_privilege('anon','public.provision_international_club(uuid,text,text,text,text,text)','EXECUTE') a,has_function_privilege('authenticated','public.provision_international_club(uuid,text,text,text,text,text)','EXECUTE') b`)[0]).toEqual({ a: false, b: false });
  });
});
