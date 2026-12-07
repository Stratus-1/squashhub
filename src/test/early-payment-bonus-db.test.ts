import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Only an empty, disposable local database. Never use hosted club rows.
const socket = process.env.EARLY_BONUS_TEST_SOCKET;
const club = "00000000-0000-4000-8000-000000000001";
const offClub = "00000000-0000-4000-8000-000000000002";
const treasurer = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const member = "10000000-0000-4000-8000-000000000001";
const parent = "10000000-0000-4000-8000-000000000002";
const child = "10000000-0000-4000-8000-000000000003";
const offMember = "10000000-0000-4000-8000-000000000004";

class Rollback extends Error {}

describe.skipIf(!socket)("Early payment bonus", () => {
  it("credits the member account once for an annual fee paid in full by the date, as a club expense", async () => {
    const sql = postgres({ host: socket, port: Number(process.env.EARLY_BONUS_TEST_PORT ?? 55439), user: "lovable", database: "postgres", max: 1, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`
          DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
          END $$;
          CREATE SCHEMA IF NOT EXISTS auth;
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
          CREATE TYPE public.gl_account AS ENUM ('debtors','membership_income','bank_current','early_payment_bonus');
          CREATE TABLE clubs(id uuid PRIMARY KEY);
          CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, name text);
          CREATE TABLE finance_users(user_id uuid, club_id uuid);
          CREATE FUNCTION is_club_finance_writer(_u uuid, _c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM finance_users WHERE user_id = _u AND club_id = _c) $$;
          CREATE FUNCTION is_club_admin(_u uuid, _c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
          CREATE TABLE club_member_fee_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, fee_type text, fee_label text,
            amount numeric, paid boolean DEFAULT false, paid_at timestamptz, updated_at timestamptz DEFAULT now(), season_year int,
            is_pass_through boolean DEFAULT false, auto_seeded boolean DEFAULT false, paid_by_member_id uuid);
          CREATE TABLE club_journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, fee_payment_id uuid,
            account gl_account, debit numeric DEFAULT 0, credit numeric DEFAULT 0, description text, journal_ref uuid, transaction_id uuid,
            reverses_journal_ref uuid, created_at timestamptz DEFAULT now());
          CREATE TABLE member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, amount numeric,
            type text, method text, status text, confirmed_at timestamptz, description text, reference text);
          CREATE TABLE audit_events(club_id uuid, actor_user_id uuid, entity_type text, entity_id uuid, action text, before_data jsonb, after_data jsonb);
          INSERT INTO clubs VALUES ('${club}'), ('${offClub}');
          INSERT INTO finance_users VALUES ('${treasurer}', '${club}');
          INSERT INTO club_members VALUES ('${member}', '${club}', 'Early Ed'), ('${parent}', '${club}', 'Parent Pat'),
            ('${child}', '${club}', 'Child Chris'), ('${offMember}', '${offClub}', 'Other Olga');
        `);
        await tx.unsafe(readFileSync("drizzle/migrations/0621_early_payment_bonus.sql", "utf8"));

        const as = (uid: string | null) => tx`SELECT set_config('test.uid', ${uid ?? ""}, true)`;
        // A fee raised on the account (R1,000 by default), then paid on a given day.
        const fee = async (m: string, patch: Record<string, unknown> = {}, amount = 1000) => {
          const [f] = await tx`INSERT INTO club_member_fee_payments ${tx({ club_member_id: m, fee_type: "renewal", fee_label: "Renewal Fees 2027", amount, season_year: 2027, ...patch })} RETURNING id`;
          await tx`INSERT INTO club_journal_entries(club_id, club_member_id, fee_payment_id, account, debit) SELECT club_id, id, ${f.id}, 'debtors', ${amount} FROM club_members WHERE id = ${m}`;
          return f.id as string;
        };
        const pay = (id: string, on: string) => tx`UPDATE club_member_fee_payments SET paid = true, paid_at = ${on}::timestamptz WHERE id = ${id}`;
        const credit = async (m: string) => Number((await tx`SELECT COALESCE(sum(CASE WHEN type = 'debit' THEN amount ELSE -amount END), 0) AS c FROM member_credit_transactions WHERE club_member_id = ${m}`)[0].c);
        const expense = async () => Number((await tx`SELECT COALESCE(sum(debit - credit), 0) AS e FROM club_journal_entries WHERE account = 'early_payment_bonus'`)[0].e);

        // Off by default: paying early earns nothing.
        const before = await fee(member);
        await pay(before, "2027-01-10T10:00:00+02:00");
        expect(await credit(member)).toBe(0);

        // Only finance may switch it on, and the change is recorded.
        await as(null);
        await expect(tx.savepoint((sp) => sp`SELECT early_payment_bonus_set(${club}, true, 10, '2027-01-31', NULL)`)).rejects.toThrow(/Treasurer/);
        await as(treasurer);
        await tx`SELECT early_payment_bonus_set(${club}, true, 10, '2027-01-31', NULL)`;
        expect((await tx`SELECT count(*)::int AS c FROM audit_events WHERE action = 'early_payment_bonus_settings_changed'`)[0].c).toBe(1);

        // The member who had already paid in time is waiting for the catch-up, which gives R100 once.
        const [s] = await tx`SELECT early_payment_bonus_settings(${club}) AS s`;
        expect(s.s.waiting).toBe(1);
        expect((await tx`SELECT early_payment_bonus_catch_up(${club}) AS n`)[0].n).toBe(1);
        expect((await tx`SELECT early_payment_bonus_catch_up(${club}) AS n`)[0].n).toBe(0);
        expect(await credit(member)).toBe(100);
        expect(await expense()).toBe(100);
        const [dr] = await tx`SELECT sum(credit) AS c FROM club_journal_entries WHERE account = 'debtors' AND description LIKE 'Early payment bonus%'`;
        expect(Number(dr.c)).toBe(100);
        expect((await tx`SELECT count(*)::int AS c FROM club_journal_entries WHERE account = 'bank_current'`)[0].c).toBe(0);

        // Paid on the last day (South African time) counts; a day late does not.
        const lastDay = await fee(parent, {}, 1560);
        await pay(lastDay, "2027-01-31T23:30:00+02:00");
        expect(await credit(parent)).toBe(156);
        const late = await fee(child);
        await pay(late, "2027-02-01T00:30:00+02:00");
        expect(await credit(child)).toBe(0);

        // A family fee paid by the parent: the bonus goes to the parent's account.
        const family = await fee(child, { paid_by_member_id: parent, fee_label: "Renewal Fees 2027 — Child" }, 500);
        await pay(family, "2027-01-15T10:00:00+02:00");
        expect(await credit(parent)).toBe(206);
        expect(await credit(child)).toBe(0);

        // Part-payments: the bonus is on the full fee, only once it is fully paid.
        const part = await fee(member, { fee_label: "Renewal Fees 2027 — second" }, 800);
        await tx`UPDATE club_member_fee_payments SET amount = 300 WHERE id = ${part}`;
        expect(await credit(member)).toBe(100);
        await pay(part, "2027-01-20T10:00:00+02:00");
        expect(await credit(member)).toBe(180);

        // Levies, pre-filled fees, other years and other fee types never earn it.
        for (const patch of [{ is_pass_through: true }, { auto_seeded: true }, { season_year: 2026 }, { fee_type: "league_affiliation" }, { fee_type: "tournament_entry" }]) {
          await pay(await fee(child, patch), "2027-01-05T10:00:00+02:00");
        }
        expect(await credit(child)).toBe(0);
        // A club that has not switched it on.
        await pay(await fee(offMember), "2027-01-05T10:00:00+02:00");
        expect(await credit(offMember)).toBe(0);

        // Undoing the payment takes the bonus back; paying again in time gives it once more.
        const total = await expense();
        await tx`UPDATE club_member_fee_payments SET paid = false, paid_at = NULL WHERE id = ${lastDay}`;
        expect(await credit(parent)).toBe(50);
        expect(await expense()).toBe(total - 156);
        await pay(lastDay, "2027-01-25T10:00:00+02:00");
        expect(await credit(parent)).toBe(206);
        expect(await expense()).toBe(total);

        const list = await tx`SELECT * FROM early_payment_bonus_list(${club}, 2027)`;
        expect(list.filter((r) => !r.reversed_at).length).toBe(4);
        throw new Rollback();
      }).catch((e) => { if (!(e instanceof Rollback)) throw e; });
    } finally {
      await sql.end();
    }
  });
});
