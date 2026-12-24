import { describe, expect, it } from "vitest";
import { hourlyLightFeeFromSlot, isSlotInProgress, lightFeePerSlot } from "@/lib/bookings/light-fee-display";

describe("light fee per club slot", () => {
  it("shows Uitsig's R40 hourly temporary rate as R30 for a 45-minute slot", () => {
    expect(lightFeePerSlot(40, 45)).toBe(30);
  });

  it("shows the existing R42 hourly standard as R31.50 for 45 minutes", () => {
    expect(lightFeePerSlot(42, 45)).toBe(31.5);
  });

  it("converts a R30 per-45-minute setup entry back to R40 hourly without changing charging maths", () => {
    expect(hourlyLightFeeFromSlot(30, 45)).toBe(40);
  });

  it("uses each club's own slot length", () => {
    expect(lightFeePerSlot(42, 30)).toBe(21);
    expect(lightFeePerSlot(42, 60)).toBe(42);
    expect(hourlyLightFeeFromSlot(30, 30)).toBe(60);
    expect(hourlyLightFeeFromSlot(30, 60)).toBe(30);
  });
});

describe("started-slot light-fee presentation", () => {
  const now = new Date("2026-12-24T10:15:00+02:00");

  it("marks a slot only after it starts and before it ends", () => {
    expect(isSlotInProgress("2026-12-24", "10:00", 45, now)).toBe(true);
    expect(isSlotInProgress("2026-12-24", "10:15", 45, now)).toBe(false);
    expect(isSlotInProgress("2026-12-24", "09:30", 45, now)).toBe(false);
  });

  it("does not mark a future day or an invalid slot", () => {
    expect(isSlotInProgress("2026-12-25", "10:00", 45, now)).toBe(false);
    expect(isSlotInProgress("not-a-date", "10:00", 45, now)).toBe(false);
    expect(isSlotInProgress("2026-12-24", "10:00", 0, now)).toBe(false);
  });
});
