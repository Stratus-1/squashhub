import { describe, expect, it } from "vitest";
import { closedDayReason, counterBookingDates, openCourtSlots } from "@/lib/bookings/counter-bookings";

describe("court bookings at the counter", () => {
  it("offers today plus the club's booking window and nothing further", () => {
    expect(counterBookingDates("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(counterBookingDates("2026-12-30", 0)).toEqual(["2026-12-30"]);
    expect(counterBookingDates("", 7)).toEqual([]);
  });

  it("shows only slots the member may book, and hides fully closed courts", () => {
    const day = {
      courtNames: { "1": "Court 1", "2": "Glass court" },
      courts: [
        { courtId: 1, slots: [{ startTime: "17:00", available: false, reason: "Court already booked" }, { startTime: "17:45", available: true }] },
        { courtId: 2, slots: [{ startTime: "17:00", available: false, reason: "Peak limit reached" }] },
      ],
    };
    expect(openCourtSlots(day)).toEqual([{ courtId: 1, name: "Court 1", times: ["17:45"] }]);
  });

  it("explains a member rule that closes the day, not ordinary taken slots", () => {
    const taken = { courts: [{ courtId: 1, slots: [{ startTime: "17:00", available: false, reason: "Court already booked" }] }] };
    const limit = { courts: [{ courtId: 1, slots: [{ startTime: "17:00", available: false, reason: "Daily limit reached" }] }] };
    expect(closedDayReason(taken)).toBeNull();
    expect(closedDayReason(limit)).toBe("Daily limit reached");
  });
});
