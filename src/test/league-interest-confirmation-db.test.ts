import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; never hosted data.
const socket = process.env.LEAGUE_INTEREST_TEST_SOCKET;
const migrations = [
  "drizzle/migrations/0751_annual_league_interest_confirmation.sql",
  "drizzle/migrations/0752_annual_league_interest_unanswered_fix.sql",
].map((path) => readFileSync(path, "utf8")
  .replace("(now() AT TIME ZONE 'Africa/Johannesburg')::date >= make_date(target, 1, 1)", "nullif(current_setting('test.today', true), '')::date >= make_date(target, 1, 1)"));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [club, member, other, visitor, staff, pending, nonPlaying, resigned] = Array.from({ length: 8 }, (_, i) => id(i + 1));
const user = id(20);

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, role text DEFAULT 'member', status text DEFAULT 'active',
    is_non_playing boolean DEFAULT false, is_pending_approval boolean DEFAULT false, league_interest_season integer);
  CREATE TABLE leagues(id uuid PRIMARY KEY, club_id uuid, season_year int, archived_at timestamptz, association_id uuid, name text, level int, is_reserve boolean DEFAULT false);
  CREATE TABLE member_league_registrations(club_member_id uuid, league_id uuid, is_reserve boolean DEFAULT false, league_association_number text);
  CREATE TABLE league_associations(id uuid PRIMARY KEY, name text, scope text);
  CREATE TABLE member_association_affiliations(club_member_id uuid, association_id uuid, league_association_number text);
  CREATE FUNCTION public._league_can_manage(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.league_current_season() RETURNS integer LANGUAGE sql STABLE AS $$ SELECT extract(year FROM nullif(current_setting('test.today', true), '')::date)::int $$;
  CREATE FUNCTION public.league_interest_target_season() RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN extract(month FROM nullif(current_setting('test.today', true), '')::date) >= 10
      THEN public.league_current_season() + 1 ELSE public.league_current_season() END
  $$;
  INSERT INTO club_members(id, club_id, user_id) VALUES ('${member}', '${club}', '${user}');
  INSERT INTO club_members(id, club_id, user_id, role) VALUES
    ('${visitor}', '${club}', '${user}', 'visitor'), ('${staff}', '${club}', '${user}', 'staff'),
    ('${pending}', '${club}', '${user}', 'member'), ('${nonPlaying}', '${club}', '${user}', 'member'), ('${resigned}', '${club}', '${user}', 'member'),
    ('${other}', '${club}', NULL, 'member');
  UPDATE club_members SET is_pending_approval=true WHERE id='${pending}';
  UPDATE club_members SET is_non_playing=true WHERE id='${nonPlaying}';
  UPDATE club_members SET status='resigned' WHERE id='${resigned}';
  SELECT set_config('test.uid', '${user}', true);
`;

describe.skipIf(!socket)("annual league interest response", () => {
  const sql = postgres({ host: socket, port: Number(process.env.LEAGUE_INTEREST_TEST_PORT || 55447), database: "postgres", username: "postgres", max: 1, onnotice: () => {} });
  const run = async <T>(fn: (tx: postgres.TransactionSql) => Promise<T>, today = "2027-01-01") => {
    let out: T | undefined;
    await sql.begin(async (tx) => {
      await tx.unsafe(schema);
      for (const migration of migrations) await tx.unsafe(migration);
      await tx`select set_config('test.today', ${today}, true)`;
      out = await fn(tx);
      throw new Error("rollback");
    }).catch((e) => { if (e.message !== "rollback") throw e; });
    return out as T;
  };
  const status = async (tx: postgres.TransactionSql, mid = member) => (await tx`select member_league_status(${mid}) s`)[0].s;

  it("holds the new-season question until 1 January, then asks an unanswered active member", async () => {
    const before = await run((tx) => status(tx), "2026-12-31");
    const onFirst = await run((tx) => status(tx), "2027-01-01");
    expect(before).toMatchObject({ interest_season: 2027, interest_response_season: null, interest_confirmation_due: false });
    expect(onFirst).toMatchObject({ interest_season: 2027, interest_response_season: null, interest_confirmation_due: true });
  });

  it("Yes records interest and the answered season, and does not ask again", async () => {
    const result = await run(async (tx) => {
      await tx`select set_league_interest(${member}, true)`;
      const [row] = await tx`select league_interest_season, league_interest_response_season from club_members where id=${member}`;
      return { row, status: await status(tx) };
    });
    expect(result.row).toEqual({ league_interest_season: 2027, league_interest_response_season: 2027 });
    expect(result.status).toMatchObject({ interested: true, interest_confirmation_due: false });
  });

  it("No clears interest but keeps a distinct answered season", async () => {
    const result = await run(async (tx) => {
      await tx`select set_league_interest(${member}, true)`;
      await tx`select set_league_interest(${member}, false)`;
      const [row] = await tx`select league_interest_season, league_interest_response_season from club_members where id=${member}`;
      return { row, status: await status(tx) };
    });
    expect(result.row).toEqual({ league_interest_season: null, league_interest_response_season: 2027 });
    expect(result.status).toMatchObject({ interested: false, interest_confirmation_due: false });
  });

  it("an early answer during team planning still counts on 1 January", async () => {
    const result = await run(async (tx) => {
      await tx`select set_league_interest(${member}, false)`;
      return status(tx);
    }, "2026-11-15");
    const onFirst = await run(async (tx) => {
      await tx`update club_members set league_interest_response_season=2027 where id=${member}`;
      return status(tx);
    }, "2027-01-01");
    expect(result).toMatchObject({ interest_response_season: 2027, interest_confirmation_due: false });
    expect(onFirst.interest_confirmation_due).toBe(false);
  });

  it("does not prompt visitors, staff, applicants, non-playing staff or resigned members", async () => {
    for (const mid of [visitor, staff, pending, nonPlaying, resigned]) {
      const s = await run((tx) => status(tx, mid));
      expect(s.interest_confirmation_due).toBe(false);
    }
  });

  it("keeps the response private to the member or an authorised club manager", async () => {
    await expect(run((tx) => status(tx, other))).rejects.toThrow(/Not allowed/);
    await expect(run((tx) => tx`select set_league_interest(${other}, true)`)).rejects.toThrow(/Not allowed/);
  });
});
