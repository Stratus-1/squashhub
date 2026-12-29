import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { longDate, notYetDueInvoices, payByLabel, paymentDueDate, renewalInvoiceDate } from "@/lib/invoices/invoice-date";

describe("renewal invoice date (owner rule, 11 Dec 2026)", () => {
  it("an invoice sent in December for a 1 January renewal is dated 1 January", () => {
    expect(renewalInvoiceDate("2026-12-11", "2027-01-01")).toBe("2027-01-01");
    expect(renewalInvoiceDate("2026-12-09T09:48:48Z", "2027-01-01")).toBe("2027-01-01");
  });
  it("an invoice sent on or after its renewal date carries the day it went out", () => {
    expect(renewalInvoiceDate("2027-01-01", "2027-01-01")).toBe("2027-01-01");
    expect(renewalInvoiceDate("2027-02-15", "2027-01-01")).toBe("2027-02-15");
  });
  it("copes with a missing date", () => {
    expect(renewalInvoiceDate("2026-12-11", null)).toBe("2026-12-11");
    expect(renewalInvoiceDate(null, "2027-01-01")).toBe("2027-01-01");
  });
});

describe("payment due date after the renewal date (owner rule, 14 Dec 2026)", () => {
  it("Uitsig: renews 1 January, due 31 January", () => {
    expect(paymentDueDate("2027-01-01", 1, 31)).toBe("2027-01-31");
  });
  it("Durbanville: renews 2 January, due the end of February, 29 February in a leap year", () => {
    expect(paymentDueDate("2027-01-02", 2, 31)).toBe("2027-02-28");
    expect(paymentDueDate("2028-01-02", 2, 31)).toBe("2028-02-29");
  });
  it("a due month before the renewal month falls in the following year", () => {
    expect(paymentDueDate("2027-11-01", 1, 31)).toBe("2028-01-31");
  });
  it("no due date chosen means payable on the renewal date", () => {
    expect(paymentDueDate("2027-01-01", null, null)).toBe("2027-01-01");
  });
  it("words the dates for invoices and the Fees page", () => {
    expect(longDate("2027-01-31")).toBe("31 January 2027");
    expect(payByLabel(1, 31)).toBe("31 Jan");
    expect(payByLabel(2, 31)).toBe("end Feb");
  });
});

describe("an invoice does not affect the member account until its due date", () => {
  const inv = { id: "a", paid: false, amount: 2580, invoice_issued_at: "2026-12-14T08:00:00Z", invoice_due_date: "2027-01-31" };
  it("is excluded before the due date and counts from the due date", () => {
    expect(notYetDueInvoices([inv], "2026-12-20")).toHaveLength(1);
    expect(notYetDueInvoices([inv], "2027-01-30")).toHaveLength(1);
    expect(notYetDueInvoices([inv], "2027-01-31")).toHaveLength(0);
    expect(notYetDueInvoices([inv], "2027-02-01")).toHaveLength(0);
  });
  it("paid invoices and invoices not yet sent are not part of it", () => {
    expect(notYetDueInvoices([{ ...inv, paid: true }, { ...inv, invoice_issued_at: null }], "2026-12-20")).toHaveLength(0);
  });
  it.each(["CSIR", "Uitsig"])("shows %s's issued January invoice in December even before emailing, retaining its amount and dates", (club) => {
    const invoice = {
      ...inv, fee_label: `${club} membership`, invoice_number: "INV-2027-001",
      invoice_renewal_date: "2027-01-01", invoice_email_sent_at: null,
    };
    const visible = notYetDueInvoices([invoice], "2026-12-29");
    expect(visible).toEqual([invoice]);
    expect(longDate(visible[0].invoice_renewal_date)).toBe("1 January 2027");
    expect(longDate(visible[0].invoice_due_date)).toBe("31 January 2027");
    expect(visible[0].amount).toBe(2580);
  });
  it("moves an invoice out of the future-due display on its due date without changing the invoice", () => {
    const invoices = [inv];
    expect(notYetDueInvoices(invoices, "2027-01-30")).toEqual([inv]);
    expect(notYetDueInvoices(invoices, "2027-01-31")).toEqual([]);
    expect(invoices).toEqual([{ id: "a", paid: false, amount: 2580, invoice_issued_at: "2026-12-14T08:00:00Z", invoice_due_date: "2027-01-31" }]);
  });
});

// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.RENEWAL_DATE_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const member = "10000000-0000-0000-0000-000000000001";

suite("renewal invoices post to the ledger on their renewal date", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  beforeAll(async () => {
    await sql.unsafe(`
      CREATE ROLE authenticated; CREATE ROLE anon;
      CREATE TYPE public.gl_account AS ENUM ('debtors','membership_income','league_fees_income','national_body_income','bar_income','tournament_income','visitor_income','bank_current');
      CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, fee_category_id uuid);
      CREATE TABLE member_fee_categories(id uuid, club_id uuid, name text, annual_fee numeric, monthly_fee numeric);
      CREATE TABLE audit_events(club_id uuid, actor_label text, action text, entity_type text, entity_id uuid, reason text, before_data jsonb, after_data jsonb);
      CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, fee_type text, fee_label text, amount numeric, paid boolean DEFAULT false, is_pass_through boolean DEFAULT false, invoice_number text, invoice_issued_at timestamptz, invoice_due_date date, invoice_renewal_date date, recurring_rate_applied_at timestamptz);
      CREATE TABLE club_journal_entries(club_id uuid, club_member_id uuid, fee_payment_id uuid, account public.gl_account, debit numeric, credit numeric, description text, journal_ref uuid, created_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO club_members(id, club_id) VALUES('${member}','${club}');
    `);
    await sql.unsafe(readFileSync("drizzle/migrations/0656_renewal_invoices_dated_on_renewal_date.sql", "utf8"));
    const renewalDates = readFileSync("drizzle/migrations/0688_membership_renewal_date_and_payment_due_date.sql", "utf8");
    await sql.unsafe(renewalDates.slice(renewalDates.indexOf("DO $$", renewalDates.indexOf("-- The club\'s books")), renewalDates.indexOf("  -- Player app:")) + "END $$;");
    await sql.unsafe(readFileSync("drizzle/migrations/0796_renewal_account_post_on_generation.sql", "utf8"));
    await sql.unsafe(`
      CREATE TRIGGER trg_journal_fee_assessment AFTER INSERT ON club_member_fee_payments FOR EACH ROW EXECUTE FUNCTION journal_fee_assessment();
      CREATE TRIGGER trg_journal_fee_issued AFTER UPDATE OF invoice_issued_at ON club_member_fee_payments FOR EACH ROW EXECUTE FUNCTION journal_fee_issued();
    `);
  });
  afterAll(async () => { await sql.end(); });
  const dates = async (id: string) =>
    (await sql`SELECT DISTINCT (created_at AT TIME ZONE 'Africa/Johannesburg')::date::text AS d FROM club_journal_entries WHERE fee_payment_id = ${id}`).map((r) => r.d);
  const today = async () => (await sql`SELECT (now() AT TIME ZONE 'Africa/Johannesburg')::date::text AS d`)[0].d;
  const nextJan = async () => (await sql`SELECT make_date(extract(year FROM now() AT TIME ZONE 'Africa/Johannesburg')::int + 1, 1, 1)::text AS d`)[0].d;

  it("a generated renewal posts immediately dated 1 January and later emailing does not duplicate it", async () => {
    const jan = await nextJan();
    const [f] = await sql`INSERT INTO club_member_fee_payments(club_member_id, fee_type, fee_label, amount, invoice_due_date, invoice_number) VALUES(${member}, 'renewal', 'Renewal Fees — Premium', 2580, ${jan}, 'INV-NEW') RETURNING id`;
    expect(await dates(f.id)).toEqual([jan]);
    expect((await sql`SELECT invoice_issued_at FROM club_member_fee_payments WHERE id=${f.id}`)[0].invoice_issued_at).not.toBeNull();
    await sql`UPDATE club_member_fee_payments SET invoice_issued_at = now() WHERE id = ${f.id}`;
    expect(await dates(f.id)).toEqual([jan]);
    const [t] = await sql`SELECT sum(debit) dr, sum(credit) cr FROM club_journal_entries WHERE fee_payment_id = ${f.id}`;
    expect([Number(t.dr), Number(t.cr)]).toEqual([2580, 2580]);
    expect(await sql`SELECT 1 FROM club_journal_entries WHERE fee_payment_id=${f.id}`).toHaveLength(2);
  });

  it("generation dates the debit on renewal, not the later payment due date", async () => {
    const jan = await nextJan();
    const due = jan.slice(0, 8) + "31";
    const [f] = await sql`INSERT INTO club_member_fee_payments(club_member_id, fee_type, fee_label, amount, invoice_number, invoice_renewal_date, invoice_due_date)
      VALUES(${member}, 'renewal', 'Renewal Fees — Scholar', 1045, 'INV-SCHOLAR', ${jan}, ${due}) RETURNING id, invoice_issued_at, invoice_due_date`;
    expect(await dates(f.id)).toEqual([jan]);
    expect(notYetDueInvoices([{ paid: false, amount: 1045, invoice_issued_at: f.invoice_issued_at.toISOString(), invoice_due_date: due }], jan)).toHaveLength(1);
    expect(notYetDueInvoices([{ paid: false, amount: 1045, invoice_issued_at: f.invoice_issued_at.toISOString(), invoice_due_date: due }], due)).toHaveLength(0);
  });

  it("a renewal invoice issued after its renewal date keeps the day it was issued", async () => {
    const [f] = await sql`INSERT INTO club_member_fee_payments(club_member_id, fee_type, fee_label, amount, invoice_due_date) VALUES(${member}, 'renewal', 'Renewal Fees — Day', 1850, CURRENT_DATE - 10) RETURNING id`;
    expect(await dates(f.id)).toEqual([await today()]);
  });

  it("other fees are never moved to a later date", async () => {
    const jan = await nextJan();
    const [f] = await sql`INSERT INTO club_member_fee_payments(club_member_id, fee_type, fee_label, amount, invoice_due_date, invoice_issued_at) VALUES(${member}, 'tournament_entry', 'Champs entry', 310, ${jan}, now()) RETURNING id`;
    expect(await dates(f.id)).toEqual([await today()]);
  });
});
