import { readFileSync } from "node:fs";
import postgres from "postgres";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";

// Explicit opt-in to a disposable localhost database; never uses app credentials.
const port = process.env.LIGHT_SHARE_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sam = id(1), alex = id(2), robin = id(3), login = (member: string) => member.replace("8000", "9000");

/** A function as it was last installed, from its own migration. */
const installed = (file: string, name: string) => {
  const source = readFileSync(`${file}.sql`, "utf8");
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const quote = source.slice(start).match(/AS (\$[a-zA-Z_]*\$)/)![1];
  const body = source.indexOf(quote, start) + quote.length;
  return `${source.slice(start, source.indexOf(quote, body) + quote.length)};`;
};

suite("the other player agrees before paying half of the lights (isolated)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), username: "lovable", database: "postgres", max: 1, onnotice: () => {} });
  const migration = readFileSync("drizzle/migrations/0841_partner_agrees_to_share_lights.sql", "utf8");

  beforeAll(async () => {
    await sql.unsafe(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO PUBLIC;
      DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO PUBLIC;
      DROP SCHEMA IF EXISTS cron CASCADE; CREATE SCHEMA cron;
      CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
      DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE 'CREATE ROLE ' || r; END IF; END LOOP; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TYPE gl_account AS ENUM ('debtors', 'light_fees_income', 'visitor_income', 'bank_current', 'free_court_lights', 'member_credits');
      CREATE TABLE clubs(id uuid PRIMARY KEY, name text, lights_integration_enabled boolean, light_fee_per_hour numeric, booking_confirm_enabled boolean,
        booking_confirm_channels text[], free_lights_shared_mode text DEFAULT 'own_share', currency_symbol text DEFAULT 'R', currency_code text DEFAULT 'ZAR',
        min_booking_balance numeric, external_booking_provider text, uses_gobook boolean, max_bookings_per_day integer, max_peak_bookings_per_day integer, peak_limit_off_same_day boolean,
        booking_days_ahead integer, block_back_to_back_bookings boolean, peak_late_cancel_fee numeric, peak_no_show_fee numeric, allow_solo_bookings boolean,
        require_visitor_for_member_booking boolean, peak_cancel_restrict_enabled boolean, peak_late_cancel_allowed boolean, gobook_api_enabled boolean);
      CREATE TABLE club_booking_category_rules(id uuid DEFAULT gen_random_uuid(), club_id uuid, fee_category_id uuid, max_per_day integer, max_peak_per_day integer, peak_limit_off_same_day boolean,
        advance_days integer, back_to_back_blocked boolean, late_cancel_mode text, late_cancel_penalty numeric, no_show_penalty numeric, min_booking_balance numeric,
        min_booking_balance_disabled boolean, allow_solo_bookings boolean, peak_light_fee_per_hour numeric, normal_light_fee_per_hour numeric);
      CREATE TABLE club_member_credit_defaults(club_id uuid, amount numeric);
      CREATE TABLE member_credit_allowance_overrides(club_member_id uuid, club_id uuid, amount numeric);
      CREATE TABLE stitch_mandates(club_member_id uuid, club_id uuid, status text, frequency text, suspended_at timestamptz);
      CREATE TABLE club_member_fee_payments(club_member_id uuid, paid_by_member_id uuid, amount numeric, paid boolean, invoice_issued_at timestamptz, invoice_due_date date);
      CREATE TABLE courts(id integer PRIMARY KEY, club_id uuid, name text);
      CREATE TABLE member_fee_categories(id uuid, club_id uuid, free_court_lights boolean);
      CREATE TABLE club_members(id uuid PRIMARY KEY, user_id uuid, club_id uuid, name text, status text DEFAULT 'active', role text DEFAULT 'member', fee_category_id uuid,
        free_lights_override boolean, free_lights_yearly_limit numeric);
      CREATE TABLE profiles(id uuid, name text);
      CREATE TABLE club_champs_matches(id uuid, booking_id uuid);
      CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, booked_by_member_id uuid, user_id uuid, opponent_id uuid,
        opponent_member_id uuid, court_id integer DEFAULT 1, date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL, status text DEFAULT 'active',
        source text DEFAULT 'squashhub', external_id text, event_id uuid, challenge_id uuid, ops_purpose text, booking_type text DEFAULT 'match', guest_name text,
        light_fee_split text DEFAULT 'booker', is_friendly boolean, lights_requested boolean, gobook_sync_status text, gobook_sync_next_at timestamptz);
      GRANT SELECT ON bookings, club_members TO authenticated;
      CREATE TABLE notifications(id uuid DEFAULT gen_random_uuid(), club_member_id uuid, user_id uuid, title text, message text, type text, url text, data jsonb, read boolean DEFAULT false);
      CREATE TABLE audit_events(club_id uuid, actor_user_id uuid, entity_type text, entity_id uuid, action text, reason text, before_data jsonb, after_data jsonb);
      CREATE TABLE light_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, booking_id uuid, status text DEFAULT 'completed', started_at timestamptz DEFAULT now(), ended_at timestamptz,
        duration_minutes integer, fee_charged numeric, fee_per_hour numeric, opponent_fee_per_hour numeric, manual_by_member_id uuid);
      CREATE TABLE member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_id uuid, club_member_id uuid, amount numeric, type text,
        method text, status text, confirmed_at timestamptz, description text, reference text, created_at timestamptz DEFAULT now());
      CREATE TABLE club_journal_entries(club_id uuid, club_member_id uuid, account gl_account, debit numeric, credit numeric, description text, journal_ref uuid,
        transaction_id uuid, created_at timestamptz);
      CREATE TABLE light_fee_sponsorships(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid, allowance_member_id uuid, session_id uuid,
        booking_id uuid, charge_txn_id uuid UNIQUE, offset_txn_id uuid, amount numeric, duration_minutes numeric, reason text, created_at timestamptz DEFAULT now());
      CREATE FUNCTION public.booking_light_fee_per_hour(_booking_id uuid, _payer uuid) RETURNS numeric LANGUAGE sql STABLE AS $$ SELECT 40::numeric $$;
      CREATE FUNCTION public.is_club_admin_or_permitted(uuid, uuid, text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE FUNCTION public.refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF current_setting('test.rules', true) = '1' THEN RAISE EXCEPTION 'too little credit'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER zz_enforce_booking_credit_allowance BEFORE INSERT OR UPDATE ON bookings
        FOR EACH ROW WHEN (COALESCE(current_setting('app.ending_game', true), '') <> '1') EXECUTE FUNCTION refuse();`);
    // What the Player app's own functions call, as in mobile-shared-light-fee-db.test.ts.
    await sql.unsafe(`CREATE FUNCTION mobile_internal_secret_ok(s text) RETURNS boolean LANGUAGE sql AS $$ SELECT s = 'secret' $$;
      CREATE FUNCTION mobile_booking_assert_ready(text, uuid, _member uuid, integer, date, _start time, _minutes integer, _other uuid, uuid, text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
        SELECT jsonb_build_object('endTime', (_start + make_interval(mins => _minutes))::text, 'memberUserId', (SELECT user_id FROM club_members WHERE id = _member), 'opponentUserId', (SELECT user_id FROM club_members WHERE id = _other)) $$;
      CREATE FUNCTION mobile_booking_row_payload(bookings) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION wake_booking_confirmation(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
      CREATE FUNCTION booking_peak_late_status(uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;`);
    const lights = "drizzle/migrations/0639_yearly_free_light_member_allowance", notices = "drizzle/migrations/0690_booking_messages_follow_club_setup";
    for (const [file, name] of [
      ["supabase/migrations/20260315103951_0f7fb8d4-38e7-47f9-86b9-f43cc759a8e2", "is_member_owner"],
      ["supabase/migrations/20260926070537_efe51e6b-d383-4985-939a-1eb11e8d2639", "journal_light_fee_on_credit_debit"],
      [lights, "_free_lights_entitled"], [lights, "_free_lights_used"], [lights, "_free_lights_remaining"], [lights, "member_free_lights"],
      ["drizzle/migrations/0642_manual_admin_court_lights", "free_lights_sponsor"],
      [notices, "booking_notice_data"], [notices, "notify_on_booking_created"], [notices, "gate_auto_notifications"],
      ["drizzle/migrations/0702_booking_rules_per_membership_type", "_booking_category_rule"], ["drizzle/migrations/0705_category_balance_and_solo_booking_rules", "_club_booking_rules"],
      ["drizzle/migrations/0163_member_credit_eligibility_allowances", "member_credit_allowed"], ["drizzle/migrations/0346_gate_ignore_not_yet_due_invoices", "member_account_gate"],
      ["drizzle/migrations/0679_booking_opponent_audit_keeps_previous_opponent", "set_booking_opponent"],
      ["drizzle/migrations/0817_mobile_booking_shared_light_fee", "mobile_booking_create"], ["drizzle/migrations/0819_mobile_booking_update_visitor_and_end_game", "mobile_booking_update"],
    ]) await sql.unsafe(installed(file, name));
    await sql.unsafe(`CREATE TRIGGER notify_on_booking_created AFTER INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION notify_on_booking_created();
      CREATE TRIGGER gate BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION gate_auto_notifications();
      CREATE TRIGGER trg_journal_light_fee AFTER INSERT ON member_credit_transactions FOR EACH ROW EXECUTE FUNCTION journal_light_fee_on_credit_debit();`);
  });

  const migrate = () => sql.unsafe(migration);
  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE clubs, courts, club_members, bookings, notifications, audit_events, light_sessions, member_credit_transactions, club_journal_entries, light_fee_sponsorships,
        club_booking_category_rules, club_member_credit_defaults, member_credit_allowance_overrides, club_member_fee_payments CASCADE;
      SELECT set_config('test.rules', '', false);`);
    await migrate(); // every time again: a second run must change nothing
    await sql`insert into clubs values (${club}, 'Riverside', true, 40, true, ${["inapp"]})`;
    await sql`insert into courts values (1, ${club}, 'Court 1')`;
    for (const [member, name] of [[sam, "Sam"], [alex, "Alex"], [robin, "Robin"]]) await sql`insert into club_members(id, user_id, club_id, name) values (${member}, ${login(member)}, ${club}, ${name})`;
    await as(sam);
  });
  afterAll(async () => { await sql.end(); });

  const as = (member: string | null) => sql`SELECT set_config('test.uid', ${member ? login(member) : ""}, false)`;
  /** A game of Sam and Alex; `days` from today, noon to 12:45. */
  const book = async (split: string, days = 1, more: Record<string, unknown> = {}) => (await sql`INSERT INTO bookings ${sql({
    club_id: club, club_member_id: sam, user_id: login(sam), opponent_member_id: alex, opponent_id: login(alex), start_time: "12:00", end_time: "12:45", light_fee_split: split,
    date: new Date(Date.now() + days * 864e5).toISOString().slice(0, 10), ...more })} RETURNING id`)[0].id as string;
  const split = async (game: string) => (await sql`SELECT light_fee_split AS s FROM bookings WHERE id = ${game}`)[0].s;
  const row = async (game: string) => (await sql`SELECT * FROM booking_light_shares WHERE booking_id = ${game}`)[0];
  const told = (member: string) => sql`SELECT title, message, url, data FROM notifications WHERE club_member_id = ${member} ORDER BY title`;
  /** What the game looks like now, as the screen gets it. */
  const looks = async (game: string) => (await sql`SELECT _light_share_view(${game}) AS r`)[0].r?.game as string;
  const answer = async (game: string, yes: boolean, always = false, seen?: string) => (await sql`SELECT answer_light_share(${game}, ${seen ?? await looks(game)}, ${yes}, ${always}) AS r`)[0].r;
  /** The lights go off: what court-lights writes for a game that the booker pays. */
  const lightsOff = async (game: string, minutes = 45, partnerRate = 40) => {
    const at = new Date(Date.now() - 5 * 6e4), fee = Math.round(minutes / 60 * 40 * 100) / 100;
    await sql`insert into light_sessions ${sql({ club_id: club, booking_id: game, started_at: new Date(+at - minutes * 6e4), ended_at: at, duration_minutes: minutes, fee_charged: fee, fee_per_hour: 40, opponent_fee_per_hour: partnerRate })}`;
    return (await sql`insert into member_credit_transactions ${sql({ user_id: login(sam), club_id: club, club_member_id: sam, amount: fee, type: "credit", method: "system", status: "confirmed", confirmed_at: at, description: `Court lights – ${minutes}min on Court 1`, reference: game })} returning id`)[0].id as string;
  };
  const after = () => sql`SELECT light_share_after_game()`;
  /** What each player has paid, and what the books say. */
  const paid = async () => Object.fromEntries((await sql`SELECT m.name, sum(CASE t.type WHEN 'credit' THEN t.amount ELSE -t.amount END)::float AS paid,
    (SELECT sum(j.debit - j.credit)::float FROM club_journal_entries j WHERE j.club_member_id = m.id AND j.account = 'debtors') AS books
    FROM member_credit_transactions t JOIN club_members m ON m.id = t.club_member_id GROUP BY m.id, m.name`).map((r) => [r.name, [r.paid, r.books]]));

  it("lets the booker pay until the other player says yes, in one message", async () => {
    const game = await book("shared");
    expect(await split(game)).toBe("booker");
    const messages = await told(alex);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ title: "Court booked with you", url: `/share-lights/${(await row(game)).token}`, data: { booking_id: game } });
    expect(messages[0].message).toContain("You pay nothing unless you say yes");
    expect((await told(sam)).map((m) => m.url).join()).not.toContain("share-lights"); // the booker never gets the link
    await as(alex);
    expect(await answer(game, true)).toMatchObject({ state: "yes" });
    expect(await split(game)).toBe("shared");
  });

  it("asks nothing when the booker pays, and nothing without a light fee system", async () => {
    await book("booker");
    await sql`UPDATE clubs SET lights_integration_enabled = false`;
    expect(await split(await book("shared", 2))).toBe("shared");
    expect(await sql`SELECT * FROM booking_light_shares`).toHaveLength(0);
  });

  it("asks also when the app chooses sharing just after booking, and where the club switched its messages off", async () => {
    const game = await book("booker");
    await sql`UPDATE bookings SET light_fee_split = 'shared' WHERE id = ${game}`;
    expect(await split(game)).toBe("booker");
    expect((await told(alex)).map((m) => m.title)).toEqual(["Court booked with you", "Share the court lights?"]);
    await sql`UPDATE bookings SET light_fee_split = 'split' WHERE id = ${game}`; // the Player app saves it again: not asked twice
    expect(await told(alex)).toHaveLength(2);
    await sql`UPDATE clubs SET booking_confirm_enabled = false`;
    await book("split", 3);
    expect(await told(alex)).toHaveLength(3);
  });

  it("leaves bookings that were shared before it as they are", async () => {
    await sql.unsafe("DROP TRIGGER zz_light_share_needs_yes ON bookings; DROP TRIGGER aa_light_share_ask ON bookings");
    const old = await book("split");
    await migrate();
    await sql`UPDATE bookings SET light_fee_split = 'shared', opponent_member_id = opponent_member_id WHERE id = ${old}`;
    expect(await split(old)).toBe("shared");
    expect(await sql`SELECT * FROM booking_light_shares`).toHaveLength(0);
  });

  it("asks the new player when the other player changes, and the old one can no longer answer", async () => {
    const game = await book("shared");
    await as(alex); await answer(game, true); await as(sam);
    const { token } = await row(game);
    await sql`SELECT set_booking_opponent(${game}, ${robin})`;
    expect(await split(game)).toBe("booker");
    expect((await told(robin))[0].message).toContain("half of the lights");
    expect((await sql`SELECT light_share_link(${token}, NULL, true) AS r`)[0].r).toEqual({ state: "gone" });
    await as(alex);
    await expect(answer(game, true)).rejects.toThrow("Only the other player");
    // Robin is taken off and Alex is back: still asked, the booker wanted to share.
    await as(sam);
    await sql`SELECT set_booking_opponent(${game}, NULL)`;
    await sql`SELECT set_booking_opponent(${game}, ${alex})`;
    expect(await row(game)).toMatchObject({ opponent_member_id: alex, status: "asked" });
  });

  it("cannot be answered by the booker, and the booker cannot write or read the key", async () => {
    const game = await book("shared");
    await expect(answer(game, true)).rejects.toThrow("Only the other player");
    await sql.unsafe("SET ROLE authenticated");
    try {
      const seen = (await sql`SELECT booking_light_share(${game}) AS r`)[0].r;
      expect(seen).toMatchObject({ state: "asked", booker: "Sam", partner: "Alex" });
      expect(JSON.stringify(seen)).not.toContain("token");
      await expect(sql`SELECT token FROM booking_light_shares`).rejects.toThrow("permission denied");
      await expect(sql`UPDATE booking_light_shares SET status = 'yes'`).rejects.toThrow("permission denied");
      await expect(sql`INSERT INTO light_share_always VALUES (${alex}, ${sam})`).rejects.toThrow("permission denied");
      await expect(sql`SELECT _light_share_answer(${game}, ${id(99)}::uuid, 'x', true, false)`).rejects.toThrow("permission denied");
      await as(robin);
      expect((await sql`SELECT booking_light_share(${game}) AS r`)[0].r).toBeNull();
      await expect(sql`SELECT my_light_shares(${alex})`).rejects.toThrow("Not allowed");
    } finally { await sql.unsafe("RESET ROLE"); }
  });

  it("opens the private page without changing anything, and works without a login", async () => {
    const game = await book("shared");
    const { token } = await row(game);
    await as(null);
    await sql.unsafe("SET ROLE anon");
    try {
      expect((await sql`SELECT light_share_link(${token}) AS r`)[0].r).toMatchObject({ state: "asked", booker: "Sam", court: "Court 1", club: "Riverside", half: 15, charged: false });
      expect((await sql`SELECT light_share_link(${id(99)}, 'x', true) AS r`)[0].r).toEqual({ state: "gone" });
      const { game: seen } = (await sql`SELECT light_share_link(${token}) AS r`)[0].r;
      expect((await sql`SELECT light_share_link(${token}, ${seen}, true) AS r`)[0].r).toMatchObject({ state: "yes" });
    } finally { await sql.unsafe("RESET ROLE"); }
    expect(await split(game)).toBe("shared");
  });

  /** Members book on credit they have: `amount` for Alex, on the club's books. */
  const credit = async (amount: number) => {
    await sql`UPDATE clubs SET min_booking_balance = 20`;
    await sql`INSERT INTO club_journal_entries ${sql({ club_id: club, club_member_id: alex, account: "debtors", debit: 0, credit: amount })}`;
  };
  const linkLooks = async (token: string) => (await sql`SELECT light_share_link(${token}) AS r`)[0].r.game as string;
  const link = async (token: string, yes: boolean | null = null, always = false) => (await sql`SELECT light_share_link(${token}, ${yes === null ? null : await linkLooks(token)}, ${yes}, ${always}) AS r`)[0].r;

  it("asks a player with too little credit to top up first, and until then the booker pays", async () => {
    const game = await book("shared"), { token } = await row(game);
    await credit(10);
    await as(alex);
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.asks).toMatchObject([{ half: 15, short: true, short_by: 5 }]);
    expect(await answer(game, true, true)).toMatchObject({ state: "asked", short: true, short_by: 5 });
    expect(await link(token, true, true)).toMatchObject({ state: "asked", short: true });
    expect(await split(game)).toBe("booker");
    expect(await row(game)).toMatchObject({ status: "asked", answered_at: null });
    expect(await sql`SELECT * FROM light_share_always`).toHaveLength(0);
    expect((await told(alex)).every((m) => !/credit|top up/i.test(m.message))).toBe(true); // an email can be read by others
    await credit(5); // topped up: exactly half
    expect(await answer(game, true)).toMatchObject({ state: "yes", short: false });
    expect(await split(game)).toBe("shared");
  });

  it("lets a player with too little credit say no, and top up later for a yes", async () => {
    const game = await book("shared", -1);
    await lightsOff(game); await credit(0); await as(alex);
    expect(await answer(game, false)).toMatchObject({ state: "no", short: true });
    expect(await answer(game, true)).toMatchObject({ state: "no", short: true });
    await after();
    expect(await paid()).toEqual({ Sam: [30, 30] });
    await credit(15);
    expect(await answer(game, true)).toMatchObject({ state: "yes" });
    await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 0] }); // nothing left, and no debt
  });

  it("never tells the booker about the credit of the other player, and the link not how much", async () => {
    const game = await book("shared"), { token } = await row(game);
    await credit(-200);
    const seen = async () => (await sql`SELECT booking_light_share(${game}) AS r`)[0].r;
    expect(await seen()).toMatchObject({ state: "asked" });
    expect(Object.keys(await seen()).join()).not.toContain("short");
    expect(await link(token)).toMatchObject({ short: true });
    expect(await link(token)).not.toHaveProperty("short_by");
    await as(alex);
    expect(await seen()).toMatchObject({ short: true, short_by: 215 });
    await as(null); await sql`SET ROLE anon`;
    try { for (const call of [`_light_share_short('${alex}', 1)`, `_light_share_always('${alex}', '${sam}', 1)`, `_light_share_own_view('${game}')`]) await expect(sql.unsafe(`SELECT ${call}`), call).rejects.toThrow(/permission denied/); } finally { await sql`RESET ROLE`; }
  });

  it("follows the club's own rule for credit", async () => {
    const game = await book("shared"), short = async () => (await link((await row(game)).token)).short;
    await credit(0);
    expect(await short()).toBe(true);
    await sql`INSERT INTO member_credit_allowance_overrides VALUES (${alex}, ${club}, 15)`; // the club lets Alex owe this much
    expect(await short()).toBe(false);
    await sql`TRUNCATE member_credit_allowance_overrides`;
    await sql`UPDATE club_members SET free_lights_override = true WHERE id = ${alex}`; // the club pays
    expect(await short()).toBe(false);
    await sql`UPDATE club_members SET free_lights_override = NULL, fee_category_id = ${id(70)} WHERE id = ${alex}`;
    expect(await short()).toBe(true);
    await sql`INSERT INTO club_booking_category_rules (club_id, fee_category_id, min_booking_balance_disabled) VALUES (${club}, ${id(70)}, true)`;
    expect(await short()).toBe(false);
    await sql`TRUNCATE club_booking_category_rules`;
    await sql`UPDATE clubs SET min_booking_balance = NULL`; // a club where members may book without credit
    expect(await short()).toBe(false);
  });

  it("asks for the credit of the whole game while more is coming", async () => {
    const game = await book("shared", -1), half = async () => (await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.asks[0].half;
    await as(alex); await lightsOff(game, 15); // moved to another court after a quarter of an hour
    expect(await half()).toBe(5);
    await sql`INSERT INTO light_sessions ${sql({ club_id: club, booking_id: game, status: "active", fee_per_hour: 80, opponent_fee_per_hour: 80 })}`; // on again, at the rate from before the club changed it
    expect(await half()).toBe(30);
    await credit(5);
    expect(await answer(game, true)).toMatchObject({ state: "asked", short: true, short_by: 25 });
    await sql`DELETE FROM light_sessions WHERE status = 'active'`;
    await lightsOff(game, 30);
    await sql`UPDATE member_credit_transactions SET confirmed_at = now() WHERE amount = 20`; // charged just now, so not counted yet
    expect(await half()).toBe(15);
    await sql`UPDATE member_credit_transactions SET confirmed_at = now() - interval '3 minutes' WHERE amount = 20`;
    expect(await half()).toBe(15);
  });

  it("asks for the credit at the price of the game, also just after the lights went off", async () => {
    const game = await book("shared", -1);
    await lightsOff(game, 45, 80); // the club charges 40 now
    await sql`UPDATE member_credit_transactions SET confirmed_at = now()`;
    await credit(20); await as(alex);
    expect(await answer(game, true)).toMatchObject({ state: "asked", half: 30, short: true, short_by: 10 });
  });

  it("asks again instead of always, while there is too little credit", async () => {
    await as(alex); await answer(await book("shared"), true, true); await as(sam);
    await credit(14); // half of 45 minutes is R15
    expect(await split(await book("shared", 2))).toBe("booker");
    await credit(1);
    expect(await split(await book("shared", 3))).toBe("shared");
    const long = await book("shared", 4, { end_time: "14:00" });
    expect(await split(long)).toBe("booker"); // two hours cost more
    const { asks: _, always, ...rest } = (await sql`SELECT my_light_shares(${sam}) AS r`)[0].r; // Sam can't tell that Alex always shares, so not why this one is asked
    expect([always, rest]).toEqual([[], {}]);
    expect((await sql`SELECT booking_light_share(${long}) AS r`)[0].r).not.toHaveProperty("always");
    await sql`UPDATE club_members SET fee_category_id = ${id(70)} WHERE id = ${alex}`; // a cheaper membership: R15 is half of two hours
    await sql`INSERT INTO club_booking_category_rules (club_id, fee_category_id, peak_light_fee_per_hour, normal_light_fee_per_hour) VALUES (${club}, ${id(70)}, 15, 10)`;
    expect(await split(await book("shared", 5, { end_time: "14:00" }))).toBe("shared");
    await as(alex);
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.always).toHaveLength(1); // still their choice
  });

  it("saves a yes without the rules for making a booking, which look at the booker", async () => {
    const game = await book("shared");
    await as(alex);
    await sql`SELECT set_config('test.rules', '1', false)`;
    expect(await answer(game, true)).toMatchObject({ state: "yes" });
    await expect(sql`UPDATE bookings SET date = date + 1 WHERE id = ${game}`).rejects.toThrow("too little credit");
  });

  it("keeps a no with the booker, who hears it once, and lets it become a yes", async () => {
    const game = await book("shared");
    await as(alex);
    await answer(game, false); await answer(game, false);
    expect(await split(game)).toBe("booker");
    expect((await told(sam)).filter((m) => m.title === "Lights not shared")).toHaveLength(1);
    await answer(game, true);
    expect(await split(game)).toBe("shared");
    expect(await answer(game, false)).toMatchObject({ state: "yes" }); // a yes stands
  });

  it("remembers always, for this booker only, until it is stopped", async () => {
    await as(alex); await answer(await book("shared"), true, true); await as(sam);
    const next = await book("shared", 2);
    expect(await split(next)).toBe("shared");
    expect((await told(alex)).filter((m) => m.message.includes("You share the lights"))).toHaveLength(1);
    expect(await split(await book("shared", 3, { club_member_id: robin, user_id: login(robin) }))).toBe("booker");
    await expect(sql`SELECT stop_light_share_always(${alex}, ${sam})`).rejects.toThrow("Not allowed");
    await as(alex);
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r).toMatchObject({ always: [{ id: sam, name: "Sam" }], asks: [{ booker: "Robin" }] });
    await sql`SELECT stop_light_share_always(${alex}, ${sam})`;
    expect(await split(await book("shared", 4))).toBe("booker");
  });

  it("needs no question when both players use one login", async () => {
    await sql`UPDATE club_members SET user_id = ${login(sam)} WHERE id = ${alex}`;
    expect(await split(await book("shared"))).toBe("shared");
    // Somebody who books for them does not say yes for them.
    await as(robin);
    expect(await split(await book("shared"))).toBe("booker");
  });

  it("moves half back on a yes after the game, once, and the books follow", async () => {
    const game = await book("shared", -2);
    await lightsOff(game);
    expect(await paid()).toEqual({ Sam: [30, 30] });
    await as(alex);
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.asks).toMatchObject([{ charged: true, over: true, half: 15 }]);
    await answer(game, true); await answer(game, true);
    await after(); await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 15] });
    expect((await sql`SELECT sum(credit - debit)::float AS income FROM club_journal_entries WHERE account = 'light_fees_income'`)[0].income).toBe(30);
  });

  it("charges the other player at his own rate, as a shared game does", async () => {
    const game = await book("shared", -1);
    await lightsOff(game, 45, 20);
    await as(alex); await answer(game, true); await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [7.5, 7.5] });
  });

  it("does not give back what the club paid, and lets the club pay for a player with free lights", async () => {
    const game = await book("shared", -1);
    await sql`UPDATE club_members SET free_lights_override = true WHERE id = ${sam}`;
    const charge = await lightsOff(game);
    await sql`SELECT free_lights_sponsor((SELECT id FROM light_sessions), ARRAY[${charge}::uuid])`;
    await as(alex); await answer(game, true); await after();
    expect(await paid()).toEqual({ Sam: [0, 0] });

    await as(sam); await sql`UPDATE club_members SET free_lights_override = (id = ${alex})`;
    const other = await book("shared", -2);
    await sql`TRUNCATE member_credit_transactions, club_journal_entries, light_sessions`;
    await lightsOff(other);
    await as(alex); await answer(other, true); await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [0, 0] });
  });

  it("reminds both once after a game with lights, and closes after seven days", async () => {
    const game = await book("shared", -2), dark = await book("shared", -3), late = await book("shared", -9);
    await lightsOff(game); await lightsOff(late);
    await sql`TRUNCATE notifications`;
    await sql`SELECT light_share_after_game()`; await sql`SELECT light_share_after_game()`;
    expect((await told(alex)).map((m) => [m.title, m.url])).toEqual([["Share the court lights?", `/share-lights/${(await row(game)).token}`]]);
    expect((await told(sam)).map((m) => m.title)).toEqual(["Lights not shared yet"]);
    await as(alex);
    expect(await answer(late, true)).toMatchObject({ state: "closed" });
    expect(await split(late)).toBe("booker");
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.asks.map((ask: { booking_id: string }) => ask.booking_id)).toEqual([game]);
    expect(await row(dark)).toMatchObject({ reminded_at: null });
  });

  it("settles a yes that came while the lights were being charged", async () => {
    const game = await book("shared", -1);
    await as(alex); await answer(game, true);
    await lightsOff(game);
    await sql`SELECT light_share_after_game()`;
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 15] });
  });

  it("gives the key to nobody else, also not in a message the booker writes to himself", async () => {
    const game = await book("shared"), { token } = await row(game);
    const [mine] = await sql`INSERT INTO notifications ${sql({ club_member_id: alex, user_id: login(sam), title: "Court booked with you", message: "x", url: "/bookings", data: { booking_id: game } })} RETURNING url, message`;
    expect(mine).toEqual({ url: "/bookings", message: "x" });
    await sql`UPDATE club_members SET user_id = NULL WHERE id = ${robin}`; // no login yet: still asked, by email
    const other = await book("shared", 2, { opponent_member_id: robin, opponent_id: null });
    expect((await told(robin)).map((m) => m.url)).toEqual([`/share-lights/${(await row(other)).token}`]);
    // The answer of the player before, while the booker already chose someone else.
    expect((await sql`SELECT _light_share_answer(${other}, ${token}, ${await looks(other)}, true, true) AS r`)[0].r).toEqual({ state: "gone" });
    expect(await split(other)).toBe("booker");
  });

  it("asks again when the game gets longer or moves, not when it gets shorter", async () => {
    const game = await book("shared"), save = (more: Record<string, unknown>) => sql`UPDATE bookings SET ${sql(more)} WHERE id = ${game}`;
    const yes = async () => { await as(alex); await answer(game, true); await as(sam); };
    await yes();
    await save({ end_time: "12:30" });
    expect(await split(game)).toBe("shared");
    await save({ end_time: "13:30" });
    expect(await split(game)).toBe("booker");
    expect((await told(alex)).map((m) => m.title)).toEqual(["Court booked with you", "Share the court lights?"]);
    await yes();
    await save({ start_time: "11:00" });
    expect(await split(game)).toBe("booker");
    await as(alex); await answer(game, true, true); await as(sam);
    await save({ start_time: "10:00" });
    expect(await split(game)).toBe("shared"); // always
  });

  it("asks about the new time when the game moves before the answer, and the old link no longer works", async () => {
    const game = await book("shared"), { token } = await row(game);
    await sql`UPDATE bookings SET start_time = '09:00', end_time = '10:00' WHERE id = ${game}`;
    expect(await row(game)).toMatchObject({ opponent_member_id: alex, status: "asked" });
    expect(await split(game)).toBe("booker");
    expect((await sql`SELECT light_share_link(${token}, NULL, true) AS r`)[0].r).toEqual({ state: "gone" });
    expect((await told(alex)).at(-1)).toMatchObject({ title: "Share the court lights?" });
    // Shorter costs less, so the question stands.
    const now = (await row(game)).token;
    await sql`UPDATE bookings SET end_time = '09:45' WHERE id = ${game}`;
    expect((await row(game)).token).toBe(now);
    await as(alex); await answer(game, true); await as(sam);
    expect(await split(game)).toBe("shared");
  });

  it("does not take an answer about a game that changed while the question was on the screen", async () => {
    const game = await book("shared"), seen = await looks(game), first = (await row(game)).token;
    await sql`UPDATE bookings SET start_time = '09:00', end_time = '10:00' WHERE id = ${game}`;
    await as(alex);
    expect(await answer(game, true, true, seen)).toMatchObject({ state: "asked", start_time: "09:00", end_time: "10:00" });
    expect([await split(game), (await row(game)).status, (await sql`SELECT * FROM light_share_always`).length]).toEqual(["booker", "asked", 0]);
    expect((await row(game)).token).not.toBe(first);
    const now = await looks(game);
    expect(await answer(game, false, false, now)).toMatchObject({ state: "no" });
    // After a no the link stays the same, also when the game moves: the page may still show the old time.
    const { token } = await row(game);
    await as(sam); await sql`UPDATE bookings SET end_time = '11:00' WHERE id = ${game}`;
    expect((await sql`SELECT light_share_link(${token}, ${now}, true) AS r`)[0].r).toMatchObject({ state: "no", end_time: "11:00" });
    expect((await sql`SELECT light_share_link(${token}, NULL, true) AS r`)[0].r).toMatchObject({ state: "no" });
    expect(await split(game)).toBe("booker");
    expect((await sql`SELECT light_share_link(${token}, ${await looks(game)}, true) AS r`)[0].r).toMatchObject({ state: "yes" });
  });

  /** The Player app: its own functions, as its server and without a login. It sends no choice of who pays when a booking changes. */
  const day = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const appBooks = async (split: string | null) => { await as(null); return (await sql`SELECT mobile_booking_create('secret', ${club}, ${sam}, 1, ${day}, '12:00', 45, ${alex}, true, true, ${split ?? "booker"}) AS r`)[0].r.bookingId as string; };
  const appSaves = async (game: string, { at = "12:00", minutes = 45, other = alex as string | null } = {}) => { await as(null); await sql`SELECT mobile_booking_update('secret', ${club}, ${sam}, ${game}, 1, ${day}, ${at}, ${minutes}, ${other}, true, true)`; };
  const stands = async (game: string) => { const r = await row(game); return [await split(game), r?.status, r?.opponent_member_id]; };

  it("keeps the yes when the Player app changes the booking, and asks again when it moves or gets another player", async () => {
    const game = await appBooks("split");
    expect(await stands(game)).toEqual(["booker", "asked", alex]);
    await as(alex); await answer(game, true);
    await appSaves(game);
    expect(await stands(game)).toEqual(["shared", "yes", alex]);
    await appSaves(game, { at: "15:00" });
    expect(await stands(game)).toEqual(["booker", "asked", alex]);
    await as(alex); await answer(game, true);
    await appSaves(game, { at: "15:00", other: robin });
    expect(await stands(game)).toEqual(["booker", "asked", robin]);
  });

  it("keeps the yes when the Player app takes the player off and puts the same one back", async () => {
    const game = await appBooks("split");
    await as(alex); await answer(game, true);
    await appSaves(game, { other: null }); await appSaves(game);
    expect(await stands(game)).toEqual(["shared", "yes", alex]);
    await appSaves(game, { other: null }); await appSaves(game, { at: "15:00" });
    expect(await stands(game)).toEqual(["booker", "asked", alex]);
  });

  it("leaves a booking that was shared before this rule as it is when the Player app changes it, and asks a new player", async () => {
    const game = await book("shared");
    await sql`DELETE FROM booking_light_shares`; await sql.unsafe("ALTER TABLE bookings DISABLE TRIGGER USER; UPDATE bookings SET light_fee_split = 'shared'; ALTER TABLE bookings ENABLE TRIGGER USER");
    await appSaves(game);
    expect(await stands(game)).toEqual(["shared", undefined, undefined]);
    await appSaves(game, { at: "15:00", minutes: 90 });
    expect(await stands(game)).toEqual(["shared", undefined, undefined]);
    await appSaves(game, { at: "15:00", minutes: 90, other: robin });
    expect(await stands(game)).toEqual(["booker", "asked", robin]);
  });

  it("leaves a booking that the booker pays alone in the Player app", async () => {
    const game = await appBooks(null);
    await appSaves(game, { at: "15:00" });
    expect(await stands(game)).toEqual(["booker", undefined, undefined]);
  });

  it("needs no question in the Player app when both players use one login", async () => {
    await sql`UPDATE club_members SET user_id = ${login(sam)} WHERE id = ${alex}`;
    const game = await appBooks("split");
    expect(await stands(game)).toEqual(["shared", "yes", alex]);
    await appSaves(game, { at: "15:00" });
    expect(await stands(game)).toEqual(["shared", "yes", alex]);
    await sql`UPDATE club_members SET user_id = NULL`; // two members without a login are not one person
    expect(await split(await appBooks("split"))).toBe("booker");
  });

  it("does not charge a new player for an earlier game that the Player app moved", async () => {
    const game = await book("shared", -1);
    await lightsOff(game, 45, 10); // played with Alex, who never answered: Sam paid
    await appSaves(game, { at: "15:00", other: robin });
    expect((await sql`SELECT _light_share_view(${game}) AS r`)[0].r).toMatchObject({ charged: false, half: 15 }); // at Robin's own rate, not Alex's
    await as(robin); await answer(game, true);
    await as(null); await after(); await sql`SELECT _light_share_settle(${game})`;
    expect(await split(game)).toBe("shared");
    expect(await paid()).toEqual({ Sam: [30, 30] });
  });

  it("does not charge a new player when the lights of the earlier game went off during the new one", async () => {
    const game = await book("shared", -1, { start_time: "15:00", end_time: "15:45" });
    const at = (time: string) => sql`(SELECT (date + ${time}::time) AT TIME ZONE 'Africa/Johannesburg' FROM bookings WHERE id = ${game})`;
    // Played from 12:00, moved at 14:40 to 15:00, lights off at 15:10. The new game has its own lights after that, for the same amount.
    await sql`UPDATE booking_light_shares SET asked_at = ${at("14:40")}`;
    for (const [on, off] of [["12:00", "15:10"], ["15:12", "15:45"]]) {
      await lightsOff(game);
      await sql`UPDATE light_sessions SET started_at = ${at(on)}, ended_at = ${at(off)} WHERE ended_at > now() - interval '6 minutes'`;
      await sql`UPDATE member_credit_transactions SET confirmed_at = ${at(off)} WHERE confirmed_at > now() - interval '6 minutes'`;
    }
    await as(alex); await answer(game, true); await after();
    expect(await paid()).toEqual({ Sam: [45, 45], Alex: [15, 15] });
  });

  it("still shares lights that went on a few minutes before the start", async () => {
    const game = await book("shared", -1);
    await lightsOff(game);
    await sql`UPDATE booking_light_shares SET asked_at = now() - interval '2 days'`;
    await sql`UPDATE light_sessions SET started_at = (SELECT (date + start_time) AT TIME ZONE 'Africa/Johannesburg' - interval '5 minutes' FROM bookings WHERE id = ${game})`;
    await as(alex); await answer(game, true); await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 15] });
  });

  it("still shares the whole game when it got longer while the lights were on", async () => {
    const game = await book("shared", -1);
    await lightsOff(game);
    await sql`UPDATE light_sessions SET started_at = (SELECT (date + start_time) AT TIME ZONE 'Africa/Johannesburg' FROM bookings WHERE id = ${game})`;
    await as(sam); await sql`UPDATE bookings SET end_time = '13:30' WHERE id = ${game}`; // asked again, after the lights went on
    await as(alex); await answer(game, true); await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 15] });
  });

  it("drops the yes when GoBook hands the booking to another person", async () => {
    const game = await book("shared");
    await as(alex); await answer(game, true);
    await as(null); await sql`UPDATE bookings SET club_member_id = ${robin}, user_id = ${login(robin)}, date = date, start_time = start_time, end_time = end_time WHERE id = ${game}`;
    expect(await stands(game)).toEqual(["booker", undefined, undefined]);
  });

  it("lets the booker take the player off and pay in one go", async () => {
    const game = await book("shared");
    await as(alex); await answer(game, true);
    await as(sam); await sql`UPDATE bookings SET opponent_member_id = NULL, light_fee_split = 'booker' WHERE id = ${game}`;
    await sql`UPDATE bookings SET opponent_member_id = ${alex} WHERE id = ${game}`;
    expect(await stands(game)).toEqual(["booker", undefined, undefined]);
  });

  it("does not reuse a yes for another time after the player was taken off and put back", async () => {
    const game = await book("shared");
    await as(alex); await answer(game, true); await as(sam);
    await sql`SELECT set_booking_opponent(${game}, NULL)`;
    await sql`UPDATE bookings SET end_time = '13:30' WHERE id = ${game}`;
    await sql`SELECT set_booking_opponent(${game}, ${alex})`;
    expect(await row(game)).toMatchObject({ opponent_member_id: alex, status: "asked" });
    expect(await split(game)).toBe("booker");
  });

  it("marks the message as read once it is answered", async () => {
    const game = await book("shared"), unread = async () => (await sql`SELECT count(*)::int AS n FROM notifications WHERE club_member_id = ${alex} AND NOT read`)[0].n;
    expect(await unread()).toBe(1);
    await as(alex); await answer(game, false);
    expect(await unread()).toBe(0);
  });

  it("lets the booker pay after all, and then moves nothing", async () => {
    const game = await book("shared", -1);
    await as(alex); await answer(game, true); await as(sam);
    await sql`UPDATE bookings SET light_fee_split = 'booker' WHERE id = ${game}`;
    await lightsOff(game); await after();
    expect(await paid()).toEqual({ Sam: [30, 30] });
    expect(await row(game)).toBeUndefined();
  });

  it("asks nothing any more when the booker chooses to pay before the answer, but not when the Player app only moves the game", async () => {
    const game = await book("shared");
    await as(null);
    await sql`UPDATE bookings SET end_time = '13:30', light_fee_split = 'booker' WHERE id = ${game}`;
    expect(await row(game)).toMatchObject({ status: "asked" });
    await as(sam);
    await sql`UPDATE bookings SET end_time = '14:15', light_fee_split = 'booker' WHERE id = ${game}`;
    expect(await row(game)).toBeUndefined();
    expect(await split(game)).toBe("booker");
  });

  it("keeps the answer when the website saves the same booking again", async () => {
    const game = await book("shared");
    await as(alex); await answer(game, true); await as(sam);
    const before = await row(game);
    await sql`INSERT INTO bookings (id, club_id, club_member_id, user_id, opponent_member_id, date, start_time, end_time, light_fee_split)
      SELECT id, club_id, club_member_id, user_id, opponent_member_id, date, start_time, end_time, 'shared' FROM bookings WHERE id = ${game}
      ON CONFLICT (id) DO UPDATE SET opponent_member_id = EXCLUDED.opponent_member_id, light_fee_split = EXCLUDED.light_fee_split`;
    expect(await split(game)).toBe("shared");
    expect(await row(game)).toEqual(before);
  });

  it("does not share with a member of another club, and waits for the free lights of a charge", async () => {
    await sql`UPDATE club_members SET club_id = ${id(50)} WHERE id = ${robin}`;
    expect(await split(await book("shared", 1, { opponent_member_id: robin }))).toBe("booker");
    expect(await told(robin)).toMatchObject([{ url: expect.not.stringContaining("share-lights") }]);
    const game = await book("shared", -1);
    await as(alex); await answer(game, true);
    await lightsOff(game);
    await sql`UPDATE member_credit_transactions SET confirmed_at = now()`;
    await after();
    expect(await paid()).toEqual({ Sam: [30, 30] });
    await sql`UPDATE member_credit_transactions SET confirmed_at = now() - interval '3 minutes'`;
    await after();
    expect(await paid()).toEqual({ Sam: [15, 15], Alex: [15, 15] });
  });

  it("asks nothing for a cancelled booking", async () => {
    const game = await book("shared");
    await sql`UPDATE bookings SET status = 'cancelled' WHERE id = ${game}`;
    await as(alex);
    expect(await answer(game, true)).toMatchObject({ state: "gone" });
    expect((await sql`SELECT my_light_shares(${alex}) AS r`)[0].r.asks).toEqual([]);
    // And the old link tells nobody whose game it was.
    expect((await sql`SELECT light_share_link(${(await row(game)).token}) AS r`)[0].r).toEqual({ state: "gone" });
  });

  it("a link reaches its own game only, and nobody signed out can read or answer anything else", async () => {
    const game = await book("shared"), other = await book("shared", 2), { token } = await row(game);
    await sql`SELECT light_share_link(${token}, ${await looks(game)}, true, true)`;
    expect([await split(game), await split(other)]).toEqual(["shared", "booker"]);
    await as(null);
    await sql`SET ROLE anon`;
    try {
      for (const [what, query] of Object.entries({
        keys: "SELECT * FROM booking_light_shares", always: "SELECT * FROM light_share_always", moves: "SELECT * FROM light_share_moves",
        answer: `SELECT answer_light_share('${other}', 'x', true)`, inside: `SELECT _light_share_answer('${other}', '${token}', 'x', true, false)`,
        view: `SELECT _light_share_view('${other}')`, settle: `SELECT _light_share_settle('${other}')`, mine: `SELECT my_light_shares('${alex}')`, stop: `SELECT stop_light_share_always('${alex}', '${sam}')`,
      })) await expect(sql.unsafe(query), what).rejects.toThrow(/permission denied/);
    } finally { await sql`RESET ROLE`; }
  });
});
