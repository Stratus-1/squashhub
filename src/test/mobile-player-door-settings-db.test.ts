import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postgres from "postgres";

// Empty disposable PostgreSQL only; never use a hosted connection or real secret.
const socket = process.env.MOBILE_DOOR_TEST_SOCKET;
const club = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
const otherClub = "00000000-0000-4000-8000-000000000003";
const baseline = readFileSync("drizzle/migrations/0349_mobile_booking_policy_and_admin_inspection.sql", "utf8")
  .split("DROP FUNCTION IF EXISTS public.mobile_booking_assert_ready")[0];
const migration = readFileSync("drizzle/migrations/0677_mobile_player_club_context_door_geofence_settings.sql", "utf8");
const fields = ["door_geofence_enabled", "door_latitude", "door_longitude", "door_geofence_radius_m", "door_button_near_only"];
const numeric = new Set(["booking_slot_minutes", "max_bookings_per_day", "max_peak_bookings_per_day", "visitor_booking_fee"]);
const boolean = new Set(["honesty_bar_enabled", "block_back_to_back_bookings", "allow_solo_bookings", "require_visitor_for_member_booking", "visitors_can_book", "participation_active"]);
const columns = [...new Set([...baseline.matchAll(/v_club\.(\w+)/g)].map(m => m[1]))]
  .map(name => `${name} ${name === "id" ? "uuid PRIMARY KEY" : numeric.has(name) ? "numeric" : boolean.has(name) ? "boolean" : "text"}`);
const schema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE public.clubs (${columns.join(",")}, door_geofence_enabled boolean,
    door_latitude numeric, door_longitude numeric, door_geofence_radius_m integer, door_button_near_only boolean);
  CREATE TABLE public.club_members(id uuid, club_id uuid);
  CREATE FUNCTION public.mobile_internal_secret_ok(text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 = 'synthetic-only' $$;
  CREATE FUNCTION public.club_has_capability(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $2 = 'bookings' $$;
`;
async function withDb(check: (tx: postgres.TransactionSql) => Promise<void>) {
  const sql = postgres({ host: socket, port: Number(process.env.MOBILE_DOOR_TEST_PORT || 55439),
    username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
  try {
    await sql.begin(async tx => {
      await tx.unsafe(schema);
      await tx.unsafe(baseline);
      await tx`INSERT INTO public.clubs(id,name,currency_symbol,door_geofence_enabled,door_latitude,door_longitude,door_geofence_radius_m,door_button_near_only)
        VALUES (${club},'Synthetic club','R',true,-34.154589,18.874175,120,true)`;
      await tx`INSERT INTO public.club_members VALUES (${member},${club})`;
      await check(tx);
      throw new Error("ROLLBACK_SYNTHETIC_TEST");
    }).catch(e => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
  } finally { await sql.end(); }
}
const context = async (tx: postgres.TransactionSql) =>
  (await tx`SELECT public.mobile_player_club_context('synthetic-only',${club},${member}) AS payload`)[0].payload;

(socket ? describe : describe.skip)("Mobile door settings handoff (isolated PostgreSQL)", () => {
  it("returns all five saved Gordons Bay fence values in the club object", async () => {
    await withDb(async tx => {
      await tx.unsafe(migration);
      expect((await context(tx)).club).toMatchObject({ door_geofence_enabled: true,
        door_latitude: -34.154589, door_longitude: 18.874175, door_geofence_radius_m: 120, door_button_near_only: true });
    });
  });
  it("preserves every previous payload field and leaves club settings unchanged", async () => {
    await withDb(async tx => {
      const before = await context(tx);
      const settings = await tx`SELECT to_jsonb(c) AS row FROM public.clubs c`;
      await tx.unsafe(migration);
      const after = await context(tx);
      fields.forEach(field => delete after.club[field]);
      expect(after).toEqual(before);
      expect(await tx`SELECT to_jsonb(c) AS row FROM public.clubs c`).toEqual(settings);
    });
  });
  it("returns disabled and missing settings unchanged instead of inventing a fence", async () => {
    await withDb(async tx => {
      await tx`UPDATE public.clubs SET door_geofence_enabled=false,door_latitude=null,door_longitude=null,
        door_geofence_radius_m=null,door_button_near_only=false`;
      await tx.unsafe(migration);
      expect((await context(tx)).club).toMatchObject({ door_geofence_enabled: false,
        door_latitude: null, door_longitude: null, door_geofence_radius_m: null, door_button_near_only: false });
    });
  });
  it("preserves owner, execute grants, SECURITY DEFINER and search path", async () => {
    await withDb(async tx => {
      const metadata = () => tx`SELECT proacl::text,proowner,prosecdef,proconfig FROM pg_proc
        WHERE oid='public.mobile_player_club_context(text,uuid,uuid)'::regprocedure`;
      const before = await metadata();
      await tx.unsafe(migration);
      expect(await metadata()).toEqual(before);
    });
  });
  it("still rejects a wrong secret and a member from another club", async () => {
    await withDb(async tx => {
      await tx.unsafe(migration);
      for (const [secret, selectedClub, message] of [
        ["wrong-secret", club, "Unauthorized"],
        ["synthetic-only", otherClub, "Member does not belong to selected club"],
      ]) {
        await tx.unsafe("SAVEPOINT refusal");
        await expect(tx`SELECT public.mobile_player_club_context(${secret},${selectedClub},${member})`)
          .rejects.toMatchObject({ code: "42501", message });
        await tx.unsafe("ROLLBACK TO SAVEPOINT refusal");
      }
    });
  });
});
