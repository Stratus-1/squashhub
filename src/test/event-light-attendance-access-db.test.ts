import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

// Willem, 28 Dec 2026: only the event organiser or a Super Admin may see and
// submit the post-event "Confirm who played" light-fee attendance.
const migrationFile = process.env.EVENT_LIGHT_ACCESS_SQL
  || "drizzle/migrations/0813_event_light_attendance_organiser_only.sql";
const migration = readFileSync(migrationFile, "utf8");
const port = process.env.EVENT_LIGHT_ACCESS_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const organiserUser = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const clubAdminUser = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const superAdminUser = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const strangerUser = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const organiser = "10000000-0000-0000-0000-000000000001";
const event = "20000000-0000-0000-0000-000000000001";
const instance = "30000000-0000-0000-0000-000000000001";
const settledInstance = "30000000-0000-0000-0000-000000000002";

suite("event light-fee attendance access (disposable PostgreSQL)", () => {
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
      CREATE TABLE public.club_members(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, name text NOT NULL,
        role text NOT NULL DEFAULT 'member', status text NOT NULL DEFAULT 'active',
        user_id uuid, home_club_name text, joined_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.club_events(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, created_by uuid NOT NULL, title text NOT NULL,
        light_fee_split text NOT NULL, start_time time NOT NULL, end_time time NOT NULL,
        booked_by_member_id uuid, creator_shares_light_fees boolean NOT NULL DEFAULT true);
      CREATE TABLE public.club_event_instances(
        id uuid PRIMARY KEY, event_id uuid NOT NULL, instance_date date NOT NULL,
        light_fee_total numeric, status text DEFAULT 'scheduled');
      CREATE TABLE public.club_event_light_settlements(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, event_id uuid NOT NULL,
        instance_id uuid NOT NULL UNIQUE, occurrence_date date NOT NULL, total numeric NOT NULL,
        attended_member_ids uuid[] NOT NULL, payer_member_ids uuid[] NOT NULL,
        organiser_paid boolean NOT NULL, settled_by uuid NOT NULL);
      CREATE TABLE public.club_event_guests(
        id uuid PRIMARY KEY, event_id uuid NOT NULL, guest_name text NOT NULL,
        home_club_name text, paid_by_name text, paid_by_member_id uuid, guest_member_id uuid);
      CREATE TABLE public.club_event_guest_rsvps(guest_id uuid, instance_id uuid, status text);
      CREATE TABLE public.test_invitees(instance_id uuid, club_member_id uuid);

      CREATE FUNCTION public.is_club_admin(uuid, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT $1 = '${clubAdminUser}'::uuid $$;
      CREATE FUNCTION public.is_platform_admin(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT $1 = '${superAdminUser}'::uuid $$;
      CREATE FUNCTION public.chairman_financial_write_allowed(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE FUNCTION public._event_instance_light_sessions(uuid) RETURNS TABLE(status text, fee_charged numeric)
        LANGUAGE sql STABLE AS $$ SELECT 'completed'::text, 32.09::numeric $$;
      CREATE FUNCTION public._event_instance_invitees(_i uuid) RETURNS TABLE(club_member_id uuid, status text)
        LANGUAGE sql STABLE AS $$ SELECT t.club_member_id, 'confirmed'::text FROM public.test_invitees t WHERE t.instance_id = _i $$;

      INSERT INTO public.club_members(id, club_id, name, user_id) VALUES
        ('${organiser}', '${club}', 'Christiaan Brink', '${organiserUser}');
      INSERT INTO public.club_events(id, club_id, created_by, title, light_fee_split, start_time, end_time, booked_by_member_id) VALUES
        ('${event}', '${club}', '${organiserUser}', 'Maandae squash', 'attendees', '16:00', '17:00', '${organiser}');
      INSERT INTO public.club_event_instances(id, event_id, instance_date) VALUES
        ('${instance}', '${event}', '2026-12-28'), ('${settledInstance}', '${event}', '2026-12-28');
      INSERT INTO public.test_invitees VALUES ('${instance}', '${organiser}');
      INSERT INTO public.club_event_light_settlements
        (club_id, event_id, instance_id, occurrence_date, total, attended_member_ids, payer_member_ids, organiser_paid, settled_by)
      VALUES ('${club}', '${event}', '${settledInstance}', '2026-12-28', 0, '{}', '{}', false, '${organiserUser}');
    `);
    await sql.unsafe(migration);
  });

  afterAll(async () => { await sql.end(); });

  it("allows only the organiser and Super Admin to see and submit the attendance", async () => {
    const pending = async () => (await sql`SELECT public.event_lights_pending(${club}) AS r`)[0].r;
    const attendance = () => sql`SELECT public.event_lights_attendance(${instance}) AS r`;
    const settleSettled = () => sql`SELECT public.event_lights_settle(${settledInstance}, '{}'::uuid[], '{}'::uuid[])`;

    await as(organiserUser);
    expect((await pending()).map((p: any) => p.instance_id)).toEqual([instance]);
    expect(Number((await attendance())[0].r.total)).toBe(32.09);
    // Reaching the already-settled guard proves the organiser passed the access check.
    await expect(settleSettled()).rejects.toThrow(/already submitted/);

    await as(clubAdminUser);
    expect(await pending()).toEqual([]);
    await expect(attendance()).rejects.toThrow(/Only the organiser or a Super Admin/);
    await expect(sql`SELECT public.event_lights_settle(${instance}, '{}'::uuid[], '{}'::uuid[])`)
      .rejects.toThrow(/Only the organiser or a Super Admin/);

    await as(superAdminUser);
    expect((await pending()).map((p: any) => p.instance_id)).toEqual([instance]);
    expect(Number((await attendance())[0].r.total)).toBe(32.09);
    await expect(settleSettled()).rejects.toThrow(/already submitted/);

    await as(strangerUser);
    expect(await pending()).toEqual([]);
    await expect(attendance()).rejects.toThrow(/Only the organiser or a Super Admin/);
  });
});
