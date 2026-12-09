import { describe, expect, it } from "vitest";
import { arrivalPenaltyApplies } from "@/lib/booking-arrival";

describe("arrival check: when the no-show penalty applies", () => {
  it("peak only: charged in peak time, not outside it", () => {
    expect(arrivalPenaltyApplies("peak", true, true, 50)).toBe(true);
    expect(arrivalPenaltyApplies("peak", true, false, 50)).toBe(false);
  });
  it("any time: charged in and outside peak time", () => {
    expect(arrivalPenaltyApplies("any", true, true, 50)).toBe(true);
    expect(arrivalPenaltyApplies("any", true, false, 50)).toBe(true);
  });
  it("no penalty: never charged", () => {
    expect(arrivalPenaltyApplies("none", true, true, 50)).toBe(false);
  });
  it("depends on the penalty settings: switched off or amount 0 charges nothing", () => {
    expect(arrivalPenaltyApplies("any", false, true, 50)).toBe(false);
    expect(arrivalPenaltyApplies("any", true, true, 0)).toBe(false);
  });
  it("clubs that never chose keep the existing peak-only behaviour", () => {
    expect(arrivalPenaltyApplies(undefined, true, false, 50)).toBe(false);
    expect(arrivalPenaltyApplies(undefined, true, true, 50)).toBe(true);
  });
});
