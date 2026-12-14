import { describe, expect, it } from "vitest";
import { canChangeBookingOpponent } from "@/lib/bookings/booking-opponent";

const now = Date.parse("2026-12-14T07:00:00+02:00");
const base = {
  isSquashHub: true,
  isBooker: true,
  canManageOthers: false,
  isProtected: false,
  isChallenge: false,
  hasGuest: false,
  endMs: Date.parse("2026-12-14T11:00:00+02:00"),
  nowMs: now,
};

describe("changing the opponent on a SquashHub booking", () => {
  it("lets the member who made the booking change his opponent without cancelling", () => {
    expect(canChangeBookingOpponent(base)).toBe(true);
  });

  it("refuses another ordinary member, but allows someone who may change other members' bookings", () => {
    expect(canChangeBookingOpponent({ ...base, isBooker: false })).toBe(false);
    expect(canChangeBookingOpponent({ ...base, isBooker: false, canManageOthers: true })).toBe(true);
  });

  it("is not offered on GoBook bookings, events, tournament games, challenges or visitor bookings", () => {
    expect(canChangeBookingOpponent({ ...base, isSquashHub: false })).toBe(false);
    expect(canChangeBookingOpponent({ ...base, isProtected: true })).toBe(false);
    expect(canChangeBookingOpponent({ ...base, isChallenge: true })).toBe(false);
    expect(canChangeBookingOpponent({ ...base, hasGuest: true })).toBe(false);
  });

  it("is not offered once the booking has ended", () => {
    expect(canChangeBookingOpponent({ ...base, endMs: now - 1 })).toBe(false);
  });
});
