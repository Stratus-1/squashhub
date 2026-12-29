import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { courtMoveOffConfirmed, courtMoveOrder, courtMovePending } from "../../supabase/functions/court-lights/court-move";
import { confirmLightHandoverOff, endedBookingCloseAt, lightSessionHandover } from "../../supabase/functions/court-lights/session-handover";
import { canonicalLightFeeSplit, lightSessionCharges } from "../../supabase/functions/court-lights/light-fees";
import { relayConfirmAction, relayTimerNeedsExtending, relayTimerOffAt } from "../../supabase/functions/court-lights/relay-confirm";

function worker(offConfirmed = true, refuseOn = false, mode: "move" | "handover" | "extended" = "move", failPreviousRead = false) {
  let handler!: (req: Request) => Promise<Response>;
  const now = Date.parse("2026-12-19T16:10:00Z");
  class Clock extends Date { constructor(...args: any[]) { super(args.length ? args[0] : now); } static now() { return now; } }
  const moves: string[] = [], charges: any[] = [], sessions: any[] = [], updates: any[] = [];
  const booking = { id: "mine", court_id: 1, date: "2026-12-19", start_time: "18:00:00", end_time: "19:00:00", user_id: "anna", club_member_id: "anna-member", opponent_member_id: "ben-member", opponent_id: "ben", lights_requested: true, light_fee_split: "shared" };
  const oldSession = { id: "old-session", booking_id: "mine", court_id: 4, user_id: "anna", started_at: "2026-12-19T16:00:00Z", status: "active", club_id: "club", fee_per_hour: 60, opponent_fee_per_hour: 120 };
  const previousBooking = { ...booking, id: "previous", user_id: "previous-player", club_member_id: "previous-member", start_time: "17:00:00", end_time: "18:00:00" };
  if (mode !== "move") oldSession.court_id = 1;
  if (mode === "handover") {
    oldSession.booking_id = "previous";
    oldSession.user_id = "previous-player";
    oldSession.started_at = "2026-12-19T15:00:00Z";
  }
  const courts = [1, 4].map((id) => ({ id, name: `Court ${id}`, relay_device_id: `relay-${id}`, relay_server: "https://test.shelly.cloud", relay_channel: 0, club_id: "club", clubs: { light_fee_per_hour: 60 } }));
  const db = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "anna" } }, error: null }) },
    rpc: async (name: string) => ({ data: name === "booking_event_light_split" ? "booker" : null, error: null }),
    from(table: string) {
      let update: any = null, insert: any = null;
      let differentField: string | null = null, differentValue: any;
      const result = () => {
        if (update) { updates.push({ table, ...update }); return { data: [], error: null }; }
        if (insert) { if (table === "member_credit_transactions") charges.push(insert); if (table === "light_sessions") sessions.push(insert); return { data: { id: "new-session" }, error: null }; }
        if (table === "light_sessions" && differentField) return { data: (oldSession as any)[differentField] !== differentValue ? [oldSession] : [], error: failPreviousRead && differentField === "booking_id" ? new Error("read failed") : null };
        return { data: table === "courts" ? courts : table === "bookings" ? mode === "handover" ? [previousBooking, booking] : [booking] : table === "light_sessions" ? [oldSession] : table === "club_secrets" ? [{ club_id: "club", shelly_auth_key: "x".repeat(80) }] : [], error: null };
      };
      const q: any = {
        select: () => q, eq: () => q, in: () => q, is: () => q, limit: () => q, returns: () => q,
        neq: (field: string, value: any) => { differentField = field; differentValue = value; return q; },
        update: (v: any) => { update = v; return q; }, insert: (v: any) => { insert = v; return q; },
        maybeSingle: async () => ({ data: table === "app_settings" ? { value: "test-secret" } : table === "bookings" ? mode === "handover" ? previousBooking : booking : table === "courts" ? courts[0] : null, error: null }),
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
    confirmLightHandoverOff: (args: Parameters<typeof confirmLightHandoverOff>[0]) => confirmLightHandoverOff({ ...args, sleep: async (ms) => { moves.push(`off-gap:${ms}`); } }),
    canonicalLightFeeSplit, lightSessionCharges, relayConfirmAction, relayTimerNeedsExtending, relayTimerOffAt,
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
  const runDirect = () => handler(new Request("https://example.test", { method: "POST", headers: { Authorization: "Bearer fictional-token" }, body: JSON.stringify({ action: "turn_on", booking_id: "new-booking" }) }));
  return { run, runDirect, moves, charges, sessions, updates };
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

describe("consecutive booking controller (real handler, fictional relays)", () => {
  it.each([false, true])("direct switch-on cannot bypass an unfinished handover (read fails: %s)", async (failRead) => {
    const h = worker(true, false, "extended", failRead);
    const response = await h.runDirect();
    expect(response.status).toBe(failRead ? 500 : 409);
    expect(h.moves).toEqual([]);
    expect(h.sessions).toEqual([]);
    expect(h.charges).toEqual([]);
  });
  it("sends OFF, confirms OFF and waits two seconds before the next player's ON", async () => {
    const h = worker(true, false, "handover");
    await h.run();
    expect(h.moves).toEqual(["relay-1:off", "read-old-off", "off-gap:2000", "relay-1:on"]);
    expect(h.updates).toContainEqual(expect.objectContaining({ table: "light_sessions", status: "completed", duration_minutes: 60, ended_at: "2026-12-19T16:00:00.000Z" }));
    expect(h.sessions).toEqual([expect.objectContaining({ booking_id: "mine", court_id: 1, relay_off_at: "2026-12-19T17:00:00.000Z" })]);
    expect(h.charges).toContainEqual(expect.objectContaining({ club_member_id: "previous-member", reference: "previous", amount: 30 }));
    expect(h.charges.every((charge) => charge.reference === "previous")).toBe(true);
  });

  it("retains the previous session and blocks ON and charging until OFF is confirmed", async () => {
    const h = worker(false, false, "handover");
    const result: any = await h.run();
    expect(h.moves).toEqual(["relay-1:off", "read-old-off"]);
    expect(h.updates).toEqual([]);
    expect(h.sessions).toEqual([]);
    expect(h.charges).toEqual([]);
    expect(result.results).toContainEqual(expect.objectContaining({ court: "Court 1", status: "error" }));
  });

  it("does not interrupt or close the same extended booking", async () => {
    const h = worker(true, false, "extended");
    await h.run();
    expect(h.moves).not.toContain("relay-1:off");
    expect(h.moves).not.toContain("off-gap:2000");
    expect(h.updates).not.toContainEqual(expect.objectContaining({ status: "completed" }));
    expect(h.charges).toEqual([]);
    expect(h.sessions).toEqual([]);
  });
});