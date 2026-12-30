import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.ENTRY_LIST_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const champ = id(900);

suite("every way of entering puts the player on the list the draw is made from (isolated)", () => {
  let sql: ReturnType<typeof postgres>;
  const list = async (c = champ) => (await sql`select club_member_id, partner_member_id, group_number from club_champs_entries where champ_id = ${c} order by 3, 1`)
    .map((r) => `${r.group_number}:${Number(String(r.club_member_id).slice(-3))}${r.partner_member_id ? `+${Number(String(r.partner_member_id).slice(-3))}` : ""}`);
  const reg = (member: number, cols: Record<string, unknown> = {}, c = champ) =>
    sql`insert into club_champs_registrations ${sql({ champ_id: c, club_member_id: id(member), status: "invited", division_choices: [1], ...cols } as any)}`;

  beforeAll(async () => {
    const admin = postgres({ host: "127.0.0.1", port: Number(port), user: "lovable", database: "postgres", onnotice: () => {} });
    await admin.unsafe("DROP DATABASE IF EXISTS entry_list_test"); await admin.unsafe("CREATE DATABASE entry_list_test"); await admin.end();
    sql = postgres({ host: "127.0.0.1", port: Number(port), user: "lovable", database: "entry_list_test", onnotice: () => {} });
    await sql.unsafe(`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE tournaments(id uuid PRIMARY KEY, beta_lifecycle jsonb);
      CREATE TABLE team_league_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tournament_id uuid);
      CREATE TABLE club_champs_registrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, club_member_id uuid, partner_member_id uuid,
        status text, confirmed_at timestamptz, registration_status text, registration_source text, fee_status text, division_choices int[], division_partners jsonb,
        created_at timestamptz DEFAULT now(), UNIQUE (champ_id, club_member_id));
      CREATE TABLE club_champs_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid, club_member_id uuid, partner_member_id uuid, group_number int, order_index int DEFAULT 0,
        UNIQUE (champ_id, club_member_id, group_number));
      CREATE TABLE club_champs_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), champ_id uuid);
      CREATE FUNCTION registration_partner_for(r club_champs_registrations, p_group int) RETURNS uuid LANGUAGE sql AS
        $$ SELECT CASE WHEN r.division_partners IS NULL THEN r.partner_member_id ELSE NULLIF(r.division_partners ->> p_group::text, '')::uuid END $$;
      -- Copy of the live pair writer: one row per pair.
      CREATE FUNCTION champ_sync_pair_entries(p_champ_id uuid, p_group_number int, p_a uuid, p_b uuid) RETURNS void LANGUAGE plpgsql AS $$
      DECLARE v_next int; v_keep uuid; v_primary uuid;
      BEGIN
        SELECT e.id, e.club_member_id INTO v_keep, v_primary FROM club_champs_entries e
         WHERE e.champ_id = p_champ_id AND e.group_number = p_group_number AND e.club_member_id IN (p_a, p_b)
         ORDER BY (e.club_member_id = p_a) DESC, e.order_index LIMIT 1;
        IF v_keep IS NULL THEN
          SELECT COALESCE(MAX(order_index), -1) + 1 INTO v_next FROM club_champs_entries WHERE champ_id = p_champ_id AND group_number = p_group_number;
          INSERT INTO club_champs_entries (champ_id, club_member_id, group_number, order_index, partner_member_id) VALUES (p_champ_id, p_a, p_group_number, v_next, p_b);
        ELSE
          UPDATE club_champs_entries SET partner_member_id = CASE WHEN v_primary = p_a THEN p_b ELSE p_a END WHERE id = v_keep;
          DELETE FROM club_champs_entries e WHERE e.champ_id = p_champ_id AND e.group_number = p_group_number AND e.club_member_id IN (p_a, p_b) AND e.id <> v_keep;
        END IF;
      END $$;
      -- Stands in for the live guard that can refuse a row on the draw list.
      CREATE FUNCTION refuse_member_66() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.club_member_id = '${id(66)}' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER refuse_member_66 BEFORE INSERT ON club_champs_entries FOR EACH ROW EXECUTE FUNCTION refuse_member_66();`);
    const file = readdirSync("drizzle/migrations").find((f) => f.startsWith("0812_"));
    // Twice: running it again must change nothing.
    for (let i = 0; i < 2; i++) await sql.unsafe(readFileSync(process.env.ENTRY_LIST_SQL || `drizzle/migrations/${file}`, "utf8"));
    await sql`insert into tournaments values (${champ}, '{}'), (${id(901)}, null), (${id(902)}, '{}'), (${id(903)}, '{}')`;
    await sql`insert into team_league_events (tournament_id) values (${id(902)})`;
    await sql`insert into club_champs_matches (champ_id) values (${id(903)})`;
  });
  afterAll(async () => { await sql?.end(); });
  beforeEach(async () => { await sql`delete from club_champs_entries`; await sql`delete from club_champs_registrations`; });

  it("Confirm all: an invitation the organiser confirms is listed, one still unanswered is not", async () => {
    await reg(1); await reg(2);
    expect(await list()).toEqual([]);
    await sql`update club_champs_registrations set confirmed_at = now() where club_member_id = ${id(1)}`;
    expect(await list()).toEqual(["1:1"]);
  });

  it("Invite player: listed at once when no payment is needed, otherwise once it is paid online", async () => {
    await reg(3, { status: "paid", division_choices: [2] });
    await reg(4, { status: "pending_payment" });
    expect(await list()).toEqual(["2:3"]);
    await sql`update club_champs_registrations set status = 'paid' where club_member_id = ${id(4)}`;
    expect(await list()).toEqual(["1:4", "2:3"]);
  });

  it("a member entering himself is listed, also when the entry is marked registered or on account", async () => {
    await reg(5, { confirmed_at: new Date() });
    await reg(6, { registration_status: "registered" });
    await reg(7, { fee_status: "on_account" });
    expect(await list()).toEqual(["1:5", "1:6", "1:7"]);
  });

  it("a pair is listed once, and only when both players are entered and name each other", async () => {
    const partners = (other: number) => sql.json({ "1": id(other) });
    await reg(8, { confirmed_at: new Date(), division_partners: partners(9) });
    expect(await list()).toEqual([]);
    await reg(9, { division_partners: partners(8) });
    expect(await list()).toEqual([]);
    await sql`update club_champs_registrations set status = 'paid' where club_member_id = ${id(9)}`;
    expect(await list()).toEqual(["1:9+8"]);
    // Saving either entry again adds nothing.
    await sql`update club_champs_registrations set division_partners = ${partners(9)}, partner_member_id = ${id(9)} where club_member_id = ${id(8)}`;
    expect(await list()).toEqual(["1:9+8"]);
  });

  it("a single player who then gets a partner becomes one pair row", async () => {
    await reg(10, { confirmed_at: new Date() }); await reg(11, { confirmed_at: new Date() });
    expect(await list()).toEqual(["1:10", "1:11"]);
    await sql`update club_champs_registrations set division_partners = ${sql.json({ "1": id(11) })} where club_member_id = ${id(10)}`;
    await sql`update club_champs_registrations set division_partners = ${sql.json({ "1": id(10) })} where club_member_id = ${id(11)}`;
    expect(await list()).toEqual(["1:11+10"]);
  });

  it("follows a change of category and never adds a player who pulled out", async () => {
    await reg(12, { confirmed_at: new Date() });
    await sql`update club_champs_registrations set division_choices = '{2,3}' where club_member_id = ${id(12)}`;
    expect(await list()).toEqual(["2:12", "3:12"]);
    await reg(13, { confirmed_at: new Date(), status: "withdrawn" });
    expect(await list()).toEqual(["2:12", "3:12"]);
  });

  it("leaves a tournament with games, one from the previous builder and a Diamond League alone", async () => {
    for (const n of [901, 902, 903]) {
      await reg(14, { confirmed_at: new Date() }, id(n));
      expect(await list(id(n))).toEqual([]);
    }
  });

  it("still saves the entry when the list refuses the player", async () => {
    await reg(66, { status: "paid" });
    expect(await list()).toEqual([]);
    const [row] = await sql`select status from club_champs_registrations where club_member_id = ${id(66)}`;
    expect(row.status).toBe("paid");
  });

  it("only its own database role may run the helpers", async () => {
    const rows = await sql`select has_function_privilege('authenticated', '_champ_sync_entered_registration(uuid)', 'execute') a, has_function_privilege('anon', '_champ_sync_entered_registration(uuid)', 'execute') b`;
    expect(rows[0]).toEqual({ a: false, b: false });
  });
});
