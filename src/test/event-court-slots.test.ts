import { describe, expect, it } from "vitest";
import { buildTimeSlots, courtSlots, includedCourtSlots } from "@/lib/bookings/court-slots";

describe("event court slots", () => {
  it("uses the configured 45-minute grid, including the last slot's end", () => {
    const slots = courtSlots({ booking_slot_minutes: 45, booking_open_time: "07:15:00", booking_last_slot_time: "19:15:00" });
    expect(slots[0]).toEqual({ start: "07:15", end: "08:00" });
    expect(slots.at(-1)).toEqual({ start: "19:15", end: "20:00" });
    expect(slots.map(s => s.start)).toEqual(buildTimeSlots(45, "07:15", "19:15"));
  });
  it("shows each included slot with both times", () => {
    const slots = courtSlots({ booking_slot_minutes: 40, booking_open_time: "07:00", booking_last_slot_time: "20:20" });
    expect(includedCourtSlots(slots, "18:20", "19:40")).toEqual([
      { start: "18:20", end: "19:00" }, { start: "19:00", end: "19:40" },
    ]);
  });
  it("rejects partial slots and reversed or empty ranges", () => {
    const slots = courtSlots({ booking_slot_minutes: 60 });
    expect(includedCourtSlots(slots, "18:30", "19:00")).toEqual([]);
    expect(includedCourtSlots(slots, "18:00", "19:30")).toEqual([]);
    expect(includedCourtSlots(slots, "19:00", "18:00")).toEqual([]);
    expect(includedCourtSlots(slots, "18:00", "18:00")).toEqual([]);
  });
  it("keeps existing grid defaults", () => {
    expect(buildTimeSlots(30)[0]).toBe("05:00");
    expect(buildTimeSlots(40)[0]).toBe("07:00");
    expect(buildTimeSlots(60).at(-1)).toBe("21:00");
  });
});