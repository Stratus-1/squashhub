import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

const migrations = [
  "drizzle/migrations/0727_event_visitor_record_book_links.sql",
  "drizzle/migrations/0728_event_guest_record_book_statement_history.sql",
  "drizzle/migrations/0729_event_visitor_home_club_labels.sql",
].map((file) => readFileSync(file, "utf8"));
const port = process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const organiserUser = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const organiserMember = "10000000-0000-0000-0000-000000000001";
const visitor = "10000000-0000-0000-0000-000000000002";
const duplicateOne = "10000000-0000-0000-0000-000000000003";
const duplicateTwo = "10000000-0000-0000-0000-000000000004";
const outsidePlayer = "10000000-0000-0000-0000-000000000005";
const event = "20000000-0000-0000-0000-000000000001";
const instance = "30000000-0000-0000-0000-000000000001";
const guest = "40000000-0000-0000-0000-000000000001";
const oldShare = "50000000-0000-0000-0000-000000000001";
const ambiguousShare = "50000000-0000-0000-0000-000000000002";
const oldCharge = "60000000-0000-0000-0000-000000000001";
const oldInstance = "a5a6cb0b-df90-4ea9-b668-84c8047a672c";

suite("visitor-type invitees in the record book (disposable PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      CREATE SCHEMA auth;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $fn$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $fn$;

      CREATE TABLE public.club_members(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, name text NOT NULL, role text NOT NULL,
        status text NOT NULL, user_id uuid, home_club_name text, joined_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.club_events(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, created_by uuid NOT NULL, title text NOT NULL,
        light_fee_split text NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        booked_by_member_id uuid, creator_shares_light_fees boolean NOT NULL DEFAULT true
      );
      CREATE TABLE public.club_event_instances(
        id uuid PRIMARY KEY, event_id uuid NOT NULL, instance_date date NOT NULL, light_fee_total numeric
      );
      CREATE TABLE public.club_event_guests(
        id uuid PRIMARY KEY, event_id uuid NOT NULL, guest_member_id uuid NOT NULL,
        guest_name text NOT NULL, home_club_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.club_event_light_settlements(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL,
        instance_id uuid NOT NULL UNIQUE, occurrence_date date NOT NULL, total numeric NOT NULL,
        attended_member_ids uuid[] NOT NULL, payer_member_ids uuid[] NOT NULL,
        organiser_paid boolean NOT NULL, settled_by uuid NOT NULL
      );
      CREATE TABLE public.club_event_light_guest_shares(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL,
        instance_id uuid NOT NULL, settlement_id uuid, guest_id uuid, guest_member_id uuid,
        guest_name text NOT NULL, home_club_name text NOT NULL, occurrence_date date NOT NULL,
        amount numeric NOT NULL, charged_to_member_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.club_event_guest_pay_links(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, organiser_user_id uuid NOT NULL,
        guest_member_id uuid NOT NULL, token text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.club_event_guest_payments(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, organiser_user_id uuid NOT NULL,
        guest_member_id uuid NOT NULL, guest_name text NOT NULL, home_club_name text NOT NULL,
        amount numeric NOT NULL, paid_on date NOT NULL, method text NOT NULL, note text, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.member_credit_transactions(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_id uuid NOT NULL,
        club_member_id uuid NOT NULL, amount numeric NOT NULL, type text NOT NULL, method text NOT NULL,
        status text NOT NULL, confirmed_at timestamptz NOT NULL, description text NOT NULL, reference text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.audit_events(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, actor_user_id uuid,
        entity_type text NOT NULL, entity_id uuid NOT NULL, action text NOT NULL, reason text,
        before_data jsonb NOT NULL, after_data jsonb NOT NULL
      );

      CREATE FUNCTION public.is_club_admin(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      CREATE FUNCTION public.is_platform_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      CREATE FUNCTION public.chairman_financial_write_allowed(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
      CREATE FUNCTION public._event_instance_light_sessions(uuid)
        RETURNS TABLE(status text, fee_charged numeric) LANGUAGE sql AS $$
        SELECT 'completed'::text, 31.50::numeric
      $$;
      CREATE FUNCTION public._event_instance_invitees(uuid)
        RETURNS TABLE(club_member_id uuid) LANGUAGE sql AS $$
        SELECT '${visitor}'::uuid
      $$;

      INSERT INTO public.club_members(id, club_id, name, role, status, user_id, home_club_name) VALUES
        ('${organiserMember}', '${club}', 'Misfits Doubles', 'member', 'active', '${organiserUser}', NULL),
        ('${visitor}', '${club}', 'Martin Banda', 'visitor', 'active', NULL, 'Pretoria Country Club'),
        ('${duplicateOne}', '${club}', 'Duplicate Visitor', 'visitor', 'active', NULL, NULL),
        ('${duplicateTwo}', '${club}', 'Duplicate Visitor', 'visitor', 'active', NULL, NULL),
        ('${outsidePlayer}', '22222222-2222-2222-2222-222222222222', 'Martin Rolfe', 'member', 'active', NULL, NULL);
      INSERT INTO public.club_events(id, club_id, created_by, title, light_fee_split, start_time, end_time, booked_by_member_id)
        VALUES ('${event}', '${club}', '${organiserUser}', 'Misfits Doubles', 'attendees', '16:30', '18:00', '${organiserMember}');
      INSERT INTO public.club_event_instances(id, event_id, instance_date)
        VALUES ('${instance}', '${event}', '2026-12-16');
      INSERT INTO public.club_event_guests(id, event_id, guest_member_id, guest_name, home_club_name)
        VALUES ('${guest}', '${event}', '${outsidePlayer}', 'Martin Rolfe', 'Glenwood');
      INSERT INTO public.club_event_light_guest_shares(
        id, club_id, event_id, instance_id, guest_name, home_club_name, occurrence_date, amount, charged_to_member_id
      ) VALUES
        ('${oldShare}', '${club}', '${event}', '${instance}', 'Martin Banda', 'Visitor', '2026-12-16', 15.75, '${organiserMember}'),
        ('${ambiguousShare}', '${club}', '${event}', '${instance}', 'Duplicate Visitor', 'Visitor', '2026-12-16', 15.75, '${organiserMember}');
      INSERT INTO public.member_credit_transactions(
        id, user_id, club_id, club_member_id, amount, type, method, status, confirmed_at, description, reference
      ) VALUES (
        '${oldCharge}', '${organiserUser}', '${club}', '${organiserMember}', 15.69, 'credit', 'system', 'confirmed',
        '2026-12-11 16:55:05.784016+00', 'Court lights – MisFits Doubles (11 Dec 2026) – for Martin Banda (visitor)',
        'event-lights:${oldInstance}'
      );
    `);
    for (const migration of migrations) await sql.unsafe(migration);
  });

  afterAll(async () => { await sql.end(); });

  it("restores Martin Banda's exact R15.75 share but never guesses between duplicate names", async () => {
    const rows = await sql`
      SELECT id, guest_member_id, amount FROM public.club_event_light_guest_shares
      WHERE id IN (${oldShare}, ${ambiguousShare}) ORDER BY id
    `;
    expect(rows).toHaveLength(2);
    const martin = rows.find((row) => row.id === oldShare);
    const ambiguous = rows.find((row) => row.id === ambiguousShare);
    expect(martin).toMatchObject({ guest_member_id: visitor });
    expect(Number(martin?.amount)).toBe(15.75);
    expect(ambiguous?.guest_member_id).toBeNull();
  });

  it("includes Martin Banda's orphaned 11 December R15.69 statement charge once in the organiser's book", async () => {
    await sql`SELECT set_config('request.jwt.claim.sub', ${organiserUser}, false)`;
    const historical = await sql`SELECT * FROM public._event_guest_statement_shares(${club}, ${organiserUser})`;
    expect(historical).toHaveLength(1);
    expect(historical[0]).toMatchObject({ id: oldCharge, guest_member_id: visitor, guest_name: "Martin Banda", home_club_name: "Pretoria Country Club", label: "MisFits Doubles" });
    expect(Number(historical[0].amount)).toBe(15.69);
    expect(historical[0].occurrence_date.toISOString().slice(0, 10)).toBe("2026-12-11");

    const [row] = await sql`SELECT public.event_guest_ledger(${event})`;
    const martin = row.event_guest_ledger.players.find((player: { guest_member_id: string }) => player.guest_member_id === visitor);
    expect(martin.name).toBe("Martin Banda");
    expect(martin.lines).toHaveLength(2);
    expect(martin.lines.map((line: { amount: number }) => Number(line.amount))).toEqual([15.69, 15.75]);
  });

  it("links both kinds of visiting player on future settlements without changing their R15.75 charges", async () => {
    await sql`SELECT set_config('request.jwt.claim.sub', ${organiserUser}, false)`;
    const [result] = await sql`
      SELECT public.event_lights_settle(${instance}, ARRAY[${visitor}]::uuid[], ARRAY[${guest}]::uuid[])
    `;
    expect(result.event_lights_settle).toMatchObject({ ok: true, payers: 2, visiting_players: 2, visiting_total: 31.5 });

    const shares = await sql`
      SELECT guest_name, guest_member_id, guest_id, home_club_name, amount
      FROM public.club_event_light_guest_shares
      WHERE settlement_id IS NOT NULL ORDER BY guest_name
    `;
    expect(shares).toHaveLength(2);
    expect(shares.find((row) => row.guest_name === "Martin Banda")).toMatchObject({ guest_member_id: visitor, guest_id: null, home_club_name: "Pretoria Country Club" });
    expect(shares.find((row) => row.guest_name === "Martin Rolfe")).toMatchObject({ guest_member_id: outsidePlayer, guest_id: guest });
    expect(shares.map((row) => Number(row.amount))).toEqual([15.75, 15.75]);

    const charges = await sql`
      SELECT club_member_id, amount FROM public.member_credit_transactions
      WHERE reference = ${`event-lights:${instance}`} ORDER BY description
    `;
    expect(charges).toHaveLength(2);
    expect(charges.every((row) => row.club_member_id === organiserMember && Number(row.amount) === 15.75)).toBe(true);

    const historical = await sql`SELECT id FROM public._event_guest_statement_shares(${club}, ${organiserUser})`;
    expect(historical).toHaveLength(1);
    expect(historical[0].id).toBe(oldCharge);
  });
});
