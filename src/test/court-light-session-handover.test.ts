import { describe, expect, it } from "vitest";
import { endedBookingCloseAt, lightSessionHandover } from "../../supabase/functions/court-lights/session-handover";

const previous = { id: "previous", date: "2026-12-10", start_time: "16:30:00", end_time: "17:15:00" };
const current = { id: "current", date: "2026-12-10", start_time: "18:00:00", end_time: "18:45:00" };
const base = {
  existingBookingId: previous.id,
  activeBooking: current,
  existingBooking: previous,
  today: "2026-12-10",
  timeNow: "18:04",
  now: new Date("2026-12-10T16:04:00.000Z"),
};

describe("court light session handover", () => {
  it("closes the previous booking at 17:15, not when the delayed sweep runs", () => {
    expect(lightSessionHandover(base)?.closeAt.toISOString()).toBe("2026-12-10T15:15:00.000Z");
  });

  it("keeps the current booking's own session active", () => {
    expect(lightSessionHandover({ ...base, existingBookingId: current.id })).toBeNull();
  });

  it("does not close an overlapping booking that is still in progress", () => {
    expect(lightSessionHandover({ ...base, timeNow: "17:00", activeBooking: { ...current, start_time: "16:45:00" } })).toBeNull();
  });

  it("closes a missing old booking at the sweep time", () => {
    expect(lightSessionHandover({ ...base, existingBooking: null })?.closeAt).toEqual(base.now);
  });

  it("does nothing when no booking currently owns the court", () => {
    expect(lightSessionHandover({ ...base, activeBooking: null })).toBeNull();
  });

  it("uses the scheduled end for an ordinary delayed switch-off too", () => {
    expect(endedBookingCloseAt(previous, base.today, base.timeNow, base.now)?.toISOString()).toBe("2026-12-10T15:15:00.000Z");
    expect(endedBookingCloseAt(current, base.today, base.timeNow, base.now)).toBeNull();
  });
});
