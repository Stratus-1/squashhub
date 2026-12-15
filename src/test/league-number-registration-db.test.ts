import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
// Owner rule (15 Dec 2026): any number on the league's member list registers, on a team sheet or not.
const socket = process.env.LEAGUE_NUMBER_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0720_league_number_accept_any_listed.sql", "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [club, otherClub, plat, otherPlat, assoc, otherAssoc, user, linkedMember, linkedUser] = Array.from({ length: 9 }, (_, i) => id(i + 1));

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TABLE clubs(id uuid PRIMARY KEY, name text);
  CREATE TABLE club_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, user_id uuid, name text, email text, phone text,
    plays_league boolean DEFAULT false, joined_at timestamptz DEFAULT now(), role text, club_member_number text,
    enable_league_association_id uuid, updated_at timestamptz DEFAULT now());
  CREATE TABLE league_associations(id uuid PRIMARY KEY, club_id uuid, name text, active boolean, platform_association_id uuid);
  CREATE TABLE member_association_affiliations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_member_id uuid, association_id uuid,
    league_association_number text, active boolean DEFAULT true, updated_at timestamptz DEFAULT now(), UNIQUE(club_member_id, association_id));
  CREATE TABLE platform_league_members(association_id uuid, user_code text, first_name text, surname text, club_name text, user_state text);
  CREATE FUNCTION public._league_roster_club_matches(uuid, text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
`;

describe.skipIf(!socket)("league number registration accepts any listed number", () => {
  const sql = postgres({ host: socket, port: Number(process.env.LEAGUE_NUMBER_TEST_PORT), database: "postgres", username: "nobody", max: 1, onnotice: () => {} });
  const run = async <T>(fn: (tx: postgres.TransactionSql) => Promise<T>) => {
    let out: T | undefined;
    await sql.begin(async (tx) => {
      await tx.unsafe(schema); await tx.unsafe(migration);
      await tx`insert into clubs values (${club}, 'Uitsig Squash Club'), (${otherClub}, 'Other Club')`;
      await tx`insert into league_associations values (${assoc}, ${club}, 'Northern Squash Association', true, ${plat}), (${otherAssoc}, ${otherClub}, 'Other League', true, ${otherPlat})`;
      await tx`insert into platform_league_members values
        (${plat}, 'NSF0039', 'Magalan', 'Pather', 'Uitsig', 'INACTIVE'),
        (${plat}, 'NSF1000', 'Team', 'Player', 'Uitsig Squash Club', 'ACTIVE'),
        (${plat}, 'NSF2000', 'Elsewhere', 'Listed', 'Glenwood', 'INACTIVE'),
        (${plat}, 'NSF3000', 'Taken', 'Number', 'Uitsig', 'INACTIVE')`;
      await tx`insert into club_members(id, club_id, user_id, name) values (${linkedMember}, ${club}, ${linkedUser}, 'Taken Number')`;
      await tx`insert into member_association_affiliations(club_member_id, association_id, league_association_number) values (${linkedMember}, ${assoc}, 'NSF3000')`;
      await tx.unsafe(`select set_config('test.uid', '${user}', true)`);
      out = await fn(tx);
      throw new Error("rollback");
    }).catch((e) => { if (e.message !== "rollback") throw e; });
    return out as T;
  };
  const lookup = (tx: postgres.TransactionSql, c: string, n: string) => tx`select * from lookup_member_by_league_number(${c}, ${n})`;

  it("finds a listed player who is on no team sheet (the refused case)", async () => {
    const rows = await run((tx) => lookup(tx, club, " nsf0039 "));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: null, masked_name: "Magalan P.", association_name: "Northern Squash Association" });
  });
  it("still finds a team-sheet player, and one the league lists under another club", async () => {
    expect(await run((tx) => lookup(tx, club, "NSF1000"))).toHaveLength(1);
    expect(await run((tx) => lookup(tx, club, "NSF2000"))).toHaveLength(1);
  });
  it("still refuses an unknown number, a number of a league the club is not linked to, and one already linked to a login", async () => {
    expect(await run((tx) => lookup(tx, club, "NSF9999"))).toHaveLength(0);
    expect(await run((tx) => lookup(tx, otherClub, "NSF0039"))).toHaveLength(0);
    expect(await run((tx) => lookup(tx, club, "NSF3000"))).toHaveLength(0);
  });
  it("registers the off-team-sheet player with his league number linked", async () => {
    const row = await run(async (tx) => {
      const [{ mid }] = await tx`select claim_member_by_league_number(null, 'nsf0039', 'M@Example.com', '0840000000', ${club}, '3914') as mid`;
      const [m] = await tx`select cm.name, cm.user_id, cm.email, cm.club_member_number, cm.plays_league, a.league_association_number, a.active
        from club_members cm join member_association_affiliations a on a.club_member_id = cm.id where cm.id = ${mid}`;
      return m;
    });
    expect(row).toMatchObject({ name: "Magalan Pather", user_id: user, email: "m@example.com", club_member_number: "3914", plays_league: true, league_association_number: "NSF0039", active: true });
  });
  it("still refuses claiming without a login, an unknown number, and a number linked to someone else", async () => {
    await expect(run(async (tx) => { await tx.unsafe(`select set_config('test.uid', '', true)`); await tx`select claim_member_by_league_number(null, 'NSF0039', 'a@b.c', null, ${club}, null)`; })).rejects.toThrow(/Not authenticated/);
    await expect(run((tx) => tx`select claim_member_by_league_number(null, 'NSF9999', 'a@b.c', null, ${club}, null)`)).rejects.toThrow(/No league member matches/);
    await expect(run((tx) => tx`select claim_member_by_league_number(null, 'NSF3000', 'a@b.c', null, ${club}, null)`)).rejects.toThrow(/already linked to another account/);
  });
  it("leaves no team-sheet condition or unused helper behind", async () => {
    expect(migration).not.toMatch(/user_state/);
    const n = await run(async (tx) => (await tx`select count(*)::int n from pg_proc where proname = '_league_roster_club_matches'`)[0].n);
    expect(n).toBe(0);
  });
});
