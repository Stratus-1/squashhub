import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Clone installed accounting SQL in the transaction-local schema; only actor
// lookup is stubbed because sandbox_exec cannot access managed auth schema.
// No grants change, no staff is paid, and every journal is rolled back.
const clonePosting = `DO $clone$ BEGIN EXECUTE replace(replace(pg_get_functiondef('public._bar_payroll_post(uuid,uuid,public.gl_account,numeric,text,date,timestamptz)'::regprocedure),'public._bar_payroll_post','pg_temp.payroll_test_post'),'auth.uid()','NULL::uuid'); END $clone$;`;
const databaseIt = process.env.PGHOST ? it : it.skip;
describe("payroll earned-month accounting", () => {
  databaseIt("accrues R12,418.90 in November and pays it once from Bank in December", () => {
    const result = execFileSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", `
      BEGIN;
      ${clonePosting}
      CREATE TEMP TABLE payroll_test_refs AS SELECT gen_random_uuid() salary_ref, gen_random_uuid() tips_ref;
      SELECT pg_temp.payroll_test_post('d8397b8a-60d3-4c4b-afee-25dab218bf19',salary_ref,'salary_wages',8410.40,'Payroll regression salary','2026-11-01','2026-12-01 06:59:48+02') FROM payroll_test_refs;
      SELECT pg_temp.payroll_test_post('d8397b8a-60d3-4c4b-afee-25dab218bf19',tips_ref,'bar_cost_of_sales',4008.50,'Payroll regression tips','2026-11-01','2026-12-01 06:59:48+02') FROM payroll_test_refs;
      SELECT json_build_object(
        'november_salary',sum(debit-credit) FILTER(WHERE account='salary_wages' AND (created_at AT TIME ZONE 'Africa/Johannesburg')::date='2026-11-30'),
        'november_tips',sum(debit-credit) FILTER(WHERE account='bar_cost_of_sales' AND (created_at AT TIME ZONE 'Africa/Johannesburg')::date='2026-11-30'),
        'november_owed',sum(credit-debit) FILTER(WHERE account='creditors' AND (created_at AT TIME ZONE 'Africa/Johannesburg')::date='2026-11-30'),
        'december_settled',sum(debit-credit) FILTER(WHERE account='creditors' AND (created_at AT TIME ZONE 'Africa/Johannesburg')::date='2026-12-01'),
        'december_bank',sum(credit-debit) FILTER(WHERE account='bank_current' AND (created_at AT TIME ZONE 'Africa/Johannesburg')::date='2026-12-01'),
        'bank_lines',count(*) FILTER(WHERE account='bank_current'),
        'balanced',sum(debit-credit)=0
      ) FROM public.club_journal_entries WHERE journal_ref IN (SELECT salary_ref FROM payroll_test_refs UNION SELECT tips_ref FROM payroll_test_refs);
      ROLLBACK;
    `], { encoding: "utf8" });
    const json = result.split("\n").find(line => line.startsWith("{"));
    expect(json).toBeDefined();
    expect(JSON.parse(json ?? "{}")).toEqual({ november_salary: 8410.4, november_tips: 4008.5, november_owed: 12418.9, december_settled: 12418.9, december_bank: 12418.9, bank_lines: 2, balanced: true });
  });

  databaseIt("keeps same-month payouts balanced without unnecessary creditors", () => {
    const result = execFileSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", `
      BEGIN;
      ${clonePosting}
      CREATE TEMP TABLE payroll_test_ref AS SELECT gen_random_uuid() ref;
      SELECT pg_temp.payroll_test_post('d8397b8a-60d3-4c4b-afee-25dab218bf19',ref,'salary_wages',8410.40,'Same-month payroll regression','2026-11-01','2026-11-30 20:00+02') FROM payroll_test_ref;
      SELECT json_build_object('rows',count(*),'bank',sum(credit) FILTER(WHERE account='bank_current'),'creditors',count(*) FILTER(WHERE account='creditors'),'balanced',sum(debit-credit)=0) FROM public.club_journal_entries WHERE journal_ref=(SELECT ref FROM payroll_test_ref);
      ROLLBACK;
    `], { encoding: "utf8" });
    const json = result.split("\n").find(line => line.startsWith("{"));
    expect(JSON.parse(json ?? "{}")).toEqual({ rows: 2, bank: 8410.4, creditors: 0, balanced: true });
  });

  databaseIt("keeps private posting inaccessible to browsers", () => {
    const result = execFileSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", "SELECT has_function_privilege('authenticated','public._bar_payroll_post(uuid,uuid,public.gl_account,numeric,text,date,timestamptz)','EXECUTE') OR has_function_privilege('anon','public._bar_payroll_post(uuid,uuid,public.gl_account,numeric,text,date,timestamptz)','EXECUTE');"], { encoding: "utf8" });
    expect(result.trim()).toBe("f");
  });
});