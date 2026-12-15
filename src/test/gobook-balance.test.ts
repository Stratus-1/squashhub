import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { goBookBalance, goBookBalances } from "../../supabase/functions/_shared/gobook-balance";
import { PLAYER_SECRET_HEADER, verifyPlayerRequest } from "../../supabase/functions/_shared/player-api-auth";

const P_CLUB = "11111111-1111-4111-8111-111111111111";
const P_MEMBER = "22222222-2222-4222-8222-222222222222";
const P_SECRET = "s".repeat(40);

describe("GoBook balance snapshots", () => {
  it("returns only Lights and excludes POS, Subscription and other providers", () => {
    expect(goBookBalances([
      { clientId: 158, providerId: 1, balance: -25.6, accountName: "Lights Account" },
      { clientId: 158, providerId: 1, balance: -100, accountName: "POS Account" },
      { clientId: 158, providerId: 1, balance: 4950, accountName: "Subscription Account" },
      { clientId: 158, providerId: 2, balance: 900, accountName: "Lights" },
      { clientId: 159, providerId: 1, balance: 900, accountName: "Lights" },
    ], 158, 1)).toEqual([{ balance: -25.6, asAt: null, accountName: "Lights Account" }]);
  });
  it("returns only the requested client and provider refresh date", () => {
    expect(goBookBalance([{ clientId: 158, balance: 125.5, asAt: "2026-10-27T10:00:00Z" }, { clientId: 159, balance: 900 }], 158))
      .toEqual({ balance: 125.5, asAt: "2026-10-27T10:00:00Z" });
  });
  it("preserves zero and negative balances", () => {
    expect(goBookBalance([{ clientId: 158, balance: 0 }], 158)?.balance).toBe(0);
    expect(goBookBalance([{ clientId: 158, balance: -40 }], 158)?.balance).toBe(-40);
  });
  it("does not invent zero for missing or ambiguous balances", () => {
    expect(goBookBalance([{ clientId: 159, balance: 900 }], 158)).toBeNull();
    expect(goBookBalance([{ clientId: 158, balance: null }], 158)).toBeNull();
    expect(goBookBalance([{ clientId: 158, balance: 5 }, { clientId: 158, balance: 6 }], 158)).toBeNull();
  });
});

const source = readFileSync("supabase/functions/gobook-api/index.ts", "utf8").replace(/^import .*;$/gm, "");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
function harness({ owner = true, enabled = true, linked = true, adminRole = false, credentials = true } = {}) {
  let handler: (req: Request) => Promise<Response> = async () => new Response();
  const calls: string[] = [];
  const fetch = vi.fn(async (input: string) => {
    const url = new URL(input);
    if (url.pathname === "/Authentication/Token") return Response.json({ success: true, token: "fake" });
    calls.push(url.pathname + url.search);
    return Response.json([{ clientId: 158, providerId: 1, accountName: "Lights Account", balance: 125.5, asAt: "2026-10-27T10:00:00Z" }, { clientId: 158, providerId: 1, accountName: "POS Account", balance: -100 }, { clientId: 158, providerId: 1, accountName: "Subscription Account", balance: 4950 }, { clientId: 159, providerId: 1, accountName: "Lights", balance: 900 }]);
  });
  const admin = {
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }), admin: { getUserById: async () => ({ data: { user: { email: "player@example.com" } } }) } },
    rpc: async (name: string, args: any) => ({ data: name === "mobile_internal_secret_ok" ? args.p_sync_secret === P_SECRET : name === "is_club_member" || adminRole }),
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const q: any = {
        select: () => q, eq: (key: string, value: unknown) => { filters[key] = value; return q; },
        maybeSingle: async () => ({ data: table === "club_secrets" ? (credentials ? { gobook_api_username: "fake", gobook_api_password: "fake" } : null) :
          filters.club_id === P_CLUB && filters.id === P_MEMBER ? (owner ? { id: P_MEMBER, user_id: "user", gobook_client_id: linked ? 158 : null } : null) :
          table === "clubs" ? { uses_gobook: enabled, gobook_api_enabled: enabled, gobook_provider_id: 1 } :
          filters.club_id === "club" && filters.id === "member" && (owner || !filters.user_id) ? { id: "member", gobook_client_id: linked ? 158 : null } : null }),
      };
      return q;
    },
  };
  vm.runInNewContext(compiled, { createClient: () => admin, goBookBalances, PLAYER_SECRET_HEADER, verifyPlayerRequest, fetch, Request, Response, URL, AbortSignal: { timeout: () => undefined }, console,
    Deno: { env: { get: () => "fake" }, serve: (fn: typeof handler) => { handler = fn; } } });
  const player = (overrides: Record<string, unknown> = {}, secret = P_SECRET) => handler(new Request("http://localhost/balance", { method: "POST", headers: { [PLAYER_SECRET_HEADER]: secret, Authorization: "Bearer fake" }, body: JSON.stringify({ action: "my_balance", club_id: P_CLUB, club_member_id: P_MEMBER, email: "player@example.com", ...overrides }) }));
  return { calls, player, run: (overrides = {}) => handler(new Request("http://localhost/balance", { method: "POST", headers: { Authorization: "Bearer fake" }, body: JSON.stringify({ action: "my_balance", club_id: "club", club_member_id: "member", client_id: 159, ...overrides }) })) };
}
describe("GoBook authenticated balance action", () => {
  it("uses the saved member link, ignores supplied client IDs, returns only that balance", async () => {
    const h = harness();
    const result = await (await h.run()).json();
    expect(result.state).toBe("available");
    expect(result.accounts).toEqual([{ balance: 125.5, accountName: "Lights Account", asAt: "2026-10-27T10:00:00Z" }]);
    expect(h.calls).toEqual(["/Financials/Balances?clientId=158"]);
  });
  it("rejects another user's member profile", async () => {
    const h = harness({ owner: false });
    expect((await h.run()).status).toBe(403);
    expect(h.calls).toEqual([]);
  });
  it("rejects disabled club access", async () => {
    const h = harness({ enabled: false });
    expect((await h.run()).status).toBe(403);
    expect(h.calls).toEqual([]);
  });
  it("does not fetch or auto-link unlinked members", async () => {
    const h = harness({ linked: false });
    expect(await (await h.run()).json()).toMatchObject({ state: "not_linked", balance: null });
    expect(h.calls).toEqual([]);
  });
  it("retains existing admin access within the selected club", async () => {
    const h = harness({ owner: false, adminRole: true });
    expect((await h.run()).status).toBe(200);
    expect((await h.run({ club_id: "other-club" })).status).toBe(403);
  });
});
describe("GoBook balance through the trusted Player API", () => {
  it("returns the linked member's own Lights balance", async () => {
    const h = harness();
    const result = await (await h.player()).json();
    expect(result.state).toBe("available");
    expect(h.calls).toEqual(["/Financials/Balances?clientId=158"]);
  });
  it("refuses a wrong secret even when a valid web login is also sent", async () => {
    const h = harness();
    expect((await h.player({}, "x".repeat(40))).status).toBe(401);
    expect(h.calls).toEqual([]);
  });
  it("refuses a client-supplied GoBook client ID", async () => {
    const h = harness();
    expect((await h.player({ client_id: 159 })).status).toBe(400);
    expect((await h.player({ gobook_client_id: 159 })).status).toBe(400);
    expect(h.calls).toEqual([]);
  });
  it("refuses another login email and an inactive or foreign member", async () => {
    expect((await harness().player({ email: "other@example.com" })).status).toBe(403);
    expect((await harness({ owner: false }).player()).status).toBe(403);
  });
  it("opens only the balance action", async () => {
    for (const action of ["book", "cancel", "link_member", "admin_client_balance", "retry_unsynced", "sync_settings"]) {
      expect((await harness({ adminRole: true }).player({ action })).status).toBe(403);
    }
  });
  it("answers disabled, without credentials or a GoBook call, when the club has GoBook off", async () => {
    const h = harness({ enabled: false, credentials: false });
    const res = await h.player();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, state: "disabled", balance: null, accounts: [] });
    expect(h.calls).toEqual([]);
  });
  it("reports an unlinked member without auto-linking", async () => {
    const h = harness({ linked: false });
    expect(await (await h.player()).json()).toMatchObject({ state: "not_linked", balance: null });
    expect(h.calls).toEqual([]);
  });
});
