import { describe, expect, it } from "vitest";
import { feeAgeIssue, feeAgeMoveDue, inRenewalRunWindow, suggestFeeAgeRule } from "./fee-age-rules";

describe("fee category qualifying age", () => {
  it("pensioner rates default to 60, or the age in the name", () => {
    expect(suggestFeeAgeRule("Pensioner")).toEqual({ minAge: 60, underAge: null });
    expect(suggestFeeAgeRule("Senior 65+ League")).toEqual({ minAge: 65, underAge: null });
  });
  it("scholar rates must be younger than 19", () => {
    expect(suggestFeeAgeRule("Scholar")).toEqual({ minAge: null, underAge: 19 });
    expect(suggestFeeAgeRule("Juniors (< 19years)")).toEqual({ minAge: null, underAge: 19 });
    expect(suggestFeeAgeRule("Normal member")).toEqual({ minAge: null, underAge: null });
  });
  it("warns when a pensioner-rate member is below the qualifying age", () => {
    expect(feeAgeIssue(64, { minAge: 65, underAge: null })).toBe("too_young");
    expect(feeAgeIssue(65, { minAge: 65, underAge: null })).toBeNull();
  });
  it("warns when a scholar-rate member is 19 or older", () => {
    expect(feeAgeIssue(19, { minAge: null, underAge: 19 })).toBe("too_old");
    expect(feeAgeIssue(18, { minAge: null, underAge: 19 })).toBeNull();
  });
  it("flags an unknown age only when the category has a rule", () => {
    expect(feeAgeIssue(null, { minAge: 60, underAge: null })).toBe("unknown_age");
    expect(feeAgeIssue(null, { minAge: null, underAge: null })).toBeNull();
  });
  it("a scholar pays the normal fee from the renewal at which they are 19", () => {
    expect(feeAgeMoveDue(19, 19, null)).toBe(true);
    expect(feeAgeMoveDue(18, 19, null)).toBe(false);
  });
  it("a member moves to the pensioner rate on reaching its minimum age by renewal", () => {
    expect(feeAgeMoveDue(65, null, 65)).toBe(true);
    expect(feeAgeMoveDue(64, null, 65)).toBe(false);
    expect(feeAgeMoveDue(null, null, 65)).toBe(false);
  });
  it("the run opens one month before the renewal date", () => {
    expect(inRenewalRunWindow("2027-02-01", "2027-03-01")).toBe(true);
    expect(inRenewalRunWindow("2027-01-31", "2027-03-01")).toBe(false);
  });
});
