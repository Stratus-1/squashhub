import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.AUTO_ENTER_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const champ = id(9);

suite("players the organiser auto-enters are on the list the draw is made from (isolated)", () => {
  let sql: ReturnType<typeof postgres>;
  const list = async () => (await sql`select club_member_id, group_number from club_champs_entries order by 2, 1`).map((r) => `${r.group_number}:${String(r.club_member_id).slice(-1)}`);
  const sync = (picks: Array<[number, number]>, confirm = true) =>
    sql`select step_sync_admin_entrants(${champ}, ${sql.json(picks.map(([m, d]) => ({ memberId: id(m), division: d })))}, false, ${confirm})`;

  beforeAll(async () => {
    const admin = postgres({ host: "127.0.0.1", port: Number(port), user: "lovable", database: "postgres", onnotice: () => {} });
    await admin.unsafe("DROP DATABASE IF EXISTS auto_enter_test"); await admin.unsafe("CREATE DATABASE auto_enter_test"); await admin.end();
    sql = postgres({ host: "127.0.0.1", port: Number(port), user: "lovable", database: "auto_enter_test", onnotice: () => {} });
    await sql.unsafe(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE tournaments(id uuid PRIMARY KEY, club_id uuid, beta_lifecycle jsonb);
      CREATE TABLE club_champs_registrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, club_member_id uuid, partner_member_id uuid, partner_confirmed boolean,
        status text, invited_by_admin boolean, confirmed_at timestamptz, confirmation_source text, registration_source text, division_choices int[], division_partners jsonb,
        paid_at timestamptz, fee_paid_cents int, fee_payment_id uuid, declined_at timestamptz, created_at timestamptz DEFAULT now());
      CREATE TABLE club_champs_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, club_member_id uuid, partner_member_id uuid, group_number int, order_index int DEFAULT 0,
        UNIQUE (champ_id, club_member_id, group_number));
      CREATE TABLE club_champs_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid);
      CREATE TABLE champ_doubles_pairs(champ_id uuid, group_number int, member_a uuid, member_b uuid, status text, updated_at timestamptz);
      CREATE FUNCTION can_manage_tournament(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
      CREATE FUNCTION ensure_tournament_entry_fee(uuid) RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
      CREATE FUNCTION registration_partner_for(r club_champs_registrations, g int) RETURNS uuid LANGUAGE sql AS $$ SELECT (r.division_partners ->> g::text)::uuid $$;
      CREATE FUNCTION champ_sync_pair_entries(uuid, int, uuid, uuid) RETURNS void LANGUAGE sql AS 'SELECT';`);
    const file = readdirSync("drizzle/migrations").find((f) => f.startsWith("0811_"))!;
    // Twice: running it again must change nothing.
    for (let i = 0; i < 2; i++) await sql.unsafe(readFileSync(process.env.AUTO_ENTER_SQL || `drizzle/migrations/${file}`, "utf8"));
    await sql`insert into tournaments values (${champ}, ${id(8)}, '{}')`;
  });
  afterAll(async () => { await sql?.end(); });

  it("adds a newly selected player and one whose invitation was never answered", async () => {
    await sql`insert into club_champs_registrations (champ_id, club_member_id, status, division_choices) values (${champ}, ${id(2)}, 'invited', '{1}')`;
    await sync([[1, 1], [2, 2]]);
    expect(await list()).toEqual(["1:1", "2:2"]);
  });
  it("follows a change of category, and leaves a player who only got an invitation off the list", async () => {
    await sync([[1, 2], [2, 2], [3, 1]], false);
    expect(await list()).toEqual(["2:1", "2:2"]);
  });
  it("removes nobody and adds nobody once the tournament has games", async () => {
    await sql`insert into club_champs_matches (champ_id) values (${champ})`;
    await sync([[1, 1], [2, 2], [4, 1]]);
    expect(await list()).toEqual(["2:1", "2:2"]);
  });
});
