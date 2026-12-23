import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import postgres from "postgres";
import { readFileSync } from "node:fs";

const port = process.env.EVENT_VISITOR_RECORD_TEST_PORT;
const suite = port ? describe : describe.skip;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const player = id(1), admin = id(2), other = id(3), home = id(10), host = id(11), unclaimed = id(12), sibling = id(13);
const viewer = id(4);
const event = id(20), next = id(21), later = id(22), guest = id(30);

suite("in-app event invitations across clubs (isolated PostgreSQL)", () => {
  const sql = postgres({ host: "127.0.0.1", port: Number(port), database: "postgres", username: "lovable", max: 1, onnotice: () => {} });
  const list = () => sql`select * from my_event_invitations(${home})`;
  const reply = (member = home, occurrence = next, status = "confirmed") => sql`select my_event_invitation_reply(${member},${event},${occurrence},${status}) as result`;

  beforeAll(async () => {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE OR REPLACE FUNCTION public.is_platform_admin(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='${admin}'::uuid $$;
      CREATE OR REPLACE FUNCTION public.is_club_admin(u uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
      CREATE OR REPLACE FUNCTION public.has_club_permission(u uuid, c uuid, s text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='${viewer}'::uuid AND c='${id(40)}'::uuid AND s='members.view' $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE club_members(id uuid PRIMARY KEY,club_id uuid,user_id uuid,person_id uuid);
      CREATE TABLE clubs(id uuid PRIMARY KEY,name text);
      CREATE TABLE club_events(id uuid PRIMARY KEY,club_id uuid,title text,description text,start_date date,start_time time,end_time time,recurrence text,status text);
      CREATE TABLE club_event_instances(id uuid PRIMARY KEY,event_id uuid,instance_date date,status text);
      CREATE TABLE club_event_rsvps(event_id uuid,club_member_id uuid,status text,updated_at timestamptz,UNIQUE(event_id,club_member_id));
      CREATE TABLE club_event_instance_rsvps(instance_id uuid,club_member_id uuid,status text,updated_at timestamptz,UNIQUE(instance_id,club_member_id));
      CREATE TABLE club_event_guests(id uuid PRIMARY KEY,event_id uuid,guest_member_id uuid);
      CREATE TABLE club_event_guest_rsvps(guest_id uuid,instance_id uuid,status text,invited_at timestamptz,updated_at timestamptz,UNIQUE(guest_id,instance_id));
      CREATE TABLE notifications(id uuid DEFAULT gen_random_uuid(),user_id uuid,club_member_id uuid,title text,message text,type text,url text,data jsonb);
    `);
    for (const name of ["0730_visiting_player_in_app_event_invitations", "0731_event_invitation_owner_null_guard"]) {
      await sql.unsafe(readFileSync(`drizzle/migrations/${name}.sql`, "utf8"));
    }
    await sql.unsafe(readFileSync("drizzle/migrations/0732_one_off_event_reminder_replies.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0744_event_reply_prefers_selected_profile.sql", "utf8"));
    await sql.unsafe(readFileSync("drizzle/migrations/0790_event_invitations_member_inspection.sql", "utf8"));
  });
  beforeEach(async () => {
    await sql.unsafe(`TRUNCATE club_members,clubs,club_events,club_event_instances,club_event_rsvps,club_event_instance_rsvps,club_event_guests,club_event_guest_rsvps,notifications;
      SELECT set_config('request.jwt.claim.sub','${player}',false);
      INSERT INTO clubs VALUES('${id(40)}','PCC'),('${id(41)}','Uitsig');
      INSERT INTO club_members VALUES('${home}','${id(40)}','${player}','${id(50)}'),('${host}','${id(41)}','${player}','${id(50)}'),('${unclaimed}','${id(40)}',NULL,'${id(51)}'),('${sibling}','${id(40)}','${player}','${id(52)}');
      INSERT INTO club_events VALUES('${event}','${id(41)}','Misfits','Doubles',current_date+1,'16:30','18:00','weekly','active');
      INSERT INTO club_event_instances VALUES('${next}','${event}',current_date+1,'scheduled'),('${later}','${event}',current_date+8,'scheduled');
      INSERT INTO club_event_rsvps VALUES('${event}','${host}','invited',now());`);
  });
  afterAll(async () => { await sql.end(); });

  it("lists a host visitor invitation for the same person at their home club, without writing", async () => {
    expect(await list()).toMatchObject([{ title: "Misfits", club_name: "Uitsig", invitation_member_id: host, status: "invited", can_reply: true }]);
    expect(await sql`select * from club_event_instance_rsvps`).toHaveLength(0);
  });
  it("creates only the selected weekly answer with the canonical host member, not the supplied home ID", async () => {
    await reply(); await reply();
    expect(await sql`select instance_id,club_member_id,status from club_event_instance_rsvps`).toEqual([{ instance_id: next, club_member_id: host, status: "confirmed" }]);
    expect(await sql`select status from my_event_invitations(${home},${event},${later})`).toEqual([{ status: "invited" }]);
    expect(await sql`select status from club_event_rsvps`).toEqual([{ status: "invited" }]);
  });
  it("does not expose or accept a forged or unclaimed profile", async () => {
    await expect(sql`select * from my_event_invitations(${unclaimed})`).rejects.toThrow("Invitation not available");
    await sql`select set_config('request.jwt.claim.sub',${other},false)`;
    await expect(list()).rejects.toThrow("Invitation not available");
    await expect(reply()).rejects.toThrow("Only the invited player");
    expect(await sql`select * from club_event_instance_rsvps`).toHaveLength(0);
  });
  it("does not inherit a shared-login sibling's invitation", async () => {
    expect(await sql`select * from my_event_invitations(${sibling})`).toHaveLength(0);
    await expect(reply(sibling)).rejects.toThrow("Invitation closed or unavailable");
  });
  it("keeps Super Admin inspection read-only", async () => {
    await sql`select set_config('request.jwt.claim.sub',${admin},false)`;
    expect(await list()).toMatchObject([{ can_reply: false }]);
    await expect(reply()).rejects.toThrow("Only the invited player");
  });
  it("lets a member inspector read a viewed member's own-club invitations only, never reply", async () => {
    const homeEvent = id(23), homeDay = id(24);
    await sql`insert into club_events values(${homeEvent},${id(40)},'Coaching Clinic','',current_date+2,'09:00','11:00','once','active')`;
    await sql`insert into club_event_instances values(${homeDay},${homeEvent},current_date+2,'scheduled')`;
    await sql`insert into club_event_rsvps values(${homeEvent},${home},'invited',now())`;
    await sql`select set_config('request.jwt.claim.sub',${viewer},false)`;
    expect(await list()).toMatchObject([{ title: "Coaching Clinic", can_reply: false }]);
    expect(await list()).toHaveLength(1);
    await expect(sql`select * from my_event_invitations(${host})`).rejects.toThrow("Invitation not available");
    await expect(sql`select my_event_invitation_reply(${home},${homeEvent},${homeDay},'confirmed')`).rejects.toThrow("Only the invited player");
    expect(await sql`select * from club_event_instance_rsvps`).toHaveLength(0);
  });
  it("refuses removed, cancelled and invalid replies", async () => {
    await expect(reply(home,next,"left")).rejects.toThrow("Choose Confirm or Decline");
    await sql`update club_event_rsvps set status='left'`;
    await expect(reply()).rejects.toThrow("Invitation closed or unavailable");
    await sql`update club_event_rsvps set status='invited'`;
    await sql`update club_events set status='cancelled'`;
    await expect(reply()).rejects.toThrow("Invitation closed or unavailable");
  });
  it("records a cross-club guest answer only in that guest's occurrence row", async () => {
    await sql`delete from club_event_rsvps`;
    await sql`insert into club_event_guests values(${guest},${event},${home})`;
    await reply(home,next,"declined");
    expect(await sql`select guest_id,instance_id,status from club_event_guest_rsvps`).toEqual([{ guest_id: guest, instance_id: next, status: "declined" }]);
    expect(await sql`select * from club_event_instance_rsvps`).toHaveLength(0);
    expect(await sql`select * from notifications`).toHaveLength(0);
  });
  it("saves the reply for the selected profile when another profile of the same person is also invited", async () => {
    await sql`insert into club_event_rsvps values(${event},${home},'invited',now())`;
    await reply(home, next, "declined");
    expect(await sql`select club_member_id,status from club_event_instance_rsvps`).toEqual([{ club_member_id: home, status: "declined" }]);
    await reply(host, next, "confirmed");
    expect(await sql`select club_member_id,status from club_event_instance_rsvps order by status`).toEqual([{ club_member_id: host, status: "confirmed" }, { club_member_id: home, status: "declined" }]);
  });
  it("lets a member answer a one-off event from its reminder, in that day's own row", async () => {
    await sql`update club_events set recurrence='once'`;
    await sql`delete from club_event_instances where id=${later}`;
    expect(await sql`select instance_id,status from my_event_invitations(${home},${event},${next})`).toEqual([{ instance_id: next, status: "invited" }]);
    expect(await sql`select instance_id from my_event_invitations(${home})`).toEqual([{ instance_id: next }]);
    await reply(home, next, "declined");
    expect(await sql`select instance_id,club_member_id,status from club_event_instance_rsvps`).toEqual([{ instance_id: next, club_member_id: host, status: "declined" }]);
    expect(await sql`select status from my_event_invitations(${home},${event},${next})`).toEqual([{ status: "declined" }]);
  });
  it("keeps an older one-off event without a day row answerable, and hides a cancelled day", async () => {
    await sql`update club_events set recurrence='once'`;
    await sql`update club_event_instances set status='cancelled'`;
    expect(await list()).toHaveLength(0);
    await sql`delete from club_event_instances`;
    expect(await list()).toMatchObject([{ instance_id: null, status: "invited" }]);
    await sql`select my_event_invitation_reply(${home},${event},${null},'confirmed')`;
    expect(await sql`select status from club_event_rsvps`).toEqual([{ status: "confirmed" }]);
  });
  it("sends one user-addressed in-app guest notice on invitation sending, not selection or reply", async () => {
    await sql`insert into club_event_guests values(${guest},${event},${home})`;
    await sql`insert into club_event_guest_rsvps values(${guest},${next},'invited',null,now())`;
    expect(await sql`select * from notifications`).toHaveLength(0);
    await sql`update club_event_guest_rsvps set invited_at=now()`;
    await sql`update club_event_guest_rsvps set invited_at=now()`;
    expect(await sql`select user_id,club_member_id from notifications`).toEqual([{ user_id: player, club_member_id: home }]);
  });
});