import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Only an empty, disposable local database. Never use hosted club rows.
const socket = process.env.BOOKING_LIGHTS_TEST_SOCKET;
describe.skipIf(!socket)("Automatic lights for ordinary bookings", () => {
  it("enforces direct bookings always and imported bookings only at opted-in clubs", async () => {
    const sql = postgres({ host: socket, port: 55439, user: "lovable", database: "postgres", max: 1 });
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`
          CREATE TABLE clubs(id uuid PRIMARY KEY, lights_integration_enabled boolean, lights_auto_with_booking boolean);
          CREATE TABLE bookings(id int GENERATED ALWAYS AS IDENTITY, club_id uuid, lights_requested boolean,
            light_fee_split text, source text, booking_type text, event_id uuid, status text,
            date date, start_time time, end_time time, court_id integer);
          CREATE FUNCTION notify_court_lights_schedule() RETURNS trigger LANGUAGE plpgsql AS $trigger$
          BEGIN RETURN NEW; END $trigger$;
          INSERT INTO clubs VALUES ('00000000-0000-4000-8000-000000000001',true,false),
            ('00000000-0000-4000-8000-000000000002',false,true),
            ('00000000-0000-4000-8000-000000000003',true,false);
        `);
        await tx.unsafe(readFileSync("drizzle/migrations/0643_uitsig_imported_booking_lights.sql", "utf8"));
        await tx.unsafe(`UPDATE clubs SET lights_auto_for_imports=true WHERE id='00000000-0000-4000-8000-000000000003'`);
        await tx.unsafe(`CREATE TRIGGER trg_auto_lights BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION apply_auto_lights_on_booking()`);
        const insert = async (patch: Record<string, unknown> = {}) => {
          const [row] = await tx`INSERT INTO bookings ${tx({
            club_id: "00000000-0000-4000-8000-000000000001", lights_requested: false,
            light_fee_split: "split", source: "squashhub", booking_type: "match", event_id: null, status: "active", ...patch,
          })} RETURNING *`;
          return row;
        };
        const ordinary = await insert();
        expect(ordinary.lights_requested).toBe(true);
        expect(ordinary.light_fee_split).toBe("split");
        expect((await insert({ club_id: "00000000-0000-4000-8000-000000000002" })).lights_requested).toBe(false);
        expect((await insert({ source: "gobook" })).lights_requested).toBe(false);
        expect((await insert({ club_id: "00000000-0000-4000-8000-000000000003", source: "gobook" })).lights_requested).toBe(true);
        expect((await insert({ club_id: "00000000-0000-4000-8000-000000000002", source: "gobook" })).lights_requested).toBe(false);
        expect((await insert({ club_id: "00000000-0000-4000-8000-000000000003", source: "gobook", booking_type: "maintenance" })).lights_requested).toBe(false);
        expect((await insert({ booking_type: "maintenance" })).lights_requested).toBe(false);
        expect((await insert({ event_id: "00000000-0000-4000-8000-000000000003" })).lights_requested).toBe(false);
        expect((await insert({ status: "cancelled" })).lights_requested).toBe(false);
        expect((await insert({ club_id: null })).lights_requested).toBe(false);
        expect((await insert({ light_fee_split: null })).light_fee_split).toBe("booker");
        const [off] = await tx`UPDATE bookings SET lights_requested=false WHERE id=${ordinary.id} RETURNING lights_requested`;
        expect(off.lights_requested).toBe(false);
        await tx`ROLLBACK`;
      });
    } finally { await sql.end(); }
  });
});