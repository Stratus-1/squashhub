import { describe, expect, it } from "vitest";
import { courtPairBlocked } from "./court-pair-rule";

describe("court pair rule", () => {
  const juniors = ["junior"];
  it("refuses two juniors together", () => {
    expect(courtPairBlocked(juniors, "junior", "junior")).toBe(true);
  });
  it("allows a junior with a senior partner, either way round", () => {
    expect(courtPairBlocked(juniors, "junior", "individual")).toBe(false);
    expect(courtPairBlocked(juniors, "individual", "junior")).toBe(false);
  });
  it("allows everything on a court with no rule, and bookings without a second member", () => {
    expect(courtPairBlocked([], "junior", "junior")).toBe(false);
    expect(courtPairBlocked(juniors, "junior", null)).toBe(false);
  });
});
