import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { getNotificationNavigation } from "@/lib/notification-navigation";

const migrations = [
  "drizzle/migrations/0665_event_attendance_in_app_reminders.sql",
  "drizzle/migrations/0666_misfits_only_attendance_reminders.sql",
  "drizzle/migrations/0667_lock_down_event_light_trigger.sql",
  "drizzle/migrations/0668_attendance_reminder_opens_who_played.sql",
].map((file) => readFileSync(file, "utf8"));

// Owner rule (11 Dec 2026): the bell reminder opens the occurrence's existing
// attendance card; it must not be mistaken for an unanswered event invitation.
describe("event attendance reminder navigation", () => {
  it("opens the occurrence's Who played? list directly", () => {
    expect(getNotificationNavigation({
      id: "65f074d7-8e52-4e36-9489-34edbc14698b",
      type: "event",
      title: "Confirm who played",
      message: "MisFits Doubles · 11 Dec 2026: select everyone who played to share the R188.30 court-light fee. No one has been charged yet.",
      url: "/events?attendance=a5a6cb0b-df90-4ea9-b668-84c8047a672c",
    })).toMatchObject({ targetUrl: "/events?attendance=a5a6cb0b-df90-4ea9-b668-84c8047a672c", shouldOpenDetail: false, canNavigate: true });
  });
});

// Disposable local PostgreSQL only; never use a hosted connection here.
const port = process.env.EVENT_ATTENDANCE_TEST_PORT;
const suite = port ? describe : describe.skip;

const club = "11111111-1111-1111-1111-111111111111";
const organiser = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const organiserMember = "10000000-0000-0000-0000-000000000001";
const event = "20000000-0000-0000-0000-000000000001";
const instance = "30000000-0000-0000-0000-000000000001";
const laterInstance = "30000000-0000-0000-0000-000000000002";
const sessions = [
  "50000000-0000-0000-0000-000000000001",
  "50000000-0000-0000-0000-000000000002",
  "50000000-0000-0000-0000-000000000003",
];

suite("event attendance in-app reminders in disposable PostgreSQL", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

      CREATE TABLE public.club_events(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, created_by uuid, title text NOT NULL,
        light_fee_split text NOT NULL, start_time time NOT NULL, end_time time NOT NULL
      );
      CREATE TABLE public.club_event_instances(
        id uuid PRIMARY KEY, event_id uuid NOT NULL, instance_date date NOT NULL,
        attendance_notice_sent_at timestamptz
      );
      CREATE TABLE public.club_event_light_settlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), instance_id uuid UNIQUE);
      CREATE TABLE public.club_members(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, user_id uuid, status text NOT NULL,
        joined_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.bookings(
        id uuid PRIMARY KEY, club_id uuid NOT NULL, event_id uuid, source text,
        start_time time, court_id uuid, date date NOT NULL
      );
      CREATE TABLE public.club_event_courts(event_id uuid NOT NULL, court_id uuid NOT NULL);
      CREATE TABLE public.light_sessions(
        id uuid PRIMARY KEY, booking_id uuid, club_id uuid NOT NULL,
        status text NOT NULL, fee_charged numeric NOT NULL DEFAULT 0,
        manual_by_member_id uuid
      );
      CREATE TABLE public.notifications(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, club_member_id uuid,
        title text NOT NULL, message text NOT NULL, type text NOT NULL DEFAULT 'general',
        read boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
        url text, data jsonb DEFAULT '{}'::jsonb
      );
      CREATE TABLE public.member_credit_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid());

      CREATE OR REPLACE FUNCTION public._event_instance_light_sessions(_instance_id uuid)
      RETURNS SETOF public.light_sessions
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
      AS $function$
        SELECT s.*
        FROM public.club_event_instances i
        JOIN public.club_events ce ON ce.id = i.event_id
        JOIN public.bookings b ON b.club_id = ce.club_id AND b.date = i.instance_date
          AND (b.event_id = ce.id
               OR (b.event_id IS NULL AND b.source = 'club_event' AND b.start_time = ce.start_time
                   AND EXISTS (SELECT 1 FROM public.club_event_courts c WHERE c.event_id = ce.id AND c.court_id = b.court_id)))
        JOIN public.light_sessions s ON s.booking_id = b.id
        WHERE i.id = _instance_id AND s.manual_by_member_id IS NULL
      $function$;
    `);
    for (const migration of migrations) await sql.unsafe(migration);
    await sql.unsafe(`
      CREATE TRIGGER trg_split_event_light_fees AFTER UPDATE ON public.light_sessions
      FOR EACH ROW WHEN (NEW.manual_by_member_id IS NULL)
      EXECUTE FUNCTION public.split_event_light_fees();

      INSERT INTO public.club_events(id, club_id, created_by, title, light_fee_split, start_time, end_time, attendance_reminder_enabled)
      VALUES ('${event}', '${club}', '${organiser}', 'MisFits Doubles', 'attendees', '16:30', '18:00', true);
      INSERT INTO public.club_members(id, club_id, user_id, status)
      VALUES ('${organiserMember}', '${club}', '${organiser}', 'active');
      INSERT INTO public.club_event_instances(id, event_id, instance_date)
      VALUES ('${instance}', '${event}', (now() AT TIME ZONE 'Africa/Johannesburg')::date);
    `);
    for (let n = 1; n <= 3; n += 1) {
      await sql.unsafe(`
        INSERT INTO public.bookings(id, club_id, event_id, date)
        VALUES ('40000000-0000-0000-0000-00000000000${n}', '${club}', '${event}', (now() AT TIME ZONE 'Africa/Johannesburg')::date);
        INSERT INTO public.light_sessions(id, booking_id, club_id, status)
        VALUES ('${sessions[n - 1]}', '40000000-0000-0000-0000-00000000000${n}', '${club}', 'active');
      `);
    }
  });

  afterAll(async () => { await sql.end(); });

  it("does not remind while any event court light is still on", async () => {
    await sql`UPDATE public.light_sessions SET status = 'completed', fee_charged = 63 WHERE id = ${sessions[0]}`;
    await sql`UPDATE public.light_sessions SET status = 'completed', fee_charged = 63 WHERE id = ${sessions[1]}`;
    expect(await sql`SELECT id FROM public.notifications`).toHaveLength(0);
  });

  it("reminds the organiser once when the last light goes off, with the exact R188.30 total", async () => {
    await sql`UPDATE public.light_sessions SET status = 'completed', fee_charged = 62.30 WHERE id = ${sessions[2]}`;
    const [state] = await sql`
      SELECT ce.attendance_reminder_enabled, i.attendance_notice_sent_at,
        ((i.instance_date + ce.end_time) AT TIME ZONE 'Africa/Johannesburg') <= now() AS ended,
        (SELECT COALESCE(sum(s.fee_charged), 0) FROM public._event_instance_light_sessions(i.id) s) AS total,
        (SELECT count(*) FROM public._event_instance_light_sessions(i.id) s WHERE s.status = 'active') AS active
      FROM public.club_event_instances i JOIN public.club_events ce ON ce.id = i.event_id
      WHERE i.id = ${instance}`;
    expect(state.attendance_reminder_enabled).toBe(true);
    expect(state.ended).toBe(true);
    expect(Number(state.total)).toBe(188.30);
    expect(Number(state.active)).toBe(0);
    expect(state.attendance_notice_sent_at).not.toBeNull();
    const rows = await sql`SELECT * FROM public.notifications`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: organiser,
      club_member_id: organiserMember,
      title: "Confirm who played",
      type: "event",
      url: `/events?attendance=${instance}`,
      read: false,
    });
    expect(rows[0].message).toContain("R188.30");
    expect(rows[0].message).toContain("No one has been charged yet.");
    expect(rows[0].data.event_light_instance_id).toBe(instance);
  });

  it("cannot duplicate the reminder on repeat light updates or retries", async () => {
    await sql`UPDATE public.light_sessions SET fee_charged = 62.30 WHERE id = ${sessions[2]}`;
    await sql`SELECT public._notify_event_light_attendance(${instance})`;
    expect(await sql`SELECT id FROM public.notifications`).toHaveLength(1);
  });

  it("reminds separately for every occurrence, including one whose lights were already off", async () => {
    await sql`
      INSERT INTO public.club_event_instances(id, event_id, instance_date)
      VALUES (${laterInstance}, ${event}, (now() AT TIME ZONE 'Africa/Johannesburg')::date)`;
    await sql`
      INSERT INTO public.bookings(id, club_id, event_id, date)
      VALUES ('40000000-0000-0000-0000-000000000004', ${club}, ${event}, (now() AT TIME ZONE 'Africa/Johannesburg')::date)`;
    await sql`
      INSERT INTO public.light_sessions(id, booking_id, club_id, status, fee_charged)
      VALUES ('50000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000004', ${club}, 'completed', 10)`;
    await sql`SELECT public._notify_event_light_attendance(${laterInstance})`;
    const rows = await sql`SELECT data FROM public.notifications ORDER BY created_at`;
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.data.event_light_instance_id).sort()).toEqual([instance, laterInstance].sort());
  });

  it("keeps MF Fridays and every other event silent, even for the same login", async () => {
    const otherEvent = "20000000-0000-0000-0000-000000000002";
    const otherInstance = "30000000-0000-0000-0000-000000000003";
    const otherSession = "50000000-0000-0000-0000-000000000005";
    await sql`
      INSERT INTO public.club_events(id, club_id, created_by, title, light_fee_split, start_time, end_time, attendance_reminder_enabled)
      VALUES (${otherEvent}, ${club}, ${organiser}, 'MF Fridays', 'attendees', '16:30', '18:00', false)`;
    await sql`
      INSERT INTO public.club_event_instances(id, event_id, instance_date)
      VALUES (${otherInstance}, ${otherEvent}, (now() AT TIME ZONE 'Africa/Johannesburg')::date)`;
    await sql`
      INSERT INTO public.bookings(id, club_id, event_id, date)
      VALUES ('40000000-0000-0000-0000-000000000005', ${club}, ${otherEvent}, (now() AT TIME ZONE 'Africa/Johannesburg')::date)`;
    await sql`
      INSERT INTO public.light_sessions(id, booking_id, club_id, status)
      VALUES (${otherSession}, '40000000-0000-0000-0000-000000000005', ${club}, 'active')`;
    await sql`UPDATE public.light_sessions SET status = 'completed', fee_charged = 45.50 WHERE id = ${otherSession}`;
    expect(await sql`SELECT id FROM public.notifications WHERE data->>'event_light_instance_id' = ${otherInstance}`).toHaveLength(0);
    expect(await sql`SELECT id FROM public.notifications`).toHaveLength(2);
  });

  it("does not let signed-in users call the security-definer light trigger directly", async () => {
    await sql`SET ROLE authenticated`;
    await expect(sql`SELECT public.split_event_light_fees()`).rejects.toThrow(/permission denied/i);
    await sql`RESET ROLE`;
  });

  it("never submits attendance or charges a member automatically", async () => {
    expect(await sql`SELECT id FROM public.club_event_light_settlements`).toHaveLength(0);
    expect(await sql`SELECT id FROM public.member_credit_transactions`).toHaveLength(0);
  });
});
