import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { courtMoveOffConfirmed, courtMoveOrder, courtMovePending } from "../../supabase/functions/court-lights/court-move";
import { endedBookingCloseAt, lightSessionHandover } from "../../supabase/functions/court-lights/session-handover";
import { lightSessionCharges } from "../../supabase/functions/court-lights/light-fees";
import { relayConfirmAction, relayTimerNeedsExtending, relayTimerOffAt } from "../../supabase/functions/court-lights/relay-confirm";

function worker(offConfirmed = true, refuseOn = false) {
  let handler!: (req: Request) => Promise<Response>;
  const now = Date.parse("2026-12-19T16:10:00Z");
  class Clock extends Date { constructor(...args: any[]) { super(args.length ? args[0] : now); } static now() { return now; } }
  const moves: string[] = [], charges: any[] = [], sessions: any[] = [], updates: any[] = [];
  const booking = { id: "mine", court_id: 1, date: "2026-12-19", start_time: "18:00:00", end_time: "19:00:00", user_id: "anna", club_member_id: "anna-member", opponent_member_id: "ben-member", opponent_id: "ben", lights_requested: true, light_fee_split: "shared" };
  const oldSession = { id: "old-session", booking_id: "mine", court_id: 4, user_id: "anna", started_at: "2026-12-19T16:00:00Z", status: "active", club_id: "club", fee_per_hour: 60, opponent_fee_per_hour: 120 };
  const courts = [1, 4].map((id) => ({ id, name: `Court ${id}`, relay_device_id: `relay-${id}`, relay_server: "https://test.shelly.cloud", relay_channel: 0, club_id: "club", clubs: { light_fee_per_hour: 60 } }));
  const db = {
    rpc: async (name: string) => ({ data: name === "booking_event_light_split" ? "booker" : null, error: null }),
    from(table: string) {
      let update: any = null, insert: any = null;
      const result = () => {
        if (update) { updates.push({ table, ...update }); return { data: [], error: null }; }
        if (insert) { if (table === "member_credit_transactions") charges.push(insert); if (table === "light_sessions") sessions.push(insert); return { data: { id: "new-session" }, error: null }; }
        return { data: table === "courts" ? courts : table === "bookings" ? [booking] : table === "light_sessions" ? [oldSession] : table === "club_secrets" ? [{ club_id: "club", shelly_auth_key: "x".repeat(80) }] : [], error: null };
      };
      const q: any = {
        select: () => q, eq: () => q, in: () => q, is: () => q, limit: () => q, returns: () => q,
        update: (v: any) => { update = v; return q; }, insert: (v: any) => { insert = v; return q; },
        maybeSingle: async () => ({ data: table === "app_settings" ? { value: "test-secret" } : table === "bookings" ? booking : null, error: null }),
        then: (resolve: any) => Promise.resolve(result()).then(resolve),
      };
      return q;
    },
  };
  const compile = ts.transpileModule(readFileSync("supabase/functions/court-lights/index.ts", "utf8").replace(/^import .*$/gm, ""), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(compile, {
    exports: {}, Deno: { serve: (fn: any) => { handler = fn; }, env: { get: (key: string) => key === "COURT_LIGHTS_TIMEZONE" ? undefined : "test-secret" } },
    createClient: () => db, Date: Clock, Response, URLSearchParams, console: { warn: () => {}, error: () => {} },
    createCommandPacer: () => async () => {}, sendWhileBusy: async (send: any) => send(),
    courtMoveOffConfirmed, courtMoveOrder, courtMovePending, endedBookingCloseAt, lightSessionHandover,
    lightSessionCharges, relayConfirmAction, relayTimerNeedsExtending, relayTimerOffAt,
    bookingLightRates: async () => ({ booker: 60, opponent: 120 }), sponsorFreeLights: async () => {},
    readRelayState: async () => { moves.push("read-old-off"); return { online: true, output: !offConfirmed }; },
    fetch: async (_url: string, args: any) => {
      const body = JSON.parse(args.body instanceof URLSearchParams ? "{}" : args.body);
      if (body.id) moves.push(`${body.id}:${body.on ? "on" : "off"}`);
      if (refuseOn && (body.on || args.body instanceof URLSearchParams)) return new Response('{"isok":false}', { status: 503 });
      return new Response('{"isok":true}');
    },
  });
  const run = async () => (await handler(new Request("https://example.test", { method: "POST", headers: { "x-internal-secret": "test-secret" }, body: "{}" }))).json();
  return { run, moves, charges, sessions, updates };
}

describe("automatic court-move controller (real handler, fictional relays)", () => {
  it("switches Court 4 off, confirms it, then switches Court 1 on with the unchanged end timer", async () => {
    const h = worker();
    await h.run();
    expect(h.moves).toEqual(["relay-4:off", "read-old-off", "relay-1:on"]);
    expect(h.updates).toContainEqual(expect.objectContaining({ table: "light_sessions", status: "completed", duration_minutes: 10, ended_at: "2026-12-19T16:10:00.000Z" }));
    expect(h.sessions).toEqual([expect.objectContaining({ booking_id: "mine", court_id: 1, relay_off_at: "2026-12-19T17:00:00.000Z" })]);
    expect(h.charges).toEqual([
      expect.objectContaining({ club_member_id: "anna-member", amount: 5, description: "Court lights (50%) – 10min on Court 4" }),
      expect.objectContaining({ club_member_id: "ben-member", amount: 10, description: "Court lights (50%) – 10min on Court 4" }),
    ]);
  });
  it("does not start or charge the target while the old relay has not confirmed off", async () => {
    const h = worker(false);
    const result: any = await h.run();
    expect(h.moves).toEqual(["relay-4:off", "read-old-off"]);
    expect(h.sessions).toEqual([]);
    expect(h.charges).toEqual([]);
    expect(h.updates).toEqual([]);
    expect(result.results).toContainEqual(expect.objectContaining({ court: "Court 1", status: "waiting_for_old_court" }));
  });
  it("does not create a paid target session when the new relay rejects switch-on", async () => {
    const h = worker(true, true);
    const result: any = await h.run();
    expect(h.sessions).toEqual([]);
    expect(h.charges.map((c) => c.amount)).toEqual([5, 10]);
    expect(result.results).toContainEqual(expect.objectContaining({ court: "Court 1", status: "error" }));
  });
});