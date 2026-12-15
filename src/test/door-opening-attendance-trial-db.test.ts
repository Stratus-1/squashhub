import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
// Bookings are placed around "now" in Johannesburg, so do not run within 2 hours of midnight there.
const socket = process.env.DOOR_ATTENDANCE_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0722_door_opening_feeds_attendance_trial.sql", "utf8");
const trial = readFileSync("drizzle/migrations/0701_attendance_only_observation_trial.sql", "utf8");
const observed = trial.match(/CREATE OR REPLACE FUNCTION public\._booking_observation_enabled[\s\S]*?\$\$;/)![0];
const checked = readFileSync("drizzle/migrations/0598_lights_arrival_check_geofence.sql", "utf8")
  .match(/CREATE OR REPLACE FUNCTION public\._booking_arrival_checked[\s\S]*?\n\$\$;/)![0];

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [trialClub, plainClub, openCourt, checkedCourt, plainCourt, booker, partner, outsider, plainMember] =
  Array.from({ length: 9 }, (_, i) => id(i + 1));

const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated;
  CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, geo_latitude double precision,
    geo_longitude double precision, geo_radius_m integer, attendance_observation_started_at timestamptz,
    attendance_observation_until timestamptz);
  CREATE TABLE club_members(id uuid PRIMARY KEY, club_id uuid, user_id uuid, status text);
  CREATE TABLE courts(id uuid PRIMARY KEY, club_id uuid, name text, arrival_check_enabled boolean);
  CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, court_id uuid, club_member_id uuid,
    opponent_member_id uuid, date date, start_time time, end_time time, status text DEFAULT 'active',
    source text DEFAULT 'squashhub', booking_type text DEFAULT 'match', event_id uuid);
  CREATE TABLE club_champs_matches(booking_id uuid);
  CREATE TABLE booking_arrivals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL, booking_id uuid NOT NULL,
    club_member_id uuid, user_id uuid, source text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE access_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, club_member_id uuid,
    event_type text, raw jsonb);
  INSERT INTO clubs VALUES
    ('${trialClub}',true,-25.75,28.19,50,now()-interval '1 day',now()+interval '1 day'),
    ('${plainClub}',true,-25.75,28.19,50,NULL,NULL);
  INSERT INTO club_members VALUES ('${booker}','${trialClub}',gen_random_uuid(),'active'),
    ('${partner}','${trialClub}',gen_random_uuid(),'active'), ('${outsider}','${trialClub}',gen_random_uuid(),'active'),
    ('${plainMember}','${plainClub}',gen_random_uuid(),'active');
  INSERT INTO courts VALUES ('${openCourt}','${trialClub}','Court 1',false), ('${checkedCourt}','${trialClub}','Court 2',true),
    ('${plainCourt}','${plainClub}','Court 9',false);
`;
type Tx = postgres.TransactionSql;
async function withDb(check: (tx: Tx) => Promise<void>) {
  const sql = postgres({ host: socket, port: Number(process.env.DOOR_ATTENDANCE_TEST_PORT || 55446),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema); await tx.unsafe(checked); await tx.unsafe(observed); await tx.unsafe(migration);
      await tx.unsafe(`CREATE TRIGGER trg_arrival_from_door_event AFTER INSERT ON access_events
        FOR EACH ROW EXECUTE FUNCTION arrival_from_door_event()`);
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
/** A booking that starts `startsIn` minutes from now (Johannesburg) and lasts 45 minutes. */
const book = async (tx: Tx, club: string, court: string, member: string, opp: string | null, startsIn: number, extra = "") =>
  (await tx.unsafe(`INSERT INTO bookings(club_id,court_id,club_member_id,opponent_member_id,date,start_time,end_time${extra ? ",status" : ""})
    SELECT '${club}','${court}','${member}',${opp ? `'${opp}'` : "NULL"}, n::date, (n + interval '${startsIn} minutes')::time,
      (n + interval '${startsIn + 45} minutes')::time${extra ? `,'${extra}'` : ""}
    FROM (SELECT now() AT TIME ZONE 'Africa/Johannesburg' AS n) t RETURNING id`))[0].id as string;
const door = (tx: Tx, club: string, member: string | null, type = "shelly_pulse") =>
  tx`INSERT INTO access_events(club_id,club_member_id,event_type,raw) VALUES (${club},${member},${type},'{}'::jsonb)`;
const arrivals = (tx: Tx, booking: string) => tx`SELECT club_member_id, source FROM booking_arrivals WHERE booking_id=${booking}`;

(socket ? describe : describe.skip)("Door openings feed the attendance-only trial (isolated PostgreSQL)", () => {
  it("records attendance when either booked player opens the door, with the court arrival check off", async () => {
    await withDb(async tx => {
      const a = await book(tx, trialClub, openCourt, booker, partner, 20);
      await door(tx, trialClub, partner);
      expect(await arrivals(tx, a)).toEqual([{ club_member_id: partner, source: "door" }]);
      await door(tx, trialClub, booker); // one record per game
      expect(await arrivals(tx, a)).toHaveLength(1);
    });
  });

  it("counts a door opening up to 60 minutes before the game, and not earlier or after it ends", async () => {
    await withDb(async tx => {
      const early = await book(tx, trialClub, openCourt, booker, null, 55);
      const tooEarly = await book(tx, trialClub, openCourt, booker, null, 70);
      const over = await book(tx, trialClub, openCourt, booker, null, -50);
      await door(tx, trialClub, booker);
      expect(await arrivals(tx, early)).toHaveLength(1);
      expect(await arrivals(tx, tooEarly)).toHaveLength(0);
      expect(await arrivals(tx, over)).toHaveLength(0);
    });
  });

  it("keeps the 30-minute rule on courts with the arrival check on", async () => {
    await withDb(async tx => {
      const far = await book(tx, trialClub, checkedCourt, booker, null, 45);
      const near = await book(tx, trialClub, checkedCourt, partner, null, 25);
      await door(tx, trialClub, booker); await door(tx, trialClub, partner);
      expect(await arrivals(tx, far)).toHaveLength(0);
      expect(await arrivals(tx, near)).toEqual([{ club_member_id: partner, source: "door" }]);
    });
  });

  it("ignores other members, failed door attempts, cancelled games and clubs without the trial", async () => {
    await withDb(async tx => {
      const a = await book(tx, trialClub, openCourt, booker, partner, 10);
      const cancelled = await book(tx, trialClub, openCourt, outsider, null, 10, "cancelled");
      const plain = await book(tx, plainClub, plainCourt, plainMember, null, 10);
      await door(tx, trialClub, outsider);
      await door(tx, trialClub, booker, "shelly_pulse_failed");
      await door(tx, trialClub, null);
      await door(tx, plainClub, plainMember);
      for (const b of [a, cancelled, plain]) expect(await arrivals(tx, b)).toHaveLength(0);
    });
  });
});
