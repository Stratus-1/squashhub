import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Owner-reported 24 Dec 2026: a recurring arrangement's first payment appeared
// twice on the member statement. One first charge must be recorded once.
// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.RECURRING_FIRST_PAYMENT_TEST_PORT;
const file = process.env.RECURRING_FIRST_PAYMENT_SQL ?? "drizzle/migrations/0797_recurring_first_payment_once.sql";
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const member = "10000000-0000-0000-0000-000000000001";
const mandate = "20000000-0000-0000-0000-000000000001";
const fee = "30000000-0000-0000-0000-000000000001";

suite("a recurring first payment is recorded once", () => {
  const opts = { host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", onnotice: () => {} };
  const sql = postgres({ ...opts, max: 1 });
  const other = postgres({ ...opts, max: 1 });

  beforeAll(async () => {
    await sql.unsafe(`
      CREATE TYPE public.gl_account AS ENUM ('debtors','bank_current','gateway_fees');
      CREATE TABLE stitch_mandates(id uuid PRIMARY KEY, club_id uuid, club_member_id uuid, user_id uuid, status text, mandate_type text, stitch_mandate_id text, initial_amount_cents int, max_amount_cents int, initial_payment_tx_id uuid, authorised_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE stitch_collections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, mandate_id uuid, club_member_id uuid, fee_payable_id uuid, amount_cents int, status text, submitted_at timestamptz, settled_at timestamptz, retry_of uuid, posted_at timestamptz, gateway text DEFAULT 'stitch', created_at timestamptz DEFAULT now());
      CREATE TABLE member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_id uuid, club_member_id uuid, amount numeric, type text, method text, status text, description text, reference text, created_at timestamptz, confirmed_at timestamptz);
      CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY, club_member_id uuid, fee_label text, amount numeric, paid boolean DEFAULT false, paid_at timestamptz, created_at timestamptz DEFAULT now());
      CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, fee_payment_id uuid, transaction_id uuid, account public.gl_account, debit numeric, credit numeric, description text, journal_ref uuid, created_at timestamptz NOT NULL DEFAULT now());
      CREATE FUNCTION post_gateway_fee(_club uuid, _ref uuid, _amount numeric, _desc text, _member uuid) RETURNS numeric LANGUAGE plpgsql AS $f$
      BEGIN
        IF EXISTS (SELECT 1 FROM club_journal_entries WHERE journal_ref = _ref AND account = 'gateway_fees') THEN RETURN 0; END IF;
        INSERT INTO club_journal_entries(club_id, club_member_id, journal_ref, account, debit, credit, description)
        VALUES (_club, _member, _ref, 'gateway_fees', 6.52, 0, _desc), (_club, _member, _ref, 'bank_current', 0, 6.52, _desc);
        RETURN 6.52;
      END $f$;
    `);
    await sql.unsafe(readFileSync(file, "utf8"));
  });
  afterAll(async () => { await sql.end(); await other.end(); });

  // Tian's case: R1,620 outstanding, R210 first instalment.
  beforeEach(async () => {
    await sql.unsafe(`
      TRUNCATE stitch_mandates, stitch_collections, member_credit_transactions, club_member_fee_payments, club_journal_entries;
      INSERT INTO club_member_fee_payments(id, club_member_id, fee_label, amount) VALUES ('${fee}','${member}','Opening outstanding balance',1620);
      INSERT INTO stitch_mandates(id, club_id, club_member_id, status, mandate_type, stitch_mandate_id, initial_amount_cents, max_amount_cents)
      VALUES ('${mandate}','${club}','${member}','pending','subscription','sub-1',21000,21000);
    `);
  });

  const confirmation = async (extra: Record<string, unknown> = {}) => {
    const [row] = await sql`INSERT INTO stitch_collections ${sql({ club_id: club, mandate_id: mandate, club_member_id: member, amount_cents: 21000, status: "paid", settled_at: new Date(), ...extra })} RETURNING id`;
    return row.id as string;
  };
  const activate = () => sql`UPDATE stitch_mandates SET status = 'active', authorised_at = now() WHERE id = ${mandate}`;
  const recorded = async () => {
    const [r] = await sql`
      SELECT (SELECT COALESCE(sum(credit), 0) FROM club_journal_entries WHERE account = 'debtors')::float AS paid,
             (SELECT COALESCE(sum(debit), 0) FROM club_journal_entries WHERE account = 'gateway_fees')::float AS gateway_fee,
             (SELECT amount FROM club_member_fee_payments WHERE id = ${fee})::float AS still_owed`;
    return r;
  };
  const once = { paid: 210, gateway_fee: 6.52, still_owed: 1410 };

  it("payment confirmation first, activation afterwards (Tian Louw, Nelspruit)", async () => {
    const col = await confirmation();
    await sql`SELECT record_collection_payment(${col})`;
    await activate();
    const [{ r }] = await sql`SELECT record_mandate_initial_payment(${mandate}) AS r`;
    expect(r).toMatchObject({ already: true, reason: "collection_recorded" });
    expect(await recorded()).toEqual(once);
    expect((await sql`SELECT initial_payment_tx_id FROM stitch_mandates`)[0].initial_payment_tx_id).toBe(col);
  });

  it("activation first, the payment confirmation afterwards", async () => {
    await activate();
    await sql`SELECT record_mandate_initial_payment(${mandate})`;
    const col = await confirmation();
    const [{ r }] = await sql`SELECT record_collection_payment(${col}) AS r`;
    expect(r).toMatchObject({ already: true, reason: "initial_charge_recorded" });
    expect(await recorded()).toEqual(once);
    expect((await sql`SELECT posted_at FROM stitch_collections`)[0].posted_at).not.toBeNull();
  });

  it("two activation reports at the same moment (William Mollentze, Uitsig)", async () => {
    await activate();
    await Promise.all([
      sql`SELECT record_mandate_initial_payment(${mandate})`,
      other`SELECT record_mandate_initial_payment(${mandate})`,
    ]);
    expect(await recorded()).toEqual(once);
  });

  it("a scheduled monthly collection after the first charge is still recorded", async () => {
    await activate();
    await sql`SELECT record_mandate_initial_payment(${mandate})`;
    const col = await confirmation({ submitted_at: new Date() });
    await sql`SELECT record_collection_payment(${col})`;
    expect(await recorded()).toEqual({ paid: 420, gateway_fee: 13.04, still_owed: 1200 });
  });

  it("a later unscheduled payment is still recorded", async () => {
    await sql`UPDATE stitch_mandates SET status = 'active', authorised_at = now() - interval '30 days' WHERE id = ${mandate}`;
    await sql`SELECT record_mandate_initial_payment(${mandate})`;
    const col = await confirmation();
    await sql`SELECT record_collection_payment(${col})`;
    expect(await recorded()).toEqual({ paid: 420, gateway_fee: 13.04, still_owed: 1200 });
  });

  it("the same confirmation delivered again changes nothing", async () => {
    const col = await confirmation();
    await sql`SELECT record_collection_payment(${col})`;
    await sql`SELECT record_collection_payment(${col})`;
    expect(await recorded()).toEqual(once);
  });
});
