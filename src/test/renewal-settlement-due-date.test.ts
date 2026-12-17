import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Explicit opt-in to an empty disposable PostgreSQL instance; never hosted data.
const port = process.env.RENEWAL_SETTLEMENT_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "10000000-0000-0000-0000-000000000001";
const member = "10000000-0000-0000-0000-000000000002";
const fee = "10000000-0000-0000-0000-000000000003";

suite("automatic renewal settlement waits for the payment due date", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });

  beforeAll(async () => {
    await sql.unsafe(`
      CREATE ROLE authenticated; CREATE ROLE anon;
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid);
      CREATE TABLE club_member_fee_payments(
        id uuid PRIMARY KEY, club_member_id uuid, fee_type text, amount numeric,
        paid boolean DEFAULT false, paid_at timestamptz, settled_from_wallet boolean DEFAULT false,
        invoice_issued_at timestamptz, invoice_due_date date, created_at timestamptz DEFAULT now()
      );
      CREATE TABLE club_journal_entries(
        club_id uuid, club_member_id uuid, fee_payment_id uuid, account text,
        credit numeric, reverses_journal_ref uuid, journal_ref uuid DEFAULT gen_random_uuid(),
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE gobook_lights_topups(
        club_member_id uuid, method text, amount numeric, status text, created_at timestamptz DEFAULT now()
      );
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0740_renewal_settlement_waits_for_due_date.sql", "utf8"));
  });

  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE club_journal_entries, gobook_lights_topups, club_member_fee_payments, club_members;
      INSERT INTO club_members(id, club_id) VALUES('${member}', '${club}');
      INSERT INTO club_member_fee_payments(
        id, club_member_id, fee_type, amount, invoice_issued_at, invoice_due_date
      ) VALUES(
        '${fee}', '${member}', 'renewal', 2580, now() - interval '1 day',
        (now() AT TIME ZONE 'Africa/Johannesburg')::date + 1
      );
      INSERT INTO club_journal_entries(club_id, club_member_id, account, credit)
      VALUES('${club}', '${member}', 'debtors', 3000);
    `);
  });

  afterAll(async () => { await sql.end(); });

  it("does not treat member-account credit as an invoice payment before the due date", async () => {
    const [result] = await sql`SELECT public._settle_member_renewal_invoices(${member}) AS settled`;
    expect(result.settled).toBe(0);
    const [row] = await sql`SELECT paid, settled_from_wallet FROM club_member_fee_payments WHERE id = ${fee}`;
    expect(row).toEqual({ paid: false, settled_from_wallet: false });
  });

  it("can settle the renewal on its payment due date", async () => {
    await sql`UPDATE club_member_fee_payments SET invoice_due_date = (now() AT TIME ZONE 'Africa/Johannesburg')::date WHERE id = ${fee}`;
    const [result] = await sql`SELECT public._settle_member_renewal_invoices(${member}) AS settled`;
    expect(result.settled).toBe(1);
    const [row] = await sql`SELECT paid, settled_from_wallet FROM club_member_fee_payments WHERE id = ${fee}`;
    expect(row).toEqual({ paid: true, settled_from_wallet: true });
  });
});
