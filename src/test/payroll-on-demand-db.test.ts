import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Uses only a disposable local database, never the app database.
const port = process.env.PAYROLL_ON_DEMAND_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = "11111111-1111-1111-1111-111111111111";
const staff = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const admin = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
suite("on-demand payroll installed writer", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1 });
  beforeAll(async () => {
    await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; DROP ROLE IF EXISTS anon; DROP ROLE IF EXISTS authenticated;");
    await sql.unsafe(readFileSync("src/test/fixtures/bar-payroll-on-demand-baseline.sql", "utf8"));
    for (const path of ["0706_payroll_on_demand_runs", "0707_payroll_repeat_monthly_salary_default", "0708_payroll_keep_monthly_override_slots", "0709_payroll_pending_lookup_lock_order"])
      await sql.unsafe(readFileSync(`drizzle/migrations/${path}.sql`, "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe("TRUNCATE bar_payroll_run_lines,bar_payroll_runs,bar_tip_payouts,bar_staff_tip_earnings,bar_staff_attendance,bar_staff_salaries,bar_counter_devices,club_bar_settings,club_journal_entries");
    await sql`select set_config('test.user',${admin},false)`;
    await sql`insert into club_bar_settings values(${club},27,'16:00')`;
    await sql`insert into bar_counter_devices values(${staff},${club},'Test Staff',true)`;
    await sql`insert into bar_staff_salaries values(${club},${staff},'hourly',0,0,50)`;
    await sql`insert into bar_staff_attendance(club_id,staff_id,paid_start,ended_at) values(${club},${staff},now()-interval '4 hours',now()-interval '2 hours')`;
    await sql`insert into bar_staff_tip_earnings values(${club},${staff},30,'earned')`;
  });
  afterAll(async () => { await sql.end(); });
  const prepare = async () => (await sql`select bar_prepare_payroll_run_now(${club}) id`)[0].id;
  const confirm = async (run: string, salary = 100, tips = 30) => {
    const line = (await sql`select id from bar_payroll_run_lines where run_id=${run}`)[0];
    await sql`select bar_confirm_payroll_run(${run},${sql.json([{ id: line.id, salary, tips }])}::jsonb)`;
  };
  it("allows another run in the same month without a payday wait", async () => {
    const first = await prepare(); await confirm(first);
    const next = await prepare(); expect(next).not.toBe(first);
    expect((await sql`select count(*)::int n from bar_payroll_runs`)[0].n).toBe(2);
    expect((await sql`select salary,tips from bar_payroll_run_lines where run_id=${next}`)[0]).toMatchObject({ salary: "0.00", tips: "0" });
  });
  it("reuses pending preparation and makes confirmation retries idempotent", async () => {
    const first = await prepare(); expect(await prepare()).toBe(first);
    await confirm(first); await confirm(first);
    expect((await sql`select count(*)::int n from bar_tip_payouts`)[0].n).toBe(1);
    expect(Number((await sql`select sum(credit) n from club_journal_entries where account='bank_current'`)[0].n)).toBe(130);
  });
  it("uses the confirmed cutoff for later hours and unpaid tips", async () => {
    const first = await prepare(); await confirm(first);
    await sql`update bar_payroll_runs set attendance_cutoff=now()-interval '1 hour' where id=${first}`;
    await sql`insert into bar_staff_attendance(club_id,staff_id,paid_start,ended_at) values(${club},${staff},now()-interval '1 hour',null)`;
    await sql`insert into bar_staff_tip_earnings values(${club},${staff},10,'earned')`;
    const next = await prepare();
    const l = (await sql`select salary,tips from bar_payroll_run_lines where run_id=${next}`)[0];
    expect(Number(l.salary)).toBeCloseTo(50,1); expect(Number(l.tips)).toBe(10);
    await confirm(next,50,10); // Open attendance is not a blocker.
  });
  it("defaults an already-paid fixed salary to zero but accepts an explicit override", async () => {
    await sql`update bar_staff_salaries set pay_basis='monthly',monthly_salary=1000 where staff_id=${staff}`;
    const first = await prepare(); await confirm(first,1000,30);
    const next = await prepare();
    expect(Number((await sql`select salary from bar_payroll_run_lines where run_id=${next}`)[0].salary)).toBe(0);
    await confirm(next,250,0);
    expect(Number((await sql`select sum(salary) n from bar_payroll_run_lines`)[0].n)).toBe(1250);
  });
  it("keeps permission checks and the unpaid tip cap", async () => {
    await sql`select set_config('test.user','cccccccc-cccc-cccc-cccc-cccccccccccc',false)`;
    await expect(prepare()).rejects.toThrow("permission");
    await sql`select set_config('test.user',${admin},false)`;
    const run=await prepare(); await expect(confirm(run,100,31)).rejects.toThrow("exceed unpaid tips");
    expect((await sql`select count(*)::int n from club_journal_entries`)[0].n).toBe(0);
  });
  it("does not automatically prepare runs", async () => {
    expect((await sql`select _bar_prepare_payroll_runs() n`)[0].n).toBe(0);
    expect((await sql`select count(*)::int n from bar_payroll_runs`)[0].n).toBe(0);
  });
});
