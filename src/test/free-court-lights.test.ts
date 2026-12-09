import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";

// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.FREE_LIGHTS_TEST_PORT;
const suite = port ? describe : describe.skip;
const dir = "drizzle/migrations";
const files = readdirSync(dir).filter((f) => /_free_court_lights(_permission)?\.sql$/.test(f)).sort().map((f) => `${dir}/${f}`);
if (process.env.FREE_LIGHTS_EXTRA_SQL) files.push(process.env.FREE_LIGHTS_EXTRA_SQL);

const club = "11111111-1111-1111-1111-111111111111";
const noFeeClub = "22222222-2222-2222-2222-222222222222";
const admin = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"; // club admin who was given the Free court lights permission
const plainAdmin = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"; // club admin without it
const adminMember = "10000000-0000-0000-0000-000000000009";
const freeCat = "c0000000-0000-0000-0000-000000000001";
const normalCat = "c0000000-0000-0000-0000-000000000002";
const pensioner = "10000000-0000-0000-0000-000000000001"; // in the free category
const payer = "10000000-0000-0000-0000-000000000002";
const chairman = "10000000-0000-0000-0000-000000000003"; // office bearer, normal category
const otherClubFree = "10000000-0000-0000-0000-000000000004";

suite("free court lights", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: process.env.FREE_LIGHTS_TEST_USER ?? "lovable", max: 1, onnotice: () => {} });
  let n = 0;
  /** One finished lights session: the normal charges are made first, then the club's share is worked out. */
  const play = async (booker: string, opponent: string | null, charges: [string, number][]) => {
    n += 1;
    const booking = `b0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
    const session = `50000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
    await sql`INSERT INTO bookings(id, club_member_id, opponent_member_id) VALUES (${booking}, ${booker}, ${opponent})`;
    await sql`INSERT INTO light_sessions(id, club_id, booking_id, duration_minutes) VALUES (${session}, ${club}, ${booking}, 45)`;
    const ids: string[] = [];
    for (const [member, amount] of charges) {
      const [r] = await sql`INSERT INTO member_credit_transactions(club_id, club_member_id, amount, type, method, status, description, reference)
        VALUES (${club}, ${member}, ${amount}, 'credit', 'system', 'confirmed', 'Court lights – 45min on Court 1', ${booking}) RETURNING id`;
      await sql`INSERT INTO club_journal_entries(club_id, club_member_id, account, debit, credit) VALUES (${club}, ${member}, 'debtors', ${amount}, 0), (${club}, ${member}, 'light_fees_income', 0, ${amount})`;
      ids.push(r.id);
    }
    const [res] = await sql`SELECT free_lights_sponsor(${session}, ${ids}::uuid[]) AS r`;
    return { session, ids, res: res.r as { sponsored: number; amount: number } };
  };
  const owing = async (member: string) =>
    Number((await sql`SELECT COALESCE(sum(debit - credit), 0) AS v FROM club_journal_entries WHERE club_member_id = ${member} AND account = 'debtors'`)[0].v);
  const expense = async () =>
    Number((await sql`SELECT COALESCE(sum(debit - credit), 0) AS v FROM club_journal_entries WHERE account = 'free_court_lights'`)[0].v);
  const as = async (user: string | null) => { await sql.unsafe(`SELECT set_config('request.jwt.claim.sub', '${user ?? ""}', false)`); };

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TYPE public.app_role AS ENUM ('admin','moderator','user');
      CREATE TYPE public.gl_account AS ENUM ('debtors','light_fees_income','free_court_lights');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, light_fee_per_hour numeric);
      CREATE TABLE member_fee_categories(id uuid PRIMARY KEY, club_id uuid);
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, fee_category_id uuid, name text, user_id uuid);
      CREATE TABLE club_permission_roles(id uuid PRIMARY KEY, club_id uuid, permissions text[]);
      CREATE TABLE club_member_permissions(club_member_id uuid, permission_role_id uuid, custom_permissions text[]);
      CREATE TABLE club_offices(club_member_id uuid, club_id uuid, ended_at timestamptz);
      CREATE TABLE club_admins(user_id uuid, club_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY, club_member_id uuid, opponent_member_id uuid);
      CREATE TABLE light_sessions(id uuid PRIMARY KEY, club_id uuid, booking_id uuid, duration_minutes numeric);
      CREATE TABLE member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, amount numeric, type text, method text, status text, confirmed_at timestamptz, description text, reference text, created_at timestamptz DEFAULT now());
      CREATE TABLE club_journal_entries(club_id uuid, club_member_id uuid, account public.gl_account, debit numeric, credit numeric, description text, journal_ref uuid, transaction_id uuid, created_at timestamptz DEFAULT now());
      CREATE TABLE audit_events(club_id uuid, actor_user_id uuid, entity_type text, entity_id uuid, action text, before_data jsonb, after_data jsonb);
      CREATE FUNCTION is_club_admin(_user_id uuid, _club_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM club_admins WHERE user_id=_user_id AND club_id=_club_id) $$;
      CREATE FUNCTION is_club_finance_writer(_user_id uuid, _club_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION is_club_admin_or_permitted(_user_id uuid, _club_id uuid, _permission text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT is_club_admin(_user_id,_club_id) $$;
      CREATE FUNCTION has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    `);
    for (const f of files) await sql.unsafe(readFileSync(f, "utf8"));
    await sql.unsafe(`
      INSERT INTO clubs(id, lights_integration_enabled, light_fee_per_hour) VALUES ('${club}', true, 20), ('${noFeeClub}', true, 0);
      INSERT INTO club_admins VALUES ('${admin}', '${club}'), ('${plainAdmin}', '${club}');
      INSERT INTO member_fee_categories(id, club_id) VALUES ('${freeCat}', '${club}'), ('${normalCat}', '${club}');
      INSERT INTO club_members(id, club_id, fee_category_id, name) VALUES
        ('${pensioner}', '${club}', '${freeCat}', 'Free Fiona'), ('${payer}', '${club}', '${normalCat}', 'Paying Pete'),
        ('${chairman}', '${club}', '${normalCat}', 'Chair Charl'), ('${otherClubFree}', '${noFeeClub}', NULL, 'No Fee Nel');
      INSERT INTO club_offices VALUES ('${chairman}', '${club}', NULL);
      INSERT INTO club_members(id, club_id, name, user_id) VALUES ('${adminMember}', '${club}', 'Admin Ann', '${admin}');
      INSERT INTO club_member_permissions VALUES ('${adminMember}', NULL, ARRAY['free_lights']);
    `);
  });
  afterAll(async () => { await sql.end(); });

  it("is off for everyone until the club switches something on", async () => {
    const r = await play(pensioner, null, [[pensioner, 15]]);
    expect(r.res.sponsored).toBe(0);
    expect(await owing(pensioner)).toBe(15);
  });

  it("only someone given the Free court lights permission can switch it on, and every change is recorded", async () => {
    await as(null);
    await expect(sql`SELECT free_lights_set_category(${freeCat}, true)`).rejects.toThrow(/permission/);
    await as(plainAdmin);
    await expect(sql`SELECT free_lights_set_category(${freeCat}, true)`).rejects.toThrow(/permission/);
    await expect(sql`SELECT free_lights_set_club(${club}, true, NULL)`).rejects.toThrow();
    await expect(sql`SELECT free_lights_set_member(${payer}, true)`).rejects.toThrow();
    await as(admin);
    await sql`SELECT free_lights_set_category(${freeCat}, true)`;
    expect((await sql`SELECT count(*)::int AS c FROM audit_events WHERE action = 'free_lights_category_changed'`)[0].c).toBe(1);
  });

  it("charges the fee and the club carries it, so the member owes nothing more and the use is recorded", async () => {
    const before = await owing(pensioner);
    const r = await play(pensioner, null, [[pensioner, 15]]);
    expect(r.res).toEqual({ sponsored: 1, amount: 15 });
    expect(await owing(pensioner)).toBe(before);
    expect(await expense()).toBe(15);
    const [u] = await sql`SELECT * FROM free_lights_usage(${club}, NULL, NULL) WHERE club_member_id = ${pensioner}`;
    expect([Number(u.sessions), Number(u.minutes), Number(u.amount)]).toEqual([1, 45, 15]);
  });

  it("never carries the same charge twice", async () => {
    const r = await play(pensioner, null, [[pensioner, 10]]);
    const [again] = await sql`SELECT free_lights_sponsor(${r.session}, ${r.ids}::uuid[]) AS r`;
    expect(again.r.sponsored).toBe(0);
    expect(await expense()).toBe(25);
  });

  it("shared game, each on his own share: the club carries only the free member's half", async () => {
    const payerBefore = await owing(payer);
    const freeBefore = await owing(pensioner);
    const r = await play(pensioner, payer, [[pensioner, 7.5], [payer, 7.5]]);
    expect(r.res).toEqual({ sponsored: 1, amount: 7.5 });
    expect(await owing(pensioner)).toBe(freeBefore);
    expect(await owing(payer)).toBe(payerBefore + 7.5);
  });

  it("shared game, whole game free: the club carries both halves when either player qualifies", async () => {
    await sql`SELECT free_lights_set_club(${club}, NULL, 'whole_game')`;
    const payerBefore = await owing(payer);
    const r = await play(payer, pensioner, [[payer, 7.5], [pensioner, 7.5]]);
    expect(r.res).toEqual({ sponsored: 2, amount: 15 });
    expect(await owing(payer)).toBe(payerBefore);
    await sql`SELECT free_lights_set_club(${club}, NULL, 'own_share')`;
  });

  it("holding an office gives no free lights: only the fee category or a per-member override does", async () => {
    const free = async (m: string) => (await sql`SELECT member_free_lights(${m}) AS f`)[0].f;
    expect(await free(chairman)).toBe(false);
    await sql`SELECT free_lights_set_club(${club}, true, NULL)`;
    expect(await free(chairman)).toBe(false);
    expect(await free(pensioner)).toBe(true);
    await sql`SELECT free_lights_set_member(${chairman}, true)`;
    expect(await free(chairman)).toBe(true);
    await sql`SELECT free_lights_set_member(${chairman}, NULL)`;
    expect(await free(chairman)).toBe(false);
    expect(await free(payer)).toBe(false);
    await sql`SELECT free_lights_set_member(${payer}, true)`;
    expect(await free(payer)).toBe(true);
    await sql`SELECT free_lights_set_member(${payer}, NULL)`;
  });

  it("never applies at a club that does not charge light fees", async () => {
    await sql`UPDATE club_members SET free_lights_override = true WHERE id = ${otherClubFree}`;
    expect((await sql`SELECT member_free_lights(${otherClubFree}) AS f`)[0].f).toBe(false);
  });
});
