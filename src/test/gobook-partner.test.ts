import { describe, expect, it } from "vitest";
import { canSetGobookPartner, gobookPartnerCandidates } from "@/lib/bookings/gobook-partner";

const now = Date.parse("2026-12-11T08:00:00+02:00");
const base = {
  isGobook: true,
  isBooker: true,
  canManageOthers: false,
  isProtected: false,
  endMs: Date.parse("2026-12-11T18:00:00+02:00"),
  nowMs: now,
};

describe("adding a partner to a GoBook booking", () => {
  it("lets the player who made the booking add his partner", () => {
    expect(canSetGobookPartner(base)).toBe(true);
  });

  it("refuses another ordinary member", () => {
    expect(canSetGobookPartner({ ...base, isBooker: false })).toBe(false);
  });

  it("lets someone with permission to change other members' bookings do it", () => {
    expect(canSetGobookPartner({ ...base, isBooker: false, canManageOthers: true })).toBe(true);
  });

  it("is not offered once the booking has ended, on tournament games, or on SquashHub bookings", () => {
    expect(canSetGobookPartner({ ...base, endMs: now - 1 })).toBe(false);
    expect(canSetGobookPartner({ ...base, isProtected: true })).toBe(false);
    expect(canSetGobookPartner({ ...base, isGobook: false })).toBe(false);
  });

  it("never offers the booker as his own partner", () => {
    const list = gobookPartnerCandidates([{ memberId: "brett" }, { memberId: "gerhard" }], "brett");
    expect(list).toEqual([{ memberId: "gerhard" }]);
  });
});
