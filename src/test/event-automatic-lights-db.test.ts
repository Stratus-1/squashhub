import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Empty disposable local PostgreSQL only; never exercise these writes on club data.
const socket = process.env.EVENT_LIGHTS_TEST_SOCKET;
describe.skipIf(!socket)("Events always request automatic lights", () => {
  it("enforces integrated events and active bookings, preserving cancellation and manual off", async () => {
    const sql = postgres({ host: socket, port: 55439, user: "lovable", database: "postgres", max: 1 });
    const club = "00000000-0000-4000-8000-000000000001";
    const other = "00000000-0000-4000-8000-000000000002";
    const event = "00000000-0000-4000-8000-000000000003";
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`
          CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, lights_auto_for_imports boolean);
          CREATE TABLE club_events(id uuid PRIMARY KEY, club_id uuid, status text, lights_auto_on boolean);
          CREATE TABLE bookings(id int GENERATED ALWAYS AS IDENTITY, club_id uuid, lights_requested boolean,
            light_fee_split text, source text, booking_type text, event_id uuid, status text);
          INSERT INTO clubs VALUES ('${club}',true,false), ('${other}',false,false);
        `);
        await tx.unsafe(readFileSync("drizzle/migrations/0807_event_lights_always_automatic.sql", "utf8"));
        await tx.unsafe(`CREATE TRIGGER trg_auto_lights BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION apply_auto_lights_on_booking()`);
        const [saved] = await tx`INSERT INTO club_events VALUES (${event},${club},'active',false) RETURNING lights_auto_on`;
        expect(saved.lights_auto_on).toBe(true);
        const [edit] = await tx`UPDATE club_events SET lights_auto_on=false WHERE id=${event} RETURNING lights_auto_on`;
        expect(edit.lights_auto_on).toBe(true);
        const insert = async (patch: Record<string, unknown> = {}) => {
          const [row] = await tx`INSERT INTO bookings ${tx({
            club_id: club, lights_requested: false, light_fee_split: "attendees",
            source: "club_event", booking_type: "club_event", event_id: event, status: "active", ...patch,
          })} RETURNING *`;
          return row;
        };
        const active = await insert();
        expect(active.lights_requested).toBe(true);
        expect(active.light_fee_split).toBe("attendees");
        expect((await insert({ status: "cancelled" })).lights_requested).toBe(false);
        expect((await insert({ club_id: other })).lights_requested).toBe(false);
        const [off] = await tx`UPDATE bookings SET lights_requested=false WHERE id=${active.id} RETURNING lights_requested`;
        expect(off.lights_requested).toBe(false);
        await tx`UPDATE club_events SET status='cancelled' WHERE id=${event}`;
        expect((await insert()).lights_requested).toBe(false);
        const [unconnected] = await tx`INSERT INTO club_events VALUES (${other},${other},'active',false) RETURNING lights_auto_on`;
        expect(unconnected.lights_auto_on).toBe(false);
        expect((await insert({ event_id: null, source: "squashhub", booking_type: "match" })).lights_requested).toBe(true);
        expect((await insert({ event_id: null, source: "gobook", booking_type: "match" })).lights_requested).toBe(false);
        await tx`ROLLBACK`;
      });
    } finally { await sql.end(); }
  });
});