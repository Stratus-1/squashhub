import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { gatewayEnabled, resolveGatewayCreds } from "../../supabase/functions/_shared/gateway-creds";

const compiled = ts.transpile(readFileSync("supabase/functions/player-admin-inspection/index.ts", "utf8").replace(/^import .*;\s*$/gm, ""), { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const clubId = "11111111-1111-4111-8111-111111111111";
const memberId = "22222222-2222-4222-8222-222222222222";
const itemId = "33333333-3333-4333-8333-333333333333";
function bridge(club: Record<string, unknown> = {}, credentials: Record<string, unknown> = {}, options: { order?: boolean; error?: boolean; previewError?: boolean; email?: string; status?: string; secret?: boolean; accountLimit?: boolean } = {}) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "mobile_internal_secret_ok") return { data: options.secret !== false };
    if (name === "resolve_qr_short_code") return { data: { found: true, bar_enabled: true, club: { cash_enabled: club.bar_cash_enabled !== true }, menu: [{id:itemId}] } };
    if (name === "bar_order_process_status") return { data: options.order ?? false, error: options.error ? {} : null };
    if (name === "bar_account_charge_preview") return { data: [{ bar_gated: true, shop_gated: false, current_owing: 750, allowance: 1050, private_field: "excluded" }], error: options.previewError ? {} : null };
    if (name === "bar_qr_charge_guest_tab_member_session" && options.accountLimit) return { data: null, error: { code: "P0001", message: "ACCOUNT_LIMIT|27.60|27.60|0.00" } };
    return { data: null };
  });
  const from = vi.fn((table: string) => {
    const query: any = { select: () => query, eq: () => query, is: () => query, in: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: table === "club_members" ? { id: memberId, user_id: "login", status: options.status ?? "active" }
        : table === "clubs" ? { honesty_bar_enabled: true, bar_order_process_enabled: true, ...club }
        : table === "qr_short_codes" ? { code: "menu" }
        : table === "club_secrets" ? { payment_gateway_credentials: credentials }
        : table === "bar_guest_tabs" ? { id: memberId, token:"owned-tab-token", status:"open" } : null }) };
    return query;
  });
  let handler: ((r: Request) => Promise<Response>) | undefined;
  const fetchPayment = vi.fn().mockResolvedValue(new Response(JSON.stringify({ sale_id:itemId,redirect_url:"https://payments.example.test" })));
  new Function("Deno", "createClient", "gatewayEnabled", "resolveGatewayCreds", "fetch", compiled)(
    { env: { get: () => "runtime" }, serve: (h: typeof handler) => { handler = h; } },
    () => ({ rpc, from, auth: { admin: { getUserById: async () => ({ data: { user: { email: options.email ?? "member@example.test" } } }) } } }), gatewayEnabled, resolveGatewayCreds, fetchPayment);
  const send = async (action = "player_bar_data", extra: Record<string,unknown> = {}) => {
    if (!handler) throw new Error("No handler");
    return handler(new Request("https://bridge.example.test", { method: "POST", headers: { "x-squashhub-internal-secret": "s".repeat(32) }, body: JSON.stringify({ action, clubId, memberId, email: "member@example.test",...extra }) }));
  };
  return { send, rpc, from, fetchPayment };
}
describe("Player Bar settings parity", () => {
  it.each([true, false, null, undefined])("returns both cash flags from the configured club value %s, not the menu projection", async (configured) => {
    const b = bridge({ bar_cash_enabled: configured });
    const response = await b.send();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.cashEnabled).toBe(configured === true);
    expect(data.club.cash_enabled).toBe(configured === true);
    expect(data.menu).toEqual([{ id: itemId }]);
    expect(b.fetchPayment).not.toHaveBeenCalled();
  });
  it.each([false, null, undefined])("still refuses cash settlement when the club value is %s", async (configured) => {
    const b = bridge({ bar_cash_enabled: configured });
    const response = await b.send("player_bar_settle_tab", { tabId: memberId, method: "cash" });
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Cash payments are not enabled at this club");
    expect(b.rpc.mock.calls.some(([name]) => name === "settle_bar_guest_tab")).toBe(false);
    expect(b.fetchPayment).not.toHaveBeenCalled();
  });
  it("insufficient funds retain the server refusal and never retry or report settlement", async () => {
    const b = bridge({}, {}, { accountLimit: true });
    const response = await b.send("player_bar_settle_tab", { tabId: memberId, method: "member_account" });
    expect(response.status).toBe(400);
    expect((await response.json()).ok).toBeUndefined();
    expect(b.rpc.mock.calls.filter(([name]) => name === "bar_qr_charge_guest_tab_member_session")).toHaveLength(1);
    expect(b.fetchPayment).not.toHaveBeenCalled();
  });
  it.each([false,true])("PayFast fallback delegates %s tab-mode checkout to existing processor", async (tab) => {
    const b = bridge({payment_gateway:"paynow",payment_gateways:["payfast"]},{__gateways:{payfast:{merchant_id:"id",merchant_key:"key"}}});
    const response = await b.send("player_bar_online_checkout",tab ? {tabId:memberId} : {lines:[{bar_item_id:itemId,quantity:1}]});
    expect(response.status).toBe(200);
    expect((await response.json()).saleId).toBe(itemId);
    expect(b.fetchPayment).toHaveBeenCalledTimes(1);
    const body = JSON.parse(b.fetchPayment.mock.calls[0][1].body);
    expect(tab ? body.tab_id : body.operator_member_id).toBe(memberId);
  });
  it.each([false,true])("unsupported gateway blocks %s tab-mode checkout before payment", async (tab) => {
    const b = bridge({payment_gateway:"paynow",payment_gateways:["yoco"]},{secret_key:"key"});
    expect((await b.send("player_bar_online_checkout",tab ? {tabId:memberId} : {lines:[{bar_item_id:itemId,quantity:1}]})).status).toBe(403);
    expect(b.fetchPayment).not.toHaveBeenCalled();
  });
  it.each([false, true])("uses authoritative order status %s rather than the raw switch", async (order) => {
    const b = bridge({}, {}, { order });
    expect((await (await b.send()).json()).orderProcessEnabled).toBe(order);
    expect(b.rpc).toHaveBeenCalledWith("bar_order_process_status", { _club_id: clubId });
  });
  it("fails closed on unreadable order status", async () => expect((await bridge({}, {}, { error: true }).send()).status).toBe(503));
  it.each([
    ["stitch", [], { client_id: "id", client_secret: "secret" }, true],
    ["yoco", [], { secret_key: "key" }, true],
    ["payfast", [], { merchant_id: "id", merchant_key: "key" }, true],
    ["paynow", ["payfast"], { __gateways: { payfast: { merchant_id: "id", merchant_key: "key" } } }, true],
    ["paynow", ["yoco"], { __gateways: { yoco: { secret_key: "key" } } }, false],
    ["stitch", ["payfast"], { __gateways: { payfast: { merchant_id: "id", merchant_key: "key" } } }, false],
    ["yoco", [], {}, false], ["stitch", [], { client_id: "id" }, false], ["payfast", [], { merchant_id: "id" }, false],
  ])("matches downstream selection/setup for %s %j", async (primary, additional, creds, enabled) => {
    const b = bridge({ payment_gateway: primary, payment_gateways: additional }, creds as Record<string, unknown>);
    const data = await (await b.send()).json();
    expect(data.onlinePaymentEnabled).toBe(enabled);
    expect(data.club.pay_online_enabled).toBe(enabled);
    if (!enabled) expect((await b.send("player_bar_online_checkout")).status).toBe(403);
  });
  it("preserves the online-payment switch", async () => {
    const b = bridge({ payment_gateway: "yoco", bar_pay_online_enabled: false }, { secret_key: "key" });
    expect((await (await b.send()).json()).onlinePaymentEnabled).toBe(false);
    expect((await b.send("player_bar_online_checkout")).status).toBe(403);
  });
  it("returns only this verified member's four preview fields", async () => {
    const b = bridge();
    expect((await (await b.send()).json()).accountChargePreview).toEqual({ bar_gated: true, shop_gated: false, current_owing: 750, allowance: 1050 });
    expect(b.rpc).toHaveBeenCalledWith("bar_account_charge_preview", { _club_member_id: memberId, _sync_secret: "s".repeat(32) });
  });
  it("keeps preview errors advisory", async () => expect((await (await bridge({}, {}, { previewError: true }).send()).json()).accountChargePreview).toBeNull());
  it.each([{ email: "other@example.test" }, { status: "suspended" }, { secret: false }])("rejects unverified identity %j before preview", async (options) => {
    const b = bridge({}, {}, options);
    expect((await b.send()).status).toBe(options.secret === false ? 401 : 403);
    expect(b.rpc.mock.calls.some(([name]) => name === "bar_account_charge_preview")).toBe(false);
  });
});