import { describe, expect, it } from "vitest";
import { bookForCandidates, bookingLimitsApply, resolveBookingParty } from "@/lib/bookings/book-for";

const member = { id: "m2", memberId: "m2", userId: "u2", name: "Member Two" };

describe("booking a court for another member", () => {
  it("puts the member booked for on the booking, not the person booking", () => {
    expect(resolveBookingParty({ bookFor: member, activeMemberId: "m1", userId: "u1" })).toEqual({
      memberId: "m2", userId: "u2", bookedByMemberId: "m1", onBehalf: true,
    });
  });
  it("is an ordinary own booking when nobody else is chosen", () => {
    expect(resolveBookingParty({ bookFor: null, activeMemberId: "m1", userId: "u1" })).toEqual({
      memberId: "m1", userId: "u1", bookedByMemberId: null, onBehalf: false,
    });
  });
  it("keeps a member without a login as the booking member", () => {
    expect(resolveBookingParty({ bookFor: { ...member, userId: null }, activeMemberId: "m1", userId: "u1" }).userId).toBeNull();
  });
  it("applies the member's own limits even when the booker has unlimited bookings", () => {
    expect(bookingLimitsApply({ onBehalf: true, limitsBypassed: true, offPeakBypass: true, isPeak: false })).toBe(true);
    expect(bookingLimitsApply({ onBehalf: false, limitsBypassed: true, offPeakBypass: false, isPeak: true })).toBe(false);
    expect(bookingLimitsApply({ onBehalf: false, limitsBypassed: false, offPeakBypass: true, isPeak: true })).toBe(true);
  });
  it("never offers the person booking as the member to book for", () => {
    expect(bookForCandidates([member, { ...member, id: "m1", memberId: "m1" }], "m1").map((p) => p.memberId)).toEqual(["m2"]);
  });
});
