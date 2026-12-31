import { describe, it, expect } from "vitest";
import { reservedSlotTap } from "@/lib/bookings/court-day";

// Owner rule (30 Dec 2026): tapping a free tournament slot on Courts always asks which game it is for.
const free = { source: "club_event", status: "active", start_time: "18:00:00", end_time: "18:35:00", external_booker_name: "Club Championships — 2027 Club Champs",
  external_id: "sbs:plan-1:player-block:2027-01-12:13:18:00:00:35" };
const timedHold = { ...free, external_id: "sbs:plan-1:stage-1:2027-01-12:13:18:00:00" };

describe("tap on a reserved tournament slot", () => {
  it("asks which game, even when the member has only one unbooked game", () => {
    expect(reservedSlotTap(free, 1)).toBe("choose");
    expect(reservedSlotTap(free, 3)).toBe("choose");
  });
  it("shows the slot's details when the member has no unbooked game", () => {
    expect(reservedSlotTap(free, 0)).toBe("details");
  });
  it("leaves other reserved slots as they were", () => {
    expect(reservedSlotTap(timedHold, 1)).toBe("direct");
    expect(reservedSlotTap(timedHold, 2)).toBe("choose");
  });
});
