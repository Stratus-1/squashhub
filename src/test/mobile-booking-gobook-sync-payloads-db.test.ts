import { readFileSync } from "node:fs";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

// Explicit opt-in to an EMPTY disposable local database; no hosted data or secrets.
const socket = process.env.MOBILE_SYNC_TEST_SOCKET;
const migration = readFileSync("drizzle/migrations/0716_mobile_booking_gobook_sync_payloads.sql", "utf8");
const detail = readFileSync("supabase/migrations/20260914093547_mobile_booking_routes.sql", "utf8")
  .split("REVOKE ALL ON FUNCTION")[0];
const source = readFileSync("drizzle/migrations/0702_booking_rules_per_membership_type.sql", "utf8");
const home = source.match(/CREATE OR REPLACE FUNCTION public\.mobile_player_home_payload_base\([\s\S]*?\$function\$;/)![0];
const club = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
const booking = "00000000-0000-4000-8000-000000000003";
const foreign = "00000000-0000-4000-8000-000000000004";
const boolean = new Set(["participation_active", "visitors_can_book", "block_back_to_back_bookings", "lights_integration_enabled",
  "uses_gobook", "gobook_api_enabled", "suspension_manual", "is_external", "enabled", "show_on_dashboard", "is_friendly", "lights_requested"]);
const numeric = new Set(["booking_slot_minutes", "max_peak_bookings_per_day", "max_bookings_per_day", "light_fee_per_hour",
  "ranking_points", "ladder_position", "sort_order", "shelly_channel", "pulse_ms", "relay_channel"]);
const columns = (aliases: string[], extra: string[] = []) => [...new Set([
  ...aliases.flatMap(alias => [...(detail + home).matchAll(new RegExp(`\\b${alias}\\.(\\w+)`, "g"))].map(m => m[1])), ...extra,
])].map(name => `${name} ${boolean.has(name) ? "boolean" : numeric.has(name) ? "numeric" :
  name === "date" ? "date" : ["start_time", "end_time"].includes(name) ? "time" :
  ["created_at", "updated_at", "access_suspended_at", "suspended_at"].includes(name) ? "timestamptz" :
  name === "id" || name.endsWith("_member_id") || ["club_id", "court_id", "user_id", "person_id", "opponent_id", "challenge_id"].includes(name) ? "uuid" : "text"}`).join(",");
const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE clubs(${columns(["v_club"])});
  CREATE TABLE club_members(${columns(["v_member", "cm", "booker", "opponent"], ["club_id"])});
  CREATE TABLE courts(${columns(["c", "court"])});
  CREATE TABLE club_devices(${columns(["cd"])});
  CREATE TABLE bookings(${columns(["b", "p_booking"], ["gobook_sync_status", "gobook_sync_error", "gobook_sync_attempts", "gobook_sync_next_at"])});
  CREATE FUNCTION mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 = 'synthetic-only' $$;
  CREATE FUNCTION _club_booking_rules(clubs,uuid) RETURNS clubs LANGUAGE sql AS $$ SELECT $1 $$;
`;
async function withDb(check: (tx: postgres.TransactionSql) => Promise<void>) {
  const sql = postgres({ host: socket, port: Number(process.env.MOBILE_SYNC_TEST_PORT || 55441),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema);
      await tx.unsafe(detail);
      await tx.unsafe(home);
      await tx.unsafe(`REVOKE ALL ON FUNCTION mobile_booking_row_payload(bookings) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION mobile_booking_row_payload(bookings) TO anon,authenticated,service_role;
        REVOKE ALL ON FUNCTION mobile_player_home_payload_base(text,uuid,uuid,date,date) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION mobile_player_home_payload_base(text,uuid,uuid,date,date) TO service_role;`);
      await tx`INSERT INTO clubs(id,name) VALUES (${club},'Synthetic club')`;
      await tx`INSERT INTO club_members(id,club_id,name,role,status) VALUES (${member},${club},'Synthetic player','member','active')`;
      await tx`INSERT INTO courts(id,club_id,name) VALUES (${foreign},${club},'Court 1')`;
      await tx`INSERT INTO bookings(id,club_id,club_member_id,court_id,date,start_time,end_time,status,source,lights_requested,
        gobook_sync_status,gobook_sync_error,gobook_sync_attempts,gobook_sync_next_at)
        VALUES (${booking},${club},${member},${foreign},current_date,'15:30','16:15','active','squashhub',true,
          'pending','Connection unavailable','7','2026-12-15T16:00:00Z')`;
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
const payloads = async (tx: postgres.TransactionSql) => {
  const [{ detail: d, home: h }] = await tx`SELECT mobile_booking_row_payload(b) AS detail,
    mobile_player_home_payload_base('synthetic-only',${club},${member}) AS home FROM bookings b WHERE id=${booking}`;
  return { detail: d, home: h };
};
const metadata = (tx: postgres.TransactionSql) => tx`SELECT proname,proacl::text,proowner,prosecdef,proconfig,provolatile
  FROM pg_proc WHERE oid IN ('mobile_booking_row_payload(bookings)'::regprocedure,
  'mobile_player_home_payload_base(text,uuid,uuid,date,date)'::regprocedure) ORDER BY proname`;
const definitions = (tx: postgres.TransactionSql) => tx`SELECT proname,pg_get_functiondef(oid) AS definition FROM pg_proc
  WHERE oid IN ('mobile_booking_row_payload(bookings)'::regprocedure,
  'mobile_player_home_payload_base(text,uuid,uuid,date,date)'::regprocedure) ORDER BY proname`;

(socket ? describe : describe.skip)("Mobile GoBook sync payloads (isolated PostgreSQL)", () => {
  it.each(["pending", "refused", "failed", "synced"])("both existing payloads return persisted %s state and error only", async status => {
    await withDb(async tx => {
      await tx`UPDATE bookings SET gobook_sync_status=${status}`;
      await tx.unsafe(migration);
      const p = await payloads(tx);
      for (const value of [p.detail, p.home.bookings[0]]) {
        expect(value).toMatchObject({ id: booking, gobook_sync_status: status, gobook_sync_error: "Connection unavailable" });
        expect(value).not.toHaveProperty("gobook_sync_attempts");
        expect(value).not.toHaveProperty("gobook_sync_next_at");
      }
    });
  });
  it("both payloads include explicit nulls when the booking has no sync state or error", async () => {
    await withDb(async tx => {
      await tx`UPDATE bookings SET gobook_sync_status=null,gobook_sync_error=null`;
      await tx.unsafe(migration);
      const p = await payloads(tx);
      for (const value of [p.detail, p.home.bookings[0]]) {
        expect(value).toHaveProperty("gobook_sync_status", null);
        expect(value).toHaveProperty("gobook_sync_error", null);
      }
    });
  });
  it("preserves every existing return value and changes only the two JSON builder additions", async () => {
    await withDb(async tx => {
      const before = await payloads(tx);
      const defs = await definitions(tx);
      await tx.unsafe(migration);
      const after = await payloads(tx);
      for (const value of [after.detail, ...after.home.bookings]) {
        delete value.gobook_sync_status; delete value.gobook_sync_error;
      }
      expect(after).toEqual(before);
      const updated = await definitions(tx);
      updated[0].definition = updated[0].definition.replace(
        "\n    'gobook_sync_status', p_booking.gobook_sync_status,\n    'gobook_sync_error', p_booking.gobook_sync_error,", "");
      updated[1].definition = updated[1].definition.replace(
        "'gobook_sync_status',b.gobook_sync_status,'gobook_sync_error',b.gobook_sync_error,", "");
      expect(updated).toEqual(defs);
    });
  });
  it("preserves function grants, owner, security mode, volatility and search path", async () => {
    await withDb(async tx => {
      const before = await metadata(tx);
      await tx.unsafe(migration);
      expect(await metadata(tx)).toEqual(before);
    });
  });
  it("preserves home club/date/cancelled filters and secret/membership authorization", async () => {
    await withDb(async tx => {
      await tx.unsafe(migration);
      await tx`INSERT INTO bookings(id,club_id,court_id,date,status) VALUES
        (gen_random_uuid(),${foreign},${foreign},current_date,'active'),
        (gen_random_uuid(),${club},${foreign},current_date,'cancelled'),
        (gen_random_uuid(),${club},${foreign},current_date-1,'active'),
        (gen_random_uuid(),${club},${foreign},current_date+8,'active')`;
      expect((await payloads(tx)).home.bookings.map((b: { id: string }) => b.id)).toEqual([booking]);
      for (const [secret, selectedClub, message] of [
        ["wrong-secret", club, "Unauthorized"],
        ["synthetic-only", foreign, "Member does not belong to selected club"],
      ]) {
        await tx.unsafe("SAVEPOINT refusal");
        await expect(tx`SELECT mobile_player_home_payload_base(${secret},${selectedClub},${member})`)
          .rejects.toMatchObject({ code: "42501", message });
        await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
      }
    });
  });
});
