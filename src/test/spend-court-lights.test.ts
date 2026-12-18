import { describe, expect, it } from "vitest";
import { spendIncludesCourtLights } from "@/components/dashboard/AvailableToSpendCard";

describe("spending includes court lights", () => {
  const club = { lights_integration_enabled: true, light_fee_per_hour: 40, uses_gobook: false, external_booking_provider: null };
  it("includes paid SquashHub court lights", () => {
    expect(spendIncludesCourtLights(club)).toBe(true);
  });
  it("excludes GoBook bookings", () => {
    expect(spendIncludesCourtLights({ ...club, uses_gobook: true })).toBe(false);
    expect(spendIncludesCourtLights({ ...club, external_booking_provider: "gobook" })).toBe(false);
  });
  it("excludes clubs with no light fee", () => {
    expect(spendIncludesCourtLights({ ...club, light_fee_per_hour: 0 })).toBe(false);
  });
  it("excludes clubs without SquashHub lighting", () => {
    expect(spendIncludesCourtLights({ ...club, lights_integration_enabled: false })).toBe(false);
    expect(spendIncludesCourtLights(null)).toBe(false);
  });
});