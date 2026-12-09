import { describe, expect, it } from "vitest";
import { lightFeeFromInput } from "@/components/club-admin/LightsArrivalCard";

describe("hourly light fee entered in Court booking rules", () => {
  it("keeps the amount typed, e.g. R20 per hour", () => {
    expect(lightFeeFromInput("20")).toBe(20);
    expect(lightFeeFromInput("22,50")).toBe(22.5);
  });
  it("treats blank, negative or junk as no fee", () => {
    expect(lightFeeFromInput("")).toBe(0);
    expect(lightFeeFromInput("-5")).toBe(0);
    expect(lightFeeFromInput("abc")).toBe(0);
  });
});
