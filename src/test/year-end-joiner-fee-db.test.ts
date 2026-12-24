import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Owner rule (Willem, 24 Dec 2026): a member joining in the last month before renewal is
// invoiced once, for the new year — never a full year now and again for the next year.
const port = process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const club = id(1), soon = id(10), later = id(11);

suite("year-end joiner membership fee (isolated PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const fees = (m: string) => sql`select fee_label, season_year::int, auto_seeded from club_member_fee_payments where club_member_id=${m} order by season_year`;
  const thisYear = async () => (await sql`select extract(year from (now() at time zone 'Africa/Johannesburg'))::int y`)[0].y as number;

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
      CREATE TYPE app_role AS ENUM ('admin','moderator','user');
      CREATE FUNCTION is_club_chairman(u uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION has_role(u uuid, r app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, role text, fee_category_id uuid, joined_at timestamptz);
      CREATE TABLE league_associations(club_id uuid, abbreviation text, active boolean);
      CREATE TABLE member_fee_categories(id uuid PRIMARY KEY, club_id uuid, name text, annual_fee numeric, active boolean, due_month int, due_day int);
      CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, fee_type text, fee_label text, amount numeric,
        paid boolean, paid_at timestamptz, season_year int, auto_seeded boolean DEFAULT false, UNIQUE(club_member_id, fee_type, fee_label, season_year));
      CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fee_payment_id uuid, account text, debit numeric, credit numeric, description text);
    `);
    await sql.unsafe(readFileSync(process.env.YEAR_END_JOINER_SQL ?? "drizzle/migrations/0791_year_end_joiner_single_membership_fee.sql", "utf8"));
    await sql.unsafe(`CREATE TRIGGER t AFTER INSERT ON club_member_fee_payments FOR EACH ROW EXECUTE FUNCTION replace_auto_seeded_membership_fee();`);
  });
  beforeEach(async () => {
    // "soon" renews at the start of next month (the joiner is in the final month); "later" renews in six months.
    await sql.unsafe(`TRUNCATE club_members, league_associations, member_fee_categories, club_member_fee_payments, club_journal_entries;
      INSERT INTO league_associations VALUES('${club}','NSA',true);
      INSERT INTO member_fee_categories VALUES
        ('${soon}','${club}','Premium',2580,true,extract(month from (now() at time zone 'Africa/Johannesburg')::date + interval '1 month')::int,1),
        ('${later}','${club}','Day',1850,true,extract(month from (now() at time zone 'Africa/Johannesburg')::date + interval '6 months')::int,1);`);
  });
  afterAll(async () => { await sql.end(); });

  it("adds no current-year fee for a member joining in the last month before renewal", async () => {
    await sql`insert into club_members values(${id(20)},${club},'member',${soon},now())`;
    await sql`select seed_member_default_fees(${id(20)})`;
    expect(await fees(id(20))).toEqual([]);
  });

  it("still adds the usual current-year fee for a member joining earlier in the year", async () => {
    await sql`insert into club_members values(${id(21)},${club},'member',${later},now())`;
    await sql`select seed_member_default_fees(${id(21)})`;
    expect(await fees(id(21))).toEqual([{ fee_label: "Club – Day", season_year: await thisYear(), auto_seeded: true }]);
  });

  it("still adds the current-year fee for a long-standing member loaded during the last month", async () => {
    await sql`insert into club_members values(${id(22)},${club},'member',${soon},now() - interval '3 years')`;
    await sql`select seed_member_default_fees(${id(22)})`;
    expect(await fees(id(22))).toEqual([{ fee_label: "Club – Premium", season_year: await thisYear(), auto_seeded: true }]);
  });

  it("replaces a leftover automatic fee and its ledger lines when the next-season joining fee is raised", async () => {
    const y = await thisYear();
    const [old] = await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year,auto_seeded)
      values(${id(23)},'club','Club – Premium',2580,true,${y},true) returning id`;
    await sql`insert into club_journal_entries(fee_payment_id,account,debit,credit,description) values
      (${old.id},'debtors',2580,0,'Fee raised: Club – Premium'),(${old.id},'membership_income',0,2580,'Fee raised: Club – Premium')`;
    await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year)
      values(${id(23)},'club','Club Membership (Premium) — Full year (covers next season)',2580,false,${y + 1})`;
    expect(await fees(id(23))).toEqual([{ fee_label: "Club Membership (Premium) — Full year (covers next season)", season_year: y + 1, auto_seeded: false }]);
    expect(await sql`select 1 from club_journal_entries`).toHaveLength(0);
  });

  it("keeps last year's automatic fee when an ordinary fee for the following year is added", async () => {
    const y = await thisYear();
    await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year,auto_seeded) values(${id(24)},'club','Club – Premium',2580,true,${y},true)`;
    await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year) values(${id(24)},'club','Club Membership (Premium)',2580,false,${y + 1})`;
    expect(await fees(id(24))).toHaveLength(2);
  });
});
