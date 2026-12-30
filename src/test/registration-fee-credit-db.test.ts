import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Only an empty, disposable local database. Never use hosted club rows.
const socket = process.env.REG_CREDIT_TEST_SOCKET;
const club = "00000000-0000-4000-8000-000000000001";
const plainClub = "00000000-0000-4000-8000-000000000002";
const member = "10000000-0000-4000-8000-000000000001";
const second = "10000000-0000-4000-8000-000000000002";
const other = "10000000-0000-4000-8000-000000000003";
const migration = () => {
  const name = readdirSync("drizzle/migrations").find((f) => f.endsWith("registration_fee_lights_credit.sql"));
  return readFileSync(process.env.REG_CREDIT_TEST_SQL ?? `drizzle/migrations/${name}`, "utf8");
};

class Rollback extends Error {}

describe.skipIf(!socket)("Registration fee with included court lights credit", () => {
  it("gives the club's chosen credit once when the registration fee is paid, without bank movement", async () => {
    const sql = postgres({ host: socket, port: Number(process.env.REG_CREDIT_TEST_PORT ?? 55440), user: "lovable", database: "postgres", max: 1, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`
          DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
          END $$;
          CREATE SCHEMA IF NOT EXISTS auth;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
          CREATE TYPE public.gl_account AS ENUM ('debtors','membership_income','bank_current');
          CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid);
          CREATE FUNCTION is_club_finance_writer(_u uuid, _c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
          CREATE FUNCTION is_club_admin(_u uuid, _c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
          CREATE TABLE national_body_fees(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, body_name text, abbreviation text,
            fee_annual numeric, fee_type text, active boolean DEFAULT true, rate_season_year int);
          CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, fee_type text, fee_label text,
            amount numeric, paid boolean DEFAULT false, season_year int);
          CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, fee_payment_id uuid,
            account gl_account, debit numeric DEFAULT 0, credit numeric DEFAULT 0, description text, journal_ref uuid, transaction_id uuid,
            reverses_journal_ref uuid, created_at timestamptz DEFAULT now());
          CREATE TABLE member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, amount numeric,
            type text, method text, status text, confirmed_at timestamptz, description text, reference text);
          INSERT INTO club_members VALUES ('${member}', '${club}'), ('${second}', '${club}'), ('${other}', '${plainClub}');
        `);
        await tx.unsafe(migration());
        // Every club starts without a credit.
        await tx`INSERT INTO national_body_fees(club_id, body_name, abbreviation, fee_annual, fee_type, rate_season_year) VALUES
          (${club}, 'Registration', '', 300, 'registration', 2027), (${plainClub}, 'Registration', '', 300, 'registration', 2027)`;
        expect((await tx`SELECT sum(account_credit_on_payment)::int AS c FROM national_body_fees`)[0].c).toBe(0);
        // Uitsig 2027: R300 new member administration fee carries a R100 lights credit.
        await tx`UPDATE national_body_fees SET account_credit_on_payment = 100 WHERE club_id = ${club}`;
        await expect(tx.savepoint((sp) => sp`UPDATE national_body_fees SET account_credit_on_payment = -1 WHERE club_id = ${club}`)).rejects.toThrow();

        const fee = async (m: string, patch: Record<string, unknown> = {}) =>
          (await tx`INSERT INTO club_member_fee_payments ${tx({ club_member_id: m, fee_type: "registration", fee_label: "Registration", amount: 300, season_year: 2027, ...patch })} RETURNING id`)[0].id as string;
        const pay = (id: string, paid = true) => tx`UPDATE club_member_fee_payments SET paid = ${paid} WHERE id = ${id}`;
        const credit = async (m: string) => Number((await tx`SELECT COALESCE(sum(CASE WHEN type = 'debit' THEN amount ELSE -amount END), 0) AS c FROM member_credit_transactions WHERE club_member_id = ${m}`)[0].c);
        const ledger = async (account: string) => Number((await tx`SELECT COALESCE(sum(debit - credit), 0) AS v FROM club_journal_entries WHERE account = ${account}::gl_account`)[0].v);

        // Nothing while the fee is unpaid; R100 once it is paid, and only once.
        const reg = await fee(member);
        expect(await credit(member)).toBe(0);
        await pay(reg);
        expect(await credit(member)).toBe(100);
        await tx`SELECT registration_fee_credit_grant(${reg})`;
        expect(await credit(member)).toBe(100);
        // The R100 moves out of income onto the member account; the bank is not touched.
        expect(await ledger("membership_income")).toBe(100);
        expect(await ledger("debtors")).toBe(-100);
        expect(await ledger("bank_current")).toBe(0);

        // Undoing the payment takes it back; paying again gives it once more.
        await pay(reg, false);
        expect(await credit(member)).toBe(0);
        expect(await ledger("membership_income")).toBe(0);
        await pay(reg);
        expect(await credit(member)).toBe(100);

        // Other fees, an older year's registration fee and a differently named fee earn nothing.
        for (const patch of [{ fee_type: "renewal" }, { season_year: 2026, amount: 80 }, { fee_label: "Locker" }]) await pay(await fee(second, patch));
        expect(await credit(second)).toBe(0);
        // The credit is never more than the fee paid.
        await pay(await fee(second, { amount: 60 }));
        expect(await credit(second)).toBe(60);
        // A club that has not set a credit.
        await pay(await fee(other));
        expect(await credit(other)).toBe(0);
        throw new Rollback();
      }).catch((e) => { if (!(e instanceof Rollback)) throw e; });
    } finally {
      await sql.end();
    }
  });
});
