import { describe, expect, it } from "vitest";
import { eventAlreadyHoldsSlot, eventCourtIsReleased } from "@/lib/events/event-court-rebooking";

const event = "307d11f7-d778-4051-95f1-9599cc631ec6";
const row = { court_id: 27, date: "2026-12-18", start_time: "16:30:00", end_time: "18:00:00" };
const held = { ...row, event_id: event, status: "active" };

// Reported 11 Dec 2026: saving MisFits Doubles unchanged said "No court
// bookings could be made" because the event clashed with its own bookings.
describe("saving an event that already holds its courts", () => {
  it("keeps a released court free on that date only when editing the series", () => {
    const dates = [{ instance_date: "2026-12-24", released_court_ids: [13] }];
    expect(eventCourtIsReleased(dates, "2026-12-24", 13)).toBe(true);
    expect(eventCourtIsReleased(dates, "2026-12-24", 12)).toBe(false);
    expect(eventCourtIsReleased(dates, "2026-12-31", 13)).toBe(false);
    expect(eventCourtIsReleased([{ instance_date: "2026-12-24" }], "2026-12-24", 13)).toBe(false);
  });
  it("does not treat the event's own active booking as a clash", () => {
    expect(eventAlreadyHoldsSlot([held], row, event)).toBe(true);
    expect(eventAlreadyHoldsSlot([{ ...held, start_time: "16:30", end_time: "18:00" }], row, event)).toBe(true);
  });

  it("still reports another booking, a cancelled one or a different time", () => {
    expect(eventAlreadyHoldsSlot([{ ...held, event_id: null }], row, event)).toBe(false);
    expect(eventAlreadyHoldsSlot([{ ...held, event_id: "other" }], row, event)).toBe(false);
    expect(eventAlreadyHoldsSlot([{ ...held, status: "cancelled" }], row, event)).toBe(false);
    expect(eventAlreadyHoldsSlot([{ ...held, end_time: "17:15:00" }], row, event)).toBe(false);
    expect(eventAlreadyHoldsSlot([{ ...held, court_id: 35 }], row, event)).toBe(false);
  });
});
