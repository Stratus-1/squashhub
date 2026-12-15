import { describe, expect, it } from "vitest";
import { hourlyLightFeeFromSlot, lightFeePerSlot } from "@/lib/bookings/light-fee-display";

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
