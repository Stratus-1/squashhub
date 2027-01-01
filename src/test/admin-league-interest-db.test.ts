import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Only a disposable local database is accepted. Never the hosted database.
const socket = process.env.ADMIN_LEAGUE_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0842_club_member_league_interest_admin.sql", "utf8");
const club = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const admin = "00000000-0000-4000-8000-000000000003";
const stranger = "00000000-0000-4000-8000-000000000004";
const schema = `
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
 CREATE FUNCTION league_interest_target_season() RETURNS integer LANGUAGE sql STABLE AS $$ SELECT 2027 $$;
 CREATE FUNCTION is_platform_admin(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
 CREATE FUNCTION is_club_admin_or_permitted(uuid, uuid, text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='${admin}'::uuid AND $2='${club}'::uuid AND $3='members.view' $$;
 CREATE FUNCTION has_club_permission(uuid, uuid, text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
 CREATE TABLE club_members(id uuid, club_id uuid, league_interest_season integer, league_interest_response_season integer);
 INSERT INTO club_members VALUES
 ('00000000-0000-4000-8000-000000000010','${club}',2027,2027),
 ('00000000-0000-4000-8000-000000000011','${club}',null,2027),
 ('00000000-0000-4000-8000-000000000012','${club}',2026,2026),
 ('00000000-0000-4000-8000-000000000013','${club}',null,null),
 ('00000000-0000-4000-8000-000000000014','${other}',2027,2027);
`;
describe.skipIf(!socket)("admin league answers database boundary", () => {
  const sql = postgres({ host: socket, port: 55448, database: "postgres", username: "nobody", max: 1, onnotice: () => {} });
  async function run<T>(user: string, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    let result: T;
    await sql.begin(async tx => {
      await tx.unsafe(schema);
      await tx.unsafe(migration);
      await tx`select set_config('test.uid', ${user}, true)`;
      result = await fn(tx);
      throw new Error("test rollback");
    }).catch(e => { if (e.message !== "test rollback") throw e; });
    return result!;
  }
  it("keeps Yes, No, old responses and unanswered distinct", async () => {
    const rows = await run(admin, tx => tx`select * from club_member_league_interest(${club})`);
    expect(rows.map(r => r.answer)).toEqual(["yes", "no", "unanswered", "unanswered"]);
    expect(rows.every(r => r.season === 2027)).toBe(true);
  });
  it("returns only the selected authorized club and does not change answers", async () => {
    const result = await run(admin, async tx => {
      const before = await tx`select * from club_members order by id`;
      const rows = await tx`select * from club_member_league_interest(${club})`;
      const after = await tx`select * from club_members order by id`;
      return { before, after, rows };
    });
    expect(result.after).toEqual(result.before);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.some(r => r.club_member_id.endsWith("014"))).toBe(false);
  });
  it.each(["", stranger])("denies a caller without admin access (%s)", async user => {
    await expect(run(user, tx => tx`select * from club_member_league_interest(${club})`)).rejects.toMatchObject({ code: "42501" });
  });
  it("denies an administrator of another club", async () => {
    await expect(run(admin, tx => tx`select * from club_member_league_interest(${other})`)).rejects.toMatchObject({ code: "42501" });
  });
});