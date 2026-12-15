// Trusted Firebase Player API path for functions that otherwise take a web login.
// The API proves itself with the shared internal secret (checked by the existing
// mobile_internal_secret_ok RPC) and names the exact active member plus that
// member's verified login email. A supplied secret that fails is refused outright:
// it never falls back to the web login path.

export const PLAYER_SECRET_HEADER = "x-squashhub-internal-secret";

/** Keys the Player API may never send: the GoBook account always comes from the saved member link. */
export const PLAYER_FORBIDDEN_KEYS = [
  "gobook_client_id", "gobookClientId", "client_id", "clientId", "gobook_client_name", "username", "password",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PlayerRequestShape =
  | { ok: true; clubId: string; memberId: string; email: string }
  | { ok: false; status: number; error: string };

/** Pure shape check of a Player API request body. */
export function playerRequestShape(payload: unknown): PlayerRequestShape {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  for (const key of PLAYER_FORBIDDEN_KEYS) {
    if (p[key] !== undefined && p[key] !== null) return { ok: false, status: 400, error: `${key} is not accepted` };
  }
  const clubId = typeof p.club_id === "string" ? p.club_id : "";
  const memberId = typeof p.club_member_id === "string" ? p.club_member_id : "";
  if (!UUID.test(clubId) || !UUID.test(memberId)) {
    return { ok: false, status: 400, error: "club_id and club_member_id are required" };
  }
  const email = typeof p.email === "string" ? p.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !email.includes("@")) return { ok: false, status: 400, error: "email is required" };
  return { ok: true, clubId, memberId, email };
}

export type PlayerIdentity =
  | { ok: true; userId: string; clubId: string; memberId: string }
  | { ok: false; status: number; error: string };

/** Verifies the secret, the exact active club member and the member's login email. */
// deno-lint-ignore no-explicit-any
export async function verifyPlayerRequest(admin: any, secret: string, payload: unknown): Promise<PlayerIdentity> {
  if (secret.length < 32) return { ok: false, status: 401, error: "Unauthorized" };
  const { data: secretOk } = await admin.rpc("mobile_internal_secret_ok", { p_sync_secret: secret });
  if (secretOk !== true) return { ok: false, status: 401, error: "Unauthorized" };
  const shape = playerRequestShape(payload);
  if ("error" in shape) return { ok: false, status: shape.status, error: shape.error };
  const { data: member } = await admin.from("club_members").select("id, user_id")
    .eq("id", shape.memberId).eq("club_id", shape.clubId).eq("status", "active").maybeSingle();
  if (!member) return { ok: false, status: 403, error: "Member is not active at this club" };
  if (!member.user_id) return { ok: false, status: 403, error: "Member has no linked login" };
  const { data: authUser } = await admin.auth.admin.getUserById(member.user_id);
  const loginEmail = String(authUser?.user?.email ?? "").toLowerCase();
  if (!loginEmail || loginEmail !== shape.email) {
    return { ok: false, status: 403, error: "Email does not match this member's login" };
  }
  return { ok: true, userId: member.user_id, clubId: shape.clubId, memberId: shape.memberId };
}
