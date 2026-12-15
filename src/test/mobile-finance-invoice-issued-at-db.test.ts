import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an empty disposable PostgreSQL instance, never hosted data.
const socket = process.env.MOBILE_FINANCE_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0721_mobile_finance_invoice_issued_at.sql", "utf8");
const original = readFileSync("drizzle/migrations/0398_mobile_member_finance_unposted_own_fees.sql", "utf8");
const renewal = readFileSync("drizzle/migrations/0688_membership_renewal_date_and_payment_due_date.sql", "utf8");
const duePatch = renewal.split("E'  IF NOT v_has_monthly_mandate THEN")[1].split("');")[0].split("''").join("'");
const base = original.slice(original.indexOf("CREATE OR REPLACE FUNCTION"), original.indexOf("NOTIFY pgrst"))
  .replace("  RETURN jsonb_build_object(\n    'clubId', p_club_id,", "  IF NOT v_has_monthly_mandate THEN" + duePatch)
  .replace("  v_required_buffer := COALESCE(v_club.min_booking_balance, 20);",
    "  v_club := public._club_booking_rules(v_club, p_member_id);\n  v_required_buffer := CASE WHEN COALESCE((public._booking_category_rule(p_member_id)).min_booking_balance_disabled, false) THEN 0 ELSE COALESCE(v_club.min_booking_balance, 20) END;");
const anchor = "'invoiceNumber', f.invoice_number,";
const addition = "\n    'invoiceIssuedAt', f.invoice_issued_at,";
const club = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
const family = "00000000-0000-4000-8000-000000000003";
const foreign = "00000000-0000-4000-8000-000000000004";
const columns = (aliases: string[], extra: string[] = []) => [...new Set([...aliases.flatMap(alias =>
  [...base.matchAll(new RegExp(`\\b${alias}\\.(\\w+)`, "g"))].map(m => m[1])), ...extra])].map(name => `${name} ${
  name === "id" || name.endsWith("_id") ? "uuid" :
  ["amount", "debit", "credit", "min_booking_balance", "season_year"].includes(name) ? "numeric" :
  name === "paid" ? "boolean" : name.endsWith("_at") ? "timestamptz" :
  name === "invoice_due_date" ? "date" : ["accepted_payment_methods", "payment_gateways"].includes(name) ? "text[]" : "text"
}`).join(",");
const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA extensions;
  CREATE TABLE clubs(${columns(["v_club"], ["id"])});
  CREATE TABLE club_members(${columns(["v_member", "other_member", "fm"], ["id", "club_id"])});
  CREATE TABLE club_member_fee_payments(${columns(["f", "billed_fee"])});
  CREATE TABLE club_journal_entries(${columns(["j", "posted"])});
  CREATE TABLE stitch_mandates(${columns(["sm"])});
  CREATE TABLE club_secrets(${columns(["s"])});
  CREATE FUNCTION mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 = 'synthetic-only' $$;
  CREATE FUNCTION _club_booking_rules(clubs,uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT $1 $$;
  CREATE TYPE test_rule AS (min_booking_balance_disabled boolean);
  CREATE FUNCTION _booking_category_rule(uuid) RETURNS test_rule LANGUAGE sql AS $$ SELECT ROW(false)::test_rule $$;
`;
const payload = async (tx: postgres.TransactionSql) => (await tx`SELECT mobile_member_finance_payload('synthetic-only',${club},${member}) AS value`)[0].value;
const metadata = (tx: postgres.TransactionSql) => tx`SELECT proacl::text,proowner,prosecdef,proconfig,provolatile FROM pg_proc
  WHERE oid='mobile_member_finance_payload(text,uuid,uuid)'::regprocedure`;
async function withDb(check: (tx: postgres.TransactionSql) => Promise<void>) {
  const sql = postgres({ host: socket, port: Number(process.env.MOBILE_FINANCE_TEST_PORT || 55445),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema); await tx.unsafe(base);
      await tx`INSERT INTO clubs(id,min_booking_balance) VALUES (${club},20)`;
      await tx`INSERT INTO club_members(id,club_id,name) VALUES (${member},${club},'Synthetic player'),(${family},${club},'Synthetic family')`;
      await tx`INSERT INTO club_member_fee_payments(id,club_member_id,paid_by_member_id,fee_type,fee_label,amount,paid,invoice_number,invoice_issued_at,invoice_due_date,created_at)
        SELECT gen_random_uuid(), target, CASE WHEN target=${family}::uuid THEN ${member}::uuid END,
          'membership','Synthetic fee',100,false,CASE WHEN issued THEN 'ISSUED' ELSE 'DRAFT' END,
          CASE WHEN issued THEN '2026-12-15T12:00:00Z'::timestamptz END,current_date+30,'2026-12-15T10:00:00Z'::timestamptz
        FROM unnest(ARRAY[${member}::uuid,${family}::uuid]) target CROSS JOIN unnest(ARRAY[true,false]) issued`;
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
(socket ? describe : describe.skip)("Player finance invoice issue date (isolated PostgreSQL)", () => {
  it("baseline matches the inspected live definition", async () => withDb(async tx => {
    const [row] = await tx`SELECT md5(pg_get_functiondef('mobile_member_finance_payload(text,uuid,uuid)'::regprocedure)) AS checksum`;
    expect(row.checksum).toBe("010890600abff70f4da1dab6d49823c8");
  }));
  it.each(["fees", "payerFees"])("%s includes issued timestamp and explicit JSON null for unissued drafts", async list => withDb(async tx => {
    await tx.unsafe(migration);
    // Assertions execute in SQL against the actual migrated RPC, including key presence.
    const [row] = await tx`SELECT count(*)::int AS count,
      bool_and(f ? 'invoiceIssuedAt') AS present,
      bool_and(CASE WHEN f->>'invoiceNumber'='ISSUED'
        THEN (f->>'invoiceIssuedAt')::timestamptz='2026-12-15T12:00:00Z'::timestamptz
        ELSE f->'invoiceIssuedAt'='null'::jsonb END) AS correct
      FROM jsonb_array_elements(mobile_member_finance_payload('synthetic-only',${club},${member})->${list}) f`;
    expect(row).toEqual({ count: 2, present: true, correct: true });
  }));
  it("preserves all existing fields, fee rows, calculations, statements and function metadata", async () => withDb(async tx => {
    const before = await payload(tx); const meta = await metadata(tx);
    const [definition] = await tx`SELECT pg_get_functiondef('mobile_member_finance_payload(text,uuid,uuid)'::regprocedure) AS value`;
    await tx.unsafe(migration);
    const after = await payload(tx);
    for (const list of [after.fees, after.payerFees]) for (const fee of list) delete fee.invoiceIssuedAt;
    expect(after).toEqual(before);
    expect(await metadata(tx)).toEqual(meta);
    const [updated] = await tx`SELECT pg_get_functiondef('mobile_member_finance_payload(text,uuid,uuid)'::regprocedure) AS value`;
    expect(updated.value.split(anchor + addition).join(anchor)).toBe(definition.value);
  }));
  it("preserves secret rejection and club/member authorization", async () => withDb(async tx => {
    await tx.unsafe(migration);
    for (const [secret, selectedClub, message] of [["wrong-secret",club,"Unauthorized"],["synthetic-only",foreign,"Member not found for club"]]) {
      await tx.unsafe("SAVEPOINT refusal");
      await expect(tx`SELECT mobile_member_finance_payload(${secret},${selectedClub},${member})`).rejects.toMatchObject({ message });
      await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
    }
  }));
});
