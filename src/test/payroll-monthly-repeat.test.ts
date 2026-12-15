import { describe, expect, it } from "vitest";
import { editPayrollReview, suggestedMonthlyPay } from "@/lib/bar/payroll";

describe("fixed salaries in repeated payroll runs", () => {
  it("defaults to zero when that month worked has already been paid", () => {
    expect(suggestedMonthlyPay(1000, "2026-12-01", ["2026-12"])).toBe(0);
  });
  it("does not confuse November work paid in December with December work", () => {
    expect(suggestedMonthlyPay(1000, "2026-12-01", ["2026-11"])).toBe(1000);
  });
  it("allows an explicit admin override of the zero suggestion", () => {
    const zero = { quantity: "1", rate: "0", salary: "0", tips: "0", total: "0" };
    expect(editPayrollReview(zero, "salary", "250", "monthly").total).toBe("250.00");
  });
});