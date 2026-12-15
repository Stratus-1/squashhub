import { describe, expect, it } from "vitest";
import { playerRequestShape, verifyPlayerRequest } from "../../supabase/functions/_shared/player-api-auth";

const CLUB = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const SECRET = "s".repeat(40);
const body = { action: "my_balance", club_id: CLUB, club_member_id: MEMBER, email: "Player@Example.com " };

function fakeAdmin(opts: { secretOk?: boolean; member?: any; loginEmail?: string | null }) {
  const filters: Record<string, unknown> = {};
  const q: any = { select: () => q, eq: (k: string, v: unknown) => { filters[k] = v; return q; }, maybeSingle: async () => ({ data: opts.member ?? null }) };
  return {
    filters,
    rpc: async (name: string, args: any) => ({ data: name === "mobile_internal_secret_ok" && args.p_sync_secret === SECRET && opts.secretOk !== false }),
    from: () => q,
    auth: { admin: { getUserById: async () => ({ data: { user: opts.loginEmail ? { email: opts.loginEmail } : null } }) } },
  };
}

describe("Player API request for GoBook Lights", () => {
  it("refuses any client-supplied GoBook account or credentials", () => {
    for (const key of ["gobook_client_id", "client_id", "clientId", "username", "password"]) {
      expect(playerRequestShape({ ...body, [key]: 123 })).toMatchObject({ ok: false, status: 400 });
    }
  });
  it("requires club, member and email", () => {
    expect(playerRequestShape({ ...body, club_id: "x" })).toMatchObject({ ok: false, status: 400 });
    expect(playerRequestShape({ ...body, email: "" })).toMatchObject({ ok: false, status: 400 });
    expect(playerRequestShape(body)).toEqual({ ok: true, clubId: CLUB, memberId: MEMBER, email: "player@example.com" });
  });
  it("refuses a short or wrong secret before anything else", async () => {
    expect(await verifyPlayerRequest(fakeAdmin({}), "short", body)).toMatchObject({ ok: false, status: 401 });
    expect(await verifyPlayerRequest(fakeAdmin({}), "x".repeat(40), body)).toMatchObject({ ok: false, status: 401 });
  });
  it("binds to the exact active member of the club", async () => {
    const admin = fakeAdmin({ member: null });
    expect(await verifyPlayerRequest(admin, SECRET, body)).toMatchObject({ ok: false, status: 403 });
    expect(admin.filters).toEqual({ id: MEMBER, club_id: CLUB, status: "active" });
  });
  it("refuses a member without a login or with another login email", async () => {
    expect(await verifyPlayerRequest(fakeAdmin({ member: { id: MEMBER, user_id: null } }), SECRET, body)).toMatchObject({ ok: false, status: 403 });
    expect(await verifyPlayerRequest(fakeAdmin({ member: { id: MEMBER, user_id: USER }, loginEmail: "other@example.com" }), SECRET, body)).toMatchObject({ ok: false, status: 403 });
  });
  it("accepts the member whose login email matches", async () => {
    expect(await verifyPlayerRequest(fakeAdmin({ member: { id: MEMBER, user_id: USER }, loginEmail: "player@example.com" }), SECRET, body))
      .toEqual({ ok: true, userId: USER, clubId: CLUB, memberId: MEMBER });
  });
});
