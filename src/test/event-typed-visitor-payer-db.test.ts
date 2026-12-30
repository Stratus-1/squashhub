import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Rules (Willem, 17 Dec 2026): an organiser may add a visitor by name, cell number and email;
// he shares in the light fees; one of the event's invitees may be chosen to pay for him.
// He is on the event only: never a club member or club visitor, and he gets no member number.
const migrations = [
  "drizzle/migrations/0741_event_typed_visitors_and_chosen_payer.sql",
  "drizzle/migrations/0743_event_only_visitors_not_club_records.sql",
  "drizzle/migrations/0813_event_light_attendance_organiser_only.sql",
].map((file) => readFileSync(file, "utf8"));
const port = process.env.EVENT_TYPED_VISITOR_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const otherClub = "22222222-2222-2222-2222-222222222222";
const organiserUser = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const strangerUser = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const organiser = "10000000-0000-0000-0000-000000000001";
const husband = "10000000-0000-0000-0000-000000000002";
const notInvited = "10000000-0000-0000-0000-000000000003";
const rolfe = "10000000-0000-0000-0000-000000000004";
const event = "20000000-0000-0000-0000-000000000001";
const instance = "30000000-0000-0000-0000-000000000001";
const event2 = "20000000-0000-0000-0000-000000000002";
const instance2 = "30000000-0000-0000-0000-000000000002";
const rolfeGuest = "40000000-0000-0000-0000-000000000001";

suite("typed-in event visitors and a chosen payer (disposable PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const as = (user: string) => sql`SELECT set_config('request.jwt.claim.sub', ${user}, false)`;

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
      DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $fn$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;
      CREATE TABLE public.clubs(id uuid PRIMARY KEY, name text, subdomain text);
      CREATE TABLE public.club_members(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, name text NOT NULL, role text NOT NULL DEFAULT 'member',
        status text NOT NULL DEFAULT 'active', user_id uuid, email text, home_club_name text, billing_exempt boolean DEFAULT false,
        is_pending_approval boolean DEFAULT false, join_kind text, join_source text, joined_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.club_events(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, created_by uuid NOT NULL, title text NOT NULL, status text DEFAULT 'active',
        light_fee_split text NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        booked_by_member_id uuid, creator_shares_light_fees boolean NOT NULL DEFAULT false);
      CREATE TABLE public.club_event_instances(id uuid PRIMARY KEY, event_id uuid NOT NULL, instance_date date NOT NULL, light_fee_total numeric, status text DEFAULT 'scheduled');
      CREATE TABLE public.club_event_guests(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL, guest_member_id uuid NOT NULL,
        guest_name text NOT NULL, home_club_name text NOT NULL, added_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (event_id, guest_member_id));
      CREATE TABLE public.club_event_guest_rsvps(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guest_id uuid, instance_id uuid, status text, invited_at timestamptz);
      CREATE TABLE public.club_event_light_settlements(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL,
        instance_id uuid NOT NULL UNIQUE, occurrence_date date NOT NULL, total numeric NOT NULL,
        attended_member_ids uuid[] NOT NULL, payer_member_ids uuid[] NOT NULL, organiser_paid boolean NOT NULL, settled_by uuid NOT NULL);
      CREATE TABLE public.club_event_light_guest_shares(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL,
        instance_id uuid NOT NULL, settlement_id uuid, guest_id uuid, guest_member_id uuid,
        guest_name text NOT NULL, home_club_name text NOT NULL, occurrence_date date NOT NULL,
        amount numeric NOT NULL, charged_to_member_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.club_event_guest_pay_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, organiser_user_id uuid, guest_member_id uuid, token text);
      CREATE TABLE public.club_event_guest_payments(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, organiser_user_id uuid, guest_member_id uuid, guest_name text,
        home_club_name text, amount numeric, paid_on date, method text, note text, created_at timestamptz DEFAULT now());
      CREATE TABLE public.member_credit_transactions(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_id uuid NOT NULL, club_member_id uuid NOT NULL,
        amount numeric NOT NULL, type text NOT NULL, method text NOT NULL, status text NOT NULL, confirmed_at timestamptz NOT NULL,
        description text NOT NULL, reference text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.audit_events(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, actor_user_id uuid, entity_type text NOT NULL,
        entity_id uuid NOT NULL, action text NOT NULL, reason text, before_data jsonb NOT NULL, after_data jsonb NOT NULL);
      CREATE TABLE public.test_invitees(instance_id uuid, club_member_id uuid);

      CREATE FUNCTION public.is_club_admin(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      CREATE FUNCTION public.is_platform_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      CREATE FUNCTION public.chairman_financial_write_allowed(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
      CREATE FUNCTION public._event_guest_can_manage(_e uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT EXISTS (SELECT 1 FROM public.club_events ce WHERE ce.id = _e AND ce.created_by = auth.uid()) $$;
      CREATE FUNCTION public._event_instance_light_sessions(uuid) RETURNS TABLE(status text, fee_charged numeric) LANGUAGE sql AS $$
        SELECT 'completed'::text, 30.00::numeric $$;
      CREATE FUNCTION public._event_instance_invitees(_i uuid) RETURNS TABLE(club_member_id uuid, status text) LANGUAGE sql AS $$
        SELECT t.club_member_id, 'invited'::text FROM public.test_invitees t WHERE t.instance_id = _i $$;
      CREATE FUNCTION public._event_guest_statement_shares(uuid, uuid)
        RETURNS TABLE(id uuid, guest_member_id uuid, guest_name text, home_club_name text, occurrence_date date, amount numeric, label text, created_at timestamptz)
        LANGUAGE sql AS $$ SELECT NULL::uuid, NULL::uuid, ''::text, ''::text, NULL::date, 0::numeric, ''::text, NULL::timestamptz WHERE false $$;
      CREATE FUNCTION public._event_guest_pay_target(uuid, uuid, uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE FUNCTION public.event_guest_pay_view(p_token text) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.event_lights_attendance(_instance_id uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.event_guest_invite_status(_event_id uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.issue_event_guest_invitation_link(p_guest_id uuid, p_instance_id uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.event_guest_ledger(_event_id uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;

      INSERT INTO public.clubs VALUES ('${club}', 'Uitsig', 'uit'), ('${otherClub}', 'Glenwood', 'glen');
      INSERT INTO public.club_members(id, club_id, name, role, user_id) VALUES
        ('${organiser}', '${club}', 'Misfits Doubles', 'member', '${organiserUser}'),
        ('${husband}', '${club}', 'Piet Botha', 'member', NULL),
        ('${notInvited}', '${club}', 'Sam Other', 'member', NULL),
        ('${rolfe}', '${otherClub}', 'Martin Rolfe', 'member', NULL);
      INSERT INTO public.club_events(id, club_id, created_by, title, light_fee_split, start_time, end_time, booked_by_member_id) VALUES
        ('${event}', '${club}', '${organiserUser}', 'Misfits Doubles', 'attendees', '16:30', '18:00', '${organiser}'),
        ('${event2}', '${club}', '${organiserUser}', 'Misfits Sunday', 'attendees', '16:30', '18:00', '${organiser}');
      INSERT INTO public.club_event_instances(id, event_id, instance_date) VALUES
        ('${instance}', '${event}', '2026-12-12'), ('${instance2}', '${event2}', '2026-12-13');
      INSERT INTO public.test_invitees VALUES ('${instance}', '${husband}');
      INSERT INTO public.club_event_guests(id, club_id, event_id, guest_member_id, guest_name, home_club_name)
        VALUES ('${rolfeGuest}', '${club}', '${event}', '${rolfe}', 'Martin Rolfe', 'Glenwood');
    `);
    for (const migration of migrations) await sql.unsafe(migration);
  });

  afterAll(async () => { await sql.end(); });

  it("lets only the organiser add a visitor by name, cell number and email, without making him a club member or visitor", async () => {
    await as(strangerUser);
    await expect(sql`SELECT public.event_guest_add_new(${event}, 'Anna Botha', '082 555 1234', 'anna@example.com')`).rejects.toThrow(/Only the organiser/);
    await as(organiserUser);
    await expect(sql`SELECT public.event_guest_add_new(${event}, 'Anna Botha', '', '')`).rejects.toThrow(/cell number or an email/);
    const [{ r }] = await sql`SELECT public.event_guest_add_new(${event}, 'Anna Botha', '082 555 1234', 'Anna@Example.com') AS r`;
    expect(r.club_name).toBe("Visitor");
    expect(await sql`SELECT 1 FROM public.club_members WHERE club_id = ${club}`).toHaveLength(3);
    expect(await sql`SELECT 1 FROM public.club_members WHERE id = ${r.member_id}`).toHaveLength(0);
    const [c] = await sql`SELECT name, phone, email FROM public.club_event_guest_contacts WHERE guest_member_id = ${r.member_id}`;
    expect(c).toMatchObject({ name: "Anna Botha", phone: "0825551234", email: "anna@example.com" });
    // The same person on the organiser's other event keeps one record, so one balance.
    const [{ again }] = await sql`SELECT public.event_guest_add_new(${event2}, 'anna botha', '', 'anna@example.com') AS again`;
    expect(again.member_id).toBe(r.member_id);
  });

  it("charges a visitor's share to the invited member chosen to pay, or onto a visiting payer's line in the record book", async () => {
    await as(organiserUser);
    const [anna] = await sql`SELECT id, guest_member_id FROM public.club_event_guests WHERE event_id = ${event} AND guest_name = 'Anna Botha'`;
    const [{ r: kid }] = await sql`SELECT public.event_guest_add_new(${event}, 'Tom Rolfe', '0831112222', '') AS r`;
    await expect(sql`SELECT public.event_guest_set_payer(${anna.id}, ${anna.guest_member_id})`).rejects.toThrow(/Choose one of the players/);
    await sql`SELECT public.event_guest_set_payer(${anna.id}, ${husband})`;
    // Another event-only visitor on the same event may be chosen too.
    await sql`SELECT public.event_guest_set_payer(${kid.guest_id}, ${anna.guest_member_id})`;
    await sql`SELECT public.event_guest_set_payer(${kid.guest_id}, ${rolfe})`;

    const [{ s }] = await sql`SELECT public.event_lights_settle(${instance}, ARRAY[${husband}]::uuid[], ARRAY[${anna.id}, ${kid.guest_id}, ${rolfeGuest}]::uuid[]) AS s`;
    // R30 among four players = R7.50 each; only the two Rolfe shares sit with the organiser.
    expect(s).toMatchObject({ ok: true, payers: 4, visiting_total: 15 });

    const husbandLines = await sql`SELECT amount::float, description FROM public.member_credit_transactions WHERE club_member_id = ${husband} ORDER BY description`;
    expect(husbandLines.map((l) => l.amount)).toEqual([7.5, 7.5]);
    expect(husbandLines.some((l) => /for your guest Anna Botha$/.test(l.description))).toBe(true);

    const organiserLines = await sql`SELECT amount::float, description FROM public.member_credit_transactions WHERE club_member_id = ${organiser}`;
    expect(organiserLines).toHaveLength(2);
    expect(organiserLines.some((l) => /for Tom Rolfe \(Visitor\), on the balance of Martin Rolfe$/.test(l.description))).toBe(true);

    const shares = await sql`SELECT guest_member_id, guest_name, for_guest_name, amount::float FROM public.club_event_light_guest_shares WHERE instance_id = ${instance} ORDER BY for_guest_name NULLS FIRST`;
    expect(shares).toHaveLength(2);
    expect(shares.every((x) => x.guest_member_id === rolfe && x.amount === 7.5)).toBe(true);
    expect(shares.map((x) => x.for_guest_name)).toEqual([null, "Tom Rolfe"]);
    const [st] = await sql`SELECT payer_member_ids FROM public.club_event_light_settlements WHERE instance_id = ${instance}`;
    expect(st.payer_member_ids).toContain(husband);
  });

  it("falls back to the organiser when the chosen payer is not invited to the event", async () => {
    await as(organiserUser);
    const [anna] = await sql`SELECT id, guest_member_id FROM public.club_event_guests WHERE event_id = ${event2} AND guest_name = 'anna botha'`;
    await sql`SELECT public.event_guest_set_payer(${anna.id}, ${notInvited})`;
    await sql`SELECT public.event_lights_settle(${instance2}, '{}'::uuid[], ARRAY[${anna.id}]::uuid[])`;
    expect(await sql`SELECT 1 FROM public.member_credit_transactions WHERE club_member_id = ${notInvited}`).toHaveLength(0);
    const lines = await sql`SELECT amount::float FROM public.member_credit_transactions WHERE club_member_id = ${organiser} AND reference = ${"event-lights:" + instance2}`;
    expect(lines.map((l) => l.amount)).toEqual([30]);
    const [share] = await sql`SELECT guest_member_id FROM public.club_event_light_guest_shares WHERE instance_id = ${instance2}`;
    expect(share.guest_member_id).toBe(anna.guest_member_id);
  });
});
