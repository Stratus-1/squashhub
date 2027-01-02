import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.CHALLENGE_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sam = id(1), alex = id(2), login = (member: string) => member.replace("8000", "9000");

suite("the length of a challenge (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
  const file = (name: string) => readFileSync(`drizzle/migrations/${name}.sql`, "utf8");

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE 'CREATE ROLE ' || r; END IF; END LOOP; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE clubs(id uuid PRIMARY KEY, booking_slot_minutes integer);
      CREATE TABLE courts(id integer PRIMARY KEY, club_id uuid);
      CREATE TABLE club_members(id uuid PRIMARY KEY, user_id uuid, club_id uuid, name text, status text DEFAULT 'active');
      CREATE TABLE notifications(club_member_id uuid, user_id uuid, title text, message text, type text, url text, data jsonb);
      CREATE TABLE challenges(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, challenger_id uuid, opponent_id uuid, challenger_member_id uuid, opponent_member_id uuid,
        proposed_date date, proposed_time time, counter_date date, counter_time time, court_id integer, status text DEFAULT 'pending');
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, court_id integer, user_id uuid, club_member_id uuid, opponent_id uuid, opponent_member_id uuid,
        date date, start_time time, end_time time, challenge_id uuid, is_friendly boolean, source text, booking_type text, status text);
      INSERT INTO courts VALUES (1, '${club}'), (2, '${club}');
      INSERT INTO club_members(id, user_id, club_id, name) VALUES ('${sam}', '${login(sam)}', '${club}', 'Sam'), ('${alex}', '${login(alex)}', '${club}', 'Alex');`);
    await sql.unsafe(file("0846_challenge_length"));
    await sql.unsafe(file("0846_challenge_length")); // a second run must do no harm
  });
  afterAll(() => sql.end());
  beforeEach(() => sql.unsafe("TRUNCATE clubs, challenges, bookings, notifications"));

  const sent = async (slot: number | null, minutes?: number) => {
    await sql`INSERT INTO clubs VALUES (${club}, ${slot})`;
    const [row] = await sql`INSERT INTO challenges(club_id, challenger_id, opponent_id, challenger_member_id, opponent_member_id, proposed_date, proposed_time, court_id, duration_minutes)
      VALUES (${club}, ${login(alex)}, ${login(sam)}, ${alex}, ${sam}, '2027-01-07', '18:30', 1, ${minutes ?? null}) RETURNING id`;
    return row.id as string;
  };
  const as = (member: string) => sql`SELECT set_config('request.jwt.claim.sub', ${login(member)}, false)`;
  const booked = async () => (await sql`SELECT court_id, club_member_id, start_time::text AS from, end_time::text AS until FROM bookings`).map((b) => ({ ...b }));

  it.each([[45, 45, "19:15:00"], [45, 90, "20:00:00"], [30, 60, "19:30:00"], [45, undefined, "19:15:00"], [30, undefined, "19:30:00"], [null, undefined, "19:30:00"]])(
    "times of %s minutes, %s chosen: the court is booked until %s", async (slot, minutes, until) => {
      const challenge = await sent(slot, minutes);
      await as(sam);
      await sql`UPDATE challenges SET status = 'accepted' WHERE id = ${challenge}`;
      expect(await booked()).toEqual([{ court_id: 1, club_member_id: alex, from: "18:30:00", until }]);
    });

  it("takes another court when that is saved first, but not in the same step", async () => {
    const challenge = await sent(45, 45);
    await as(sam);
    await expect(sql`UPDATE challenges SET status = 'accepted', court_id = 2 WHERE id = ${challenge}`).rejects.toThrow(/saved court/);
    await sql`UPDATE challenges SET court_id = 2 WHERE id = ${challenge}`;
    await sql`UPDATE challenges SET status = 'accepted' WHERE id = ${challenge}`;
    expect((await booked())[0].court_id).toBe(2);
  });

  const told = async () => (await sql`SELECT club_member_id AS to, user_id AS login, message FROM notifications`).map((m) => ({ ...m }));

  it("the challenged player suggests a longer game, and only the challenger can say yes to it", async () => {
    const challenge = await sent(45, 45);
    await as(sam);
    await expect(sql`UPDATE challenges SET duration_minutes = 90 WHERE id = ${challenge}`).rejects.toThrow(/Only the challenger/);
    await expect(sql`UPDATE challenges SET status = 'accepted', duration_minutes = 90 WHERE id = ${challenge}`).rejects.toThrow(/Only the challenger/);
    await expect(sql`UPDATE challenges SET counter_date = proposed_date, counter_time = proposed_time, counter_duration_minutes = 60 WHERE id = ${challenge}`).rejects.toThrow(/no challenges of 60/);
    await sql`UPDATE challenges SET counter_date = proposed_date, counter_time = proposed_time, counter_duration_minutes = 90 WHERE id = ${challenge}`;
    expect(await told()).toEqual([{ to: alex, login: login(alex), message: "Sam suggests Thu 7 Jan at 18:30, 90 min. Accept it, or choose another time." }]);
    await as(alex);
    await expect(sql`UPDATE challenges SET status = 'accepted' WHERE id = ${challenge}`).rejects.toThrow(/saved length/); // an app that doesn't show it
    await sql`UPDATE challenges SET status = 'accepted', duration_minutes = 90 WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ club_member_id: alex, from: "18:30:00", until: "20:00:00" }]);
    expect(await told()).toHaveLength(1);
    await expect(sql`UPDATE challenges SET duration_minutes = 45 WHERE id = ${challenge}`).rejects.toThrow(/after the answer/);
  });

  it("the challenger may ask again with the short game, and doesn't get to accept a length nobody suggested", async () => {
    const challenge = await sent(45, 45);
    await as(sam);
    await sql`UPDATE challenges SET counter_date = '2027-01-08', counter_time = '17:45', counter_duration_minutes = 45 WHERE id = ${challenge}`;
    await as(alex);
    await expect(sql`UPDATE challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time, duration_minutes = 90 WHERE id = ${challenge}`).rejects.toThrow(/saved length/);
    await sql`UPDATE challenges SET proposed_date = '2027-01-09', duration_minutes = 90, counter_date = null, counter_time = null, counter_duration_minutes = null WHERE id = ${challenge}`;
    expect((await told())[1]).toEqual({ to: sam, login: login(sam), message: "Alex suggests Sat 9 Jan at 18:30, 90 min. Accept it, or choose another time." });
    await as(sam);
    await sql`UPDATE challenges SET status = 'accepted' WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ from: "18:30:00", until: "20:00:00" }]);
  });

  it("only the challenged player suggests a length, and an app without lengths can still accept a time", async () => {
    const challenge = await sent(45);
    await as(alex);
    await expect(sql`UPDATE challenges SET counter_date = proposed_date, counter_time = proposed_time, counter_duration_minutes = 90 WHERE id = ${challenge}`).rejects.toThrow(/Only the challenged player/);
    await as(sam);
    await sql`UPDATE challenges SET counter_date = '2027-01-08', counter_time = '17:45' WHERE id = ${challenge}`;
    await as(alex);
    await sql`UPDATE challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ from: "17:45:00", until: "18:30:00" }]);
  });

  it("a suggested length goes away with its time, also when an app without lengths drops it", async () => {
    const challenge = await sent(45, 45);
    await as(sam);
    await sql`UPDATE challenges SET counter_date = '2027-01-08', counter_time = '17:45', counter_duration_minutes = 90 WHERE id = ${challenge}`;
    await as(alex);
    await sql`UPDATE challenges SET proposed_date = '2027-01-09', counter_date = null, counter_time = null WHERE id = ${challenge}`;
    await as(sam);
    await sql`UPDATE challenges SET counter_date = '2027-01-10', counter_time = '17:00' WHERE id = ${challenge}`;
    expect((await told()).map((m) => m.message.split(", ")[1].split(".")[0])).toEqual(["90 min", "45 min", "45 min"]);
    await as(alex);
    await sql`UPDATE challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ from: "17:00:00", until: "17:45:00" }]);
  });

  it("the challenger takes a suggested time and length together, or neither", async () => {
    const challenge = await sent(45, 45);
    await as(sam);
    await sql`UPDATE challenges SET counter_date = '2027-01-08', counter_time = '17:45', counter_duration_minutes = 90 WHERE id = ${challenge}`;
    await as(alex);
    await expect(sql`UPDATE challenges SET status = 'accepted', duration_minutes = 90 WHERE id = ${challenge}`).rejects.toThrow(/saved date and time/);
    await expect(sql`UPDATE challenges SET counter_duration_minutes = null WHERE id = ${challenge}`).rejects.toThrow(/Only the challenged player/);
    await sql`UPDATE challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time, duration_minutes = 90 WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ from: "17:45:00", until: "19:15:00" }]);
  });

  it("tells nobody of another club, and names nobody of one", async () => {
    const other = id(3), challenge = await sent(45, 45);
    await sql`INSERT INTO club_members(id, user_id, club_id, name) VALUES (${other}, ${login(other)}, ${id(99)}, 'Kim')`;
    await as(sam);
    await sql`UPDATE challenges SET challenger_member_id = ${other}, counter_date = '2027-01-08', counter_time = '17:45' WHERE id = ${challenge}`;
    await sql`UPDATE challenges SET challenger_member_id = null, challenger_id = ${login(other)}, counter_time = '18:30' WHERE id = ${challenge}`;
    expect(await told()).toEqual([]);
    await sql`UPDATE challenges SET challenger_id = ${login(alex)}, opponent_member_id = ${other}, counter_time = '19:15' WHERE id = ${challenge}`; // an older challenge: only a login
    expect(await told()).toEqual([{ to: alex, login: login(alex), message: "The other player suggests Fri 8 Jan at 19:15, 45 min. Accept it, or choose another time." }]);
    await sql`DELETE FROM club_members WHERE id = ${other}`;
  });

  it("another court alone is no news, and a new time without a length keeps the one that was asked", async () => {
    const challenge = await sent(45, 90);
    await as(sam);
    await sql`UPDATE challenges SET court_id = 2 WHERE id = ${challenge}`;
    expect(await told()).toEqual([]);
    await sql`UPDATE challenges SET counter_date = '2027-01-08', counter_time = '17:45' WHERE id = ${challenge}`;
    await as(alex);
    await sql`UPDATE challenges SET status = 'accepted', proposed_date = counter_date, proposed_time = counter_time WHERE id = ${challenge}`;
    expect(await booked()).toMatchObject([{ from: "17:45:00", until: "19:15:00" }]);
  });

  it.each([[45, 60], [30, 90], [null, 45]])("times of %s minutes: refuses %s", (slot, minutes) => expect(sent(slot, minutes)).rejects.toThrow(/no challenges of/));
});
