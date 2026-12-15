import { describe, expect, it, vi } from "vitest";
import { bookingInProgress, manualLightCharge, manualLightPayer, manualSwitchOnRefusal, mayEndSession } from "../../supabase/functions/court-lights/manual-lights";

const ok = { isAdmin: true, payerMemberId: "admin-member", payerActive: true, bookingInProgress: true, courtAlreadyLit: false };

describe("manual court lights", () => {
  function payerClient(data: unknown, error: unknown = null) {
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data, error }) };
    return { client: { from: vi.fn().mockReturnValue(query) }, query };
  }
  it("reads the selected admin's own club account using real member ordering fields", async () => {
    const payer = { id: "admin-member", status: "active" };
    const { client, query } = payerClient([payer]);
    expect(await manualLightPayer(client, "admin-user", "club", "admin-member")).toEqual({ payer, error: null });
    expect(client.from).toHaveBeenCalledWith("club_members");
    expect(query.eq.mock.calls).toEqual([["user_id", "admin-user"], ["club_id", "club"], ["id", "admin-member"]]);
    expect(query.order.mock.calls).toEqual([["joined_at"], ["id"]]);
    expect(query.limit).toHaveBeenCalledWith(1);
    expect(manualSwitchOnRefusal({ ...ok, payerMemberId: payer.id, payerActive: payer.status === "active" })).toBeNull();
  });
  it("keeps lookup failures distinct from a genuinely missing member", async () => {
    const error = { code: "42703" };
    const failed = payerClient(null, error);
    expect(await manualLightPayer(failed.client, "admin-user", "club")).toEqual({ payer: null, error });
    const missing = payerClient([]);
    expect(await manualLightPayer(missing.client, "admin-user", "club")).toEqual({ payer: null, error: null });
  });
  it("never reads an unscoped member account when the court has no club", async () => {
    const { client } = payerClient([]);
    expect(await manualLightPayer(client, "admin-user", undefined)).toEqual({ payer: null, error: null });
    expect(client.from).not.toHaveBeenCalled();
  });
  it("lets an admin with a member account switch on during the booking", () => {
    expect(manualSwitchOnRefusal(ok)).toBeNull();
  });
  it("refuses a non-admin", () => {
    expect(manualSwitchOnRefusal({ ...ok, isAdmin: false })?.status).toBe(403);
  });
  it("refuses an admin with no member account to charge", () => {
    expect(manualSwitchOnRefusal({ ...ok, payerMemberId: null })?.status).toBe(403);
    expect(manualSwitchOnRefusal({ ...ok, payerActive: false })?.status).toBe(403);
  });
  it("refuses outside the booking and when the court is already lit", () => {
    expect(manualSwitchOnRefusal({ ...ok, bookingInProgress: false })?.status).toBe(409);
    expect(manualSwitchOnRefusal({ ...ok, courtAlreadyLit: true })?.status).toBe(409);
  });
  it("charges the whole fee to the admin who switched on", () => {
    const charge = manualLightCharge(
      { user_id: "admin-user", club_id: "club", booking_id: "booking", manual_by_member_id: "admin-member" },
      10, 30, "Court 1", "2026-12-10T12:00:00Z",
    );
    expect(charge).toMatchObject({ user_id: "admin-user", club_member_id: "admin-member", amount: 10, type: "credit", reference: "booking" });
  });
  it("lets an admin switch off anyone's lights but not move them", () => {
    expect(mayEndSession("player", "player", false, "transfer")).toBe(true);
    expect(mayEndSession("player", "admin", true, "terminate")).toBe(true);
    expect(mayEndSession("player", "admin", true, "transfer")).toBe(false);
    expect(mayEndSession("player", "other", false, "terminate")).toBe(false);
  });
  it("knows when a booking is in progress", () => {
    const b = { date: "2026-12-10", start_time: "18:00:00", end_time: "18:45:00" };
    expect(bookingInProgress(b, "2026-12-10", "18:20")).toBe(true);
    expect(bookingInProgress(b, "2026-12-10", "18:45")).toBe(false);
    expect(bookingInProgress(b, "2026-12-11", "18:20")).toBe(false);
  });
});
