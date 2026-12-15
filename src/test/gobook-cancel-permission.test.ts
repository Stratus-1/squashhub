import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Runs the real gobook-api handler against a fictional provider and database; no live services.
const source = readFileSync("supabase/functions/gobook-api/index.ts", "utf8").replace(/^import .*;$/gm, "");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

type Caller = { admin?: boolean; permitted?: boolean };
function harness(caller: Caller) {
  let handler: (req: Request) => Promise<Response> = async () => new Response();
  const actions: unknown[] = [];
  // Brett's linked GoBook profile (client 7) holds booking 501; booking 502 was made on GoBook by an unmatched person.
  const members = [
    { id: "brett", user_id: "brett-login", name: "Brett Example", gobook_client_id: 7 },
    { id: "caller", user_id: "caller-login", name: "Gerhard Example", gobook_client_id: 9 },
  ];
  const mirrors = [
    { external_id: "gobook:501", date: "2026-12-12", status: "active", source: "gobook" },
    { external_id: "gobook:502", date: "2026-12-12", status: "active", source: "gobook" },
  ];
  const fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/Authentication/Token") return Response.json({ success: true, token: "t" });
    if (url.pathname === "/Booking/List") {
      const client = url.searchParams.get("clientId");
      if (client === "7") return Response.json([{ bookingId: 501, status: "A" }]);
      if (client) return Response.json([]);
      return Response.json([{ bookingId: 501, status: "A" }, { bookingId: 502, status: "A" }]);
    }
    if (url.pathname === "/Booking/Action") { actions.push(JSON.parse(String(init?.body))); return Response.json({ success: true }); }
    throw new Error(`Unexpected provider endpoint: ${url.pathname}`);
  };
  const admin = {
    auth: { getUser: async () => ({ data: { user: { id: "caller-login" } } }) },
    rpc: async (name: string) => ({
      data: name === "is_club_admin" ? !!caller.admin
        : name === "has_role" ? false
        : name === "is_club_admin_or_permitted" ? !!(caller.admin || caller.permitted)
        : true,
    }),
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const q: any = {
        select: () => q, limit: () => q, update: () => q,
        eq: (k: string, v: unknown) => { filters[k] = v; return q; },
        maybeSingle: () => q,
        then(resolve: (v: unknown) => unknown) {
          const match = (rows: any[]) => rows.find(r => Object.entries(filters).every(([k, v]) => k === "club_id" || r[k] === undefined || r[k] === v)) ?? null;
          const data = table === "club_secrets" ? { gobook_api_username: "fake", gobook_api_password: "fake" }
            : table === "clubs" ? { gobook_service_id: 42 }
            : table === "club_members" ? match(members.filter(m => (!filters.id || m.id === filters.id) && (!filters.user_id || m.user_id === filters.user_id)))
            : table === "bookings" ? match(mirrors)
            : null;
          return Promise.resolve({ data }).then(resolve);
        },
      };
      return q;
    },
  };
  vm.runInNewContext(compiled, {
    PLAYER_SECRET_HEADER: "x-squashhub-internal-secret", verifyPlayerRequest: async () => ({ ok: false, status: 401, error: "Unauthorized" }),
    createClient: () => admin, fetch, Request, Response, URL, console,
    Deno: { env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; } },
  });
  const cancel = (bookingId: number, memberId?: string) => handler(new Request("http://localhost/x", {
    method: "POST",
    headers: { Authorization: "Bearer test-only", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "cancel", club_id: "club", club_member_id: memberId, booking_id: bookingId }),
  }));
  return { cancel, actions };
}

describe("cancelling another member's GoBook booking", () => {
  it("allows a holder of the others'-bookings permission", async () => {
    const h = harness({ permitted: true });
    expect((await h.cancel(501, "brett")).status).toBe(200);
    expect(h.actions).toEqual([{ bookingId: 501, action: "cancel" }]);
  });

  it("allows a permission holder when the booker is not a linked member", async () => {
    const h = harness({ permitted: true });
    expect((await h.cancel(502, "caller")).status).toBe(200);
    expect(h.actions).toEqual([{ bookingId: 502, action: "cancel" }]);
  });

  it("refuses an ordinary member naming another member", async () => {
    const h = harness({});
    expect((await h.cancel(501, "brett")).status).toBe(403);
    expect(h.actions).toEqual([]);
  });

  it("refuses an ordinary member on a booking that is not his", async () => {
    const h = harness({});
    expect((await h.cancel(501, "caller")).status).toBe(403);
    expect(h.actions).toEqual([]);
  });

  it("refuses a booking number the club's GoBook list does not hold", async () => {
    const h = harness({ permitted: true });
    expect((await h.cancel(999, "brett")).status).toBe(403);
    expect(h.actions).toEqual([]);
  });
});
