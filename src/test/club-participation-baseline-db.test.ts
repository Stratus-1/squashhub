import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Disposable local PostgreSQL only; never connect this regression test to live club data.
const socket = process.env.CLUB_BASELINE_TEST_SOCKET;
const club = "00000000-0000-4000-8000-000000000041";
const chairman = "00000000-0000-4000-8000-000000000042";

class Rollback extends Error {}

describe.skipIf(!socket)("Club participation subscription baseline", () => {
  it("lets the chairman complete the baseline without changing the separately managed billing frequency", async () => {
    const sql = postgres({
      host: socket,
      port: Number(process.env.CLUB_BASELINE_TEST_PORT ?? 55441),
      user: "lovable",
      database: "postgres",
      max: 1,
    });
    try {
      await sql.begin(async (tx) => {
        const guardMigration = readFileSync("drizzle/migrations/0295_chairman_financial_view_only.sql", "utf8");
        const guardStart = guardMigration.indexOf("CREATE OR REPLACE FUNCTION public.guard_chairman_financial_write()");
        const guardEnd = guardMigration.indexOf("REVOKE ALL ON FUNCTION public.guard_chairman_financial_write()", guardStart);
        const chairmanGuard = guardMigration.slice(guardStart, guardEnd);
        const baselineMigration = readFileSync("drizzle/migrations/0840_club_subscription_baseline_frequency.sql", "utf8");

        await tx.unsafe(`
          CREATE SCHEMA IF NOT EXISTS auth;
          CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
          CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT nullif(current_setting('test.uid', true), '')::uuid
          $$;
          CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
            RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
          CREATE OR REPLACE FUNCTION public.is_club_admin_or_permitted(_user_id uuid, _club_id uuid, _permission text)
            RETURNS boolean LANGUAGE sql STABLE AS $$
              SELECT _user_id = '${chairman}'::uuid AND _club_id = '${club}'::uuid
            $$;
          CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
            RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
          CREATE OR REPLACE FUNCTION public.chairman_financial_write_allowed(_club_id uuid)
            RETURNS boolean LANGUAGE sql STABLE AS $$
              SELECT auth.uid() IS NULL OR auth.uid() <> '${chairman}'::uuid
            $$;
          CREATE TABLE public.clubs (
            id uuid PRIMARY KEY,
            sla_billing_option text,
            baseline_member_count integer,
            baseline_amount numeric,
            baseline_currency text,
            baseline_cycle text,
            baseline_set_at timestamptz
          );
          CREATE TABLE public.club_subscription_baselines (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            club_id uuid NOT NULL,
            member_count integer NOT NULL,
            amount numeric NOT NULL,
            currency text NOT NULL,
            billing_cycle text NOT NULL,
            set_by uuid,
            set_by_name text,
            created_at timestamptz NOT NULL DEFAULT now()
          );
          CREATE TABLE public.club_billing_audit (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            club_id uuid NOT NULL,
            field text NOT NULL,
            old_value text,
            new_value text,
            changed_by uuid,
            changed_by_name text,
            created_at timestamptz NOT NULL DEFAULT now()
          );
          CREATE TABLE public.subscription_variance_flags (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            club_id uuid NOT NULL,
            status text NOT NULL,
            resolved_at timestamptz
          );
          INSERT INTO public.clubs (id) VALUES ('${club}');
        `);
        await tx.unsafe(chairmanGuard);
        await tx.unsafe(`
          CREATE TRIGGER chairman_finance_read_only
          BEFORE UPDATE ON public.clubs
          FOR EACH ROW EXECUTE FUNCTION public.guard_chairman_financial_write();
        `);
        await tx.unsafe(baselineMigration);
        await tx`SELECT set_config('test.uid', ${chairman}, true)`;

        await tx`SELECT public.set_club_subscription_baseline(
          ${club}, 106, 580.00, 'ZAR', 'monthly', 'Grant Maitland Williams'
        )`;

        const saved = (await tx`
          SELECT baseline_member_count, baseline_amount, baseline_currency, baseline_cycle, sla_billing_option
          FROM public.clubs WHERE id = ${club}
        `)[0];
        expect(saved).toMatchObject({
          baseline_member_count: 106,
          baseline_amount: "580.00",
          baseline_currency: "ZAR",
          baseline_cycle: "monthly",
          sla_billing_option: null,
        });
        const baselines = await tx`
          SELECT member_count, amount, billing_cycle, set_by, set_by_name
          FROM public.club_subscription_baselines WHERE club_id = ${club}
        `;
        expect(baselines).toHaveLength(1);
        expect(baselines[0]).toMatchObject({
          member_count: 106,
          amount: "580.00",
          billing_cycle: "monthly",
          set_by: chairman,
          set_by_name: "Grant Maitland Williams",
        });
        expect((await tx`SELECT field FROM public.club_billing_audit WHERE club_id = ${club}`)).toHaveLength(3);

        throw new Rollback();
      }).catch((error) => {
        if (!(error instanceof Rollback)) throw error;
      });
    } finally {
      await sql.end();
    }
  });
});
