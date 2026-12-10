import { describe, expect, it, vi } from "vitest";
import { canOperateLegacyCourt } from "../../supabase/functions/device-control/legacy-permission";

function client(isAdmin: boolean, member: boolean, error: unknown = null) {
  const query: any = { select: vi.fn(() => query), eq: vi.fn(() => query), maybeSingle: vi.fn(async () => ({ data: member ? { id: "member" } : null, error: null })) };
  return { rpc: vi.fn(async () => ({ data: isAdmin, error })), from: vi.fn(() => query), query };
}
describe("legacy court relay authority", () => {
  it("allows the server-recognized Super Admin without a local membership", async () => {
    const admin = client(true, false);
    expect(await canOperateLegacyCourt(admin, "user", "uitsig")).toBe(true);
    expect(admin.rpc).toHaveBeenCalledWith("is_club_admin", { _user_id: "user", _club_id: "uitsig" });
    expect(admin.from).not.toHaveBeenCalled();
  });
  it("retains access for a member of this club", async () => {
    const admin = client(false, true);
    expect(await canOperateLegacyCourt(admin, "user", "uitsig")).toBe(true);
    expect(admin.query.eq).toHaveBeenCalledWith("club_id", "uitsig");
    expect(admin.query.eq).toHaveBeenCalledWith("user_id", "user");
  });
  it("refuses someone without club authority or club membership", async () => {
    expect(await canOperateLegacyCourt(client(false, false), "other", "uitsig")).toBe(false);
  });
  it("fails closed when the authority check fails", async () => {
    await expect(canOperateLegacyCourt(client(false, true, new Error("unavailable")), "user", "uitsig")).rejects.toThrow("unavailable");
  });
});