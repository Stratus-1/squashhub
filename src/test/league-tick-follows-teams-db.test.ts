import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
// Owner rule (18 Dec 2026): the "plays league" mark follows the teams; members in no team lose it.
const socket = process.env.LEAGUE_TICK_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0748_league_tick_follows_teams.sql", "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [club, assocTenant, team, oldTeam, ticked, placed, staff, assocMember, fresh] = Array.from({ length: 9 }, (_, i) => id(i + 1));

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE clubs(id uuid PRIMARY KEY, tenant_type text);
  CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, role text DEFAULT 'member', plays_league boolean DEFAULT false);
  CREATE TABLE leagues(id uuid PRIMARY KEY, club_id uuid, season_year int, archived_at timestamptz);
  CREATE TABLE member_league_registrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, league_id uuid REFERENCES leagues(id) ON DELETE CASCADE);
  CREATE TABLE list_writes(what text);
  CREATE FUNCTION public.league_current_season() RETURNS integer LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('test.season', true), ''), '2026')::integer $$;
  CREATE FUNCTION public.sync_member_to_platform_leagues() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF (TG_OP = 'UPDATE' AND OLD.plays_league = true AND NEW.plays_league = false) THEN
    INSERT INTO list_writes VALUES ('delete'); RETURN NEW;
  END IF;
  IF NEW.plays_league THEN INSERT INTO list_writes VALUES ('upsert'); END IF;
  RETURN NEW;
END $f$;
  CREATE TRIGGER trg_sync AFTER INSERT OR UPDATE OF plays_league ON club_members FOR EACH ROW EXECUTE FUNCTION sync_member_to_platform_leagues();
  INSERT INTO clubs VALUES ('${club}', 'club'), ('${assocTenant}', 'association');
  INSERT INTO leagues VALUES ('${team}', '${club}', 2026, NULL), ('${oldTeam}', '${club}', 2025, NULL);
  INSERT INTO club_members VALUES
    ('${ticked}', '${club}', 'member', true), ('${placed}', '${club}', 'member', false),
    ('${staff}', '${club}', 'staff', false), ('${assocMember}', '${assocTenant}', 'member', true);
  INSERT INTO member_league_registrations(club_member_id, league_id) VALUES ('${placed}', '${team}'), ('${staff}', '${team}'), ('${ticked}', '${oldTeam}');
  DELETE FROM list_writes;
`;

describe.skipIf(!socket)("plays league mark follows the teams", () => {
  const sql = postgres({ host: socket, port: Number(process.env.LEAGUE_TICK_TEST_PORT), database: "postgres", username: "postgres", max: 1, onnotice: () => {} });
  const run = async <T>(fn: (tx: postgres.TransactionSql) => Promise<T>) => {
    let out: T | undefined;
    await sql.begin(async (tx) => {
      await tx.unsafe(schema); await tx.unsafe(migration);
      out = await fn(tx);
      throw new Error("rollback");
    }).catch((e) => { if (e.message !== "rollback") throw e; });
    return out as T;
  };
  const mark = async (tx: postgres.TransactionSql, m: string) => (await tx`select plays_league from club_members where id = ${m}`)[0].plays_league;

  it("aligns existing members once, keeps the earlier mark, and leaves staff and league workspaces alone", async () => {
    const r = await run(async (tx) => ({
      ticked: await mark(tx, ticked), placed: await mark(tx, placed), staff: await mark(tx, staff), assoc: await mark(tx, assocMember),
      before: await tx`select id, plays_league_before_teams b from club_members where plays_league_before_teams is not null order by id`,
      listWrites: (await tx`select count(*)::int n from list_writes`)[0].n,
    }));
    expect(r).toMatchObject({ ticked: false, placed: true, staff: false, assoc: true, listWrites: 0 });
    expect(r.before.map((x) => [x.id, x.b])).toEqual([[ticked, true], [placed, false]]);
  });

  it("sets the mark when placed in a team and clears it when taken out of every team", async () => {
    const r = await run(async (tx) => {
      await tx`insert into member_league_registrations(club_member_id, league_id) values (${ticked}, ${team})`;
      const inTeam = await mark(tx, ticked);
      await tx`delete from member_league_registrations where club_member_id = ${ticked} and league_id = ${team}`;
      return { inTeam, out: await mark(tx, ticked), listWrites: (await tx`select count(*)::int n from list_writes`)[0].n };
    });
    expect(r).toEqual({ inTeam: true, out: false, listWrites: 0 });
  });

  it("replaces a hand change with what the teams say", async () => {
    const r = await run(async (tx) => {
      await tx`update club_members set plays_league = true where id = ${ticked}`;
      await tx`update club_members set plays_league = false where id = ${placed}`;
      await tx`insert into club_members values (${fresh}, ${club}, 'member', true)`;
      return [await mark(tx, ticked), await mark(tx, placed), await mark(tx, fresh)];
    });
    expect(r).toEqual([false, true, false]);
  });

  it("clears the mark when the season is archived and restores it when brought back", async () => {
    const r = await run(async (tx) => {
      await tx`update leagues set archived_at = now() where id = ${team}`;
      const archived = await mark(tx, placed);
      await tx`update leagues set archived_at = null where id = ${team}`;
      return [archived, await mark(tx, placed)];
    });
    expect(r).toEqual([false, true]);
  });

  it("drops last season on 1 January, retains new-season reserves, and preserves history and league lists", async () => {
    const r = await run(async (tx) => {
      await tx`insert into leagues values (${fresh}, ${club}, 2027, null)`;
      await tx`insert into member_league_registrations(club_member_id, league_id) values (${ticked}, ${fresh})`;
      await tx`select set_config('test.season', '2027', true)`;
      const rollover = readFileSync("drizzle/migrations/0749_league_player_new_year_rollover.sql", "utf8");
      await tx.unsafe(rollover.slice(0, rollover.indexOf("SELECT cron.schedule")));
      const first = (await tx`select league_tick_new_year_refresh() n`)[0].n;
      const second = (await tx`select league_tick_new_year_refresh() n`)[0].n;
      return { first, second, old: await mark(tx, placed), next: await mark(tx, ticked),
        teams: (await tx`select count(*)::int n from leagues`)[0].n,
        registrations: (await tx`select count(*)::int n from member_league_registrations`)[0].n,
        listWrites: (await tx`select count(*)::int n from list_writes`)[0].n };
    });
    expect(r).toEqual({ first: 1, second: 0, old: false, next: true, teams: 3, registrations: 4, listWrites: 0 });
  });
});
