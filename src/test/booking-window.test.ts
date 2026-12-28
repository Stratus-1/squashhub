import { describe, expect, it } from "vitest";
import { bookingDaysAhead, bookingOpensOn, isWithinBookingWindow } from "@/lib/bookings/booking-window";

describe("booking days ahead", () => {
  it("defaults to 7 days when the club has not set it", () => {
    expect(bookingDaysAhead(null)).toBe(7);
    expect(bookingDaysAhead({})).toBe(7);
  });
  it("uses the club's own number, e.g. 8", () => {
    expect(bookingDaysAhead({ booking_days_ahead: 8 })).toBe(8);
  });
  it("keeps the number between 1 and 60", () => {
    expect(bookingDaysAhead({ booking_days_ahead: 0 })).toBe(1);
    expect(bookingDaysAhead({ booking_days_ahead: 500 })).toBe(60);
  });
  it("with 8 days, the 8th day (today + 7) is open and the 9th is not", () => {
    const today = new Date(2026, 11, 10, 21, 15);
    expect(isWithinBookingWindow(new Date(2026, 11, 17), today, 8)).toBe(true);
    expect(isWithinBookingWindow(new Date(2026, 11, 18), today, 8)).toBe(false);
    expect(isWithinBookingWindow(new Date(2026, 11, 17), today, 7)).toBe(false);
  });
  it("says when a later day opens, on the same limit as the days on the page", () => {
    const today = new Date(2026, 11, 10, 21, 15);
    expect(bookingOpensOn(new Date(2026, 11, 17), today, 8)).toBeNull();
    expect(bookingOpensOn(new Date(2026, 11, 18), today, 8)).toEqual(new Date(2026, 11, 11));
    expect(bookingOpensOn(new Date(2027, 1, 20), today, 8)).toEqual(new Date(2027, 1, 13));
    expect(bookingOpensOn(today, today, 1)).toBeNull();
    expect(bookingOpensOn(new Date(2026, 11, 1), today, 8)).toBeNull(); // over, and refused elsewhere
  });
});
