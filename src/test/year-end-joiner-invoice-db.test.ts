import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Owner rule (Willem, 24 Dec 2026): a member joining in the last month before renewal pays only
// the registration fee. If the club already issued the new year's invoices to the others, his is
// issued when he is approved; if not, he is invoiced with the others.
const port = process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const club = id(1), premium = id(10), other = id(50), joiner = id(60);

suite("year-end joiner renewal invoice (isolated PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const invoices = () => sql`select fee_type, fee_label, amount::float8 amount, paid, invoice_number, invoice_email_status,
      invoice_renewal_date::text renewal, invoice_due_date::text due
    from club_member_fee_payments where club_member_id=${joiner} order by created_at`;
  const season = async () => (await sql`select extract(year from date_trunc('month', (now() at time zone 'Africa/Johannesburg')::date + interval '1 month'))::int y`)[0].y as number;
  const othersInvoiced = async () => {
    const y = await season();
    await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year,invoice_number)
      values(${other},'renewal',${`Renewal Fees ${y} — Premium`},2580,false,${y},'INV-0001')`;
  };
  const approve = () => sql`update club_members set is_pending_approval=false, approved_at=now() where id=${joiner}`;

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE FUNCTION is_club_chairman(u uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION _fee_payment_due_date(r date, m int, d int) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT (r + interval '1 month' - interval '1 day')::date $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, fee_reminder_days_before int, next_invoice_seq int);
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, role text, status text DEFAULT 'active', fee_category_id uuid, joined_at timestamptz,
        is_pending_approval boolean DEFAULT false, approved_at timestamptz, billing_exempt boolean DEFAULT false);
      CREATE TABLE club_family_members(club_member_id uuid, is_new_member boolean, status text);
      CREATE TABLE member_fee_categories(id uuid PRIMARY KEY, club_id uuid, name text, annual_fee numeric, active boolean, due_month int, due_day int,
        payment_due_month int, payment_due_day int, pro_rate boolean);
      CREATE TABLE chairman_action_context(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, member_id uuid, action text);
      CREATE TABLE national_body_fees(club_id uuid, fee_type text, active boolean, fee_annual numeric, body_name text, abbreviation text);
      CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, fee_type text, fee_label text, amount numeric,
        paid boolean, season_year int, invoice_number text, invoice_due_date date, invoice_renewal_date date, invoice_send_date date,
        invoice_email_status text, invoice_batch_id uuid, created_at timestamptz DEFAULT clock_timestamp(),
        UNIQUE(club_member_id, fee_type, fee_label, season_year));
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0792_year_end_joiner_registration_only.sql", "utf8"));
  });
  beforeEach(async () => {
    // Premium renews on the 1st of next month, so anyone joining today is in the final month.
    await sql.unsafe(`TRUNCATE clubs, club_members, club_family_members, member_fee_categories, club_member_fee_payments;
      INSERT INTO clubs VALUES('${club}', 14, 7);
      INSERT INTO member_fee_categories VALUES('${premium}','${club}','Premium',2580,true,
        extract(month from (now() at time zone 'Africa/Johannesburg')::date + interval '1 month')::int,1,null,null,true);
      INSERT INTO club_members(id,club_id,role,fee_category_id,joined_at) VALUES('${other}','${club}','member','${premium}',now() - interval '2 years');
      INSERT INTO club_members(id,club_id,role,fee_category_id,joined_at,is_pending_approval) VALUES('${joiner}','${club}','member','${premium}',now(),true);`);
  });
  afterAll(async () => { await sql.end(); });

  it("issues nothing at approval while the club has not invoiced the others yet", async () => {
    await approve();
    expect(await invoices()).toEqual([]);
  });

  it("issues the new year's invoice at approval when the others already have theirs", async () => {
    await othersInvoiced();
    const y = await season();
    await approve();
    const rows = await invoices();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fee_type: "renewal", fee_label: `Renewal Fees ${y} — Premium`, amount: 2580, paid: false,
      invoice_number: `INV-${y}-00007`, invoice_email_status: "pending" });
    expect(rows[0].renewal.slice(0, 4)).toBe(String(y));
  });

  it("never issues a second invoice for the same year", async () => {
    await othersInvoiced();
    await approve();
    await sql`select _year_end_joiner_issue_invoice(${joiner})`;
    await sql`update club_members set is_pending_approval=true where id=${joiner}`;
    await approve();
    expect(await invoices()).toHaveLength(1);
  });

  it("issues nothing while the application is still pending", async () => {
    await othersInvoiced();
    await sql`select _year_end_joiner_issue_invoice(${joiner})`;
    expect(await invoices()).toEqual([]);
  });

  it("leaves a member alone who already holds a membership fee for the new year", async () => {
    await othersInvoiced();
    const y = await season();
    await sql`insert into club_member_fee_payments(club_member_id,fee_type,fee_label,amount,paid,season_year)
      values(${joiner},'club','Club Membership (Premium) — Full year (covers next season)',2580,true,${y})`;
    await approve();
    expect((await invoices()).map((r) => r.fee_type)).toEqual(["club"]);
  });

  it("issues nothing for someone who joined earlier in the year", async () => {
    await othersInvoiced();
    await sql`update club_members set joined_at = now() - interval '4 months' where id=${joiner}`;
    await approve();
    expect(await invoices()).toEqual([]);
  });

  it("issues the invoice when a membership type is chosen for an already approved new member", async () => {
    await othersInvoiced();
    await sql`update club_members set fee_category_id=null where id=${joiner}`;
    await approve();
    expect(await invoices()).toEqual([]);
    await sql`update club_members set fee_category_id=${premium} where id=${joiner}`;
    expect(await invoices()).toHaveLength(1);
  });
});
