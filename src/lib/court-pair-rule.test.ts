import { describe, expect, it } from "vitest";
import { courtPairBlocked } from "./court-pair-rule";

describe("court pair rule (by age)", () => {
  it("refuses two juniors together", () => {
    expect(courtPairBlocked(19, 15, 18)).toBe(true);
  });
  it("allows a junior with a senior partner, either way round", () => {
    expect(courtPairBlocked(19, 15, 19)).toBe(false);
    expect(courtPairBlocked(19, 40, 12)).toBe(false);
  });
  it("allows everything on a court with no rule, and bookings without a second member", () => {
    expect(courtPairBlocked(null, 12, 13)).toBe(false);
    expect(courtPairBlocked(19, 12, null)).toBe(false);
  });
});
