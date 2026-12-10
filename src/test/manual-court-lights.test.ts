import { describe, expect, it } from "vitest";
import { bookingInProgress, manualLightCharge, manualSwitchOnRefusal, mayEndSession } from "../../supabase/functions/court-lights/manual-lights";

const ok = { isAdmin: true, payerMemberId: "admin-member", payerActive: true, bookingInProgress: true, courtAlreadyLit: false };

describe("manual court lights", () => {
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
