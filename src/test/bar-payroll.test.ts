import { describe, expect, it } from "vitest";
import { isPayrollAmountInput, payrollAmount, payrollLineError, payrollLinePayable, payrollErrorMessage, payrollExpensePeriod } from "@/lib/bar/payroll";

describe("payroll earned month", () => {
  it("uses November for November work paid in the December cycle", () => {
    expect(payrollExpensePeriod({ period: "2026-12-01", earned_period: "2026-11-01" })).toBe("2026-11-01");
  });
  it("retains the reviewed month without changing the payout cycle", () => {
    const run = { period: "2026-12-01", earned_period: "2026-12-01" };
    expect(payrollExpensePeriod(run, "2026-11")).toBe("2026-11-01");
    expect(run.period).toBe("2026-12-01");
  });
  it("preserves historical labels without a saved earned month", () => {
    expect(payrollExpensePeriod({ period: "2026-10-01" })).toBe("2026-10-01");
  });
});

describe("payroll database error extraction", () => {
  it("extracts a plain database error object rather than discarding it", () => {
    const error = { message: "duplicate run", code: "P0001" };
    expect(payrollErrorMessage(error, "fallback")).toBe(error.message);
  });
  it("preserves Error instances and safely handles missing messages", () => {
    expect(payrollErrorMessage(new Error("denied"), "fallback")).toBe("denied");
    for (const error of [null, undefined, {}, { message: 123 }, { message: " " }]) {
      expect(payrollErrorMessage(error, "fallback")).toBe("fallback");
    }
  });
});

describe("bar payroll input rules", () => {
  it("accepts whole rands and two-decimal amounts, rejects negatives and extra decimals", () => {
    expect(isPayrollAmountInput("")).toBe(true);
    expect(isPayrollAmountInput("1500")).toBe(true);
    expect(isPayrollAmountInput("75.30")).toBe(true);
    expect(isPayrollAmountInput("75.305")).toBe(false);
    expect(isPayrollAmountInput("-10")).toBe(false);
    expect(isPayrollAmountInput("abc")).toBe(false);
  });

  it("parses amounts and rejects non-numeric input", () => {
    expect(payrollAmount("75.30")).toBe(75.3);
    expect(payrollAmount("0")).toBe(0);
    expect(Number.isNaN(payrollAmount("x"))).toBe(true);
  });

  it("blocks tips above the unpaid balance and empty lines", () => {
    expect(payrollLineError("0", "60", 55.3)).toBe("Tips exceed the unpaid tip balance");
    expect(payrollLineError("0", "0", 55.3)).toBe("Nothing to pay on this line");
    expect(payrollLineError("1500", "55.30", 55.3)).toBeNull();
    expect(payrollLineError("0", "55.30", 55.3)).toBeNull();
  });
});

describe("payroll lines with nothing payable", () => {
  it("skips lines with no pay and no tips, keeps payable ones", () => {
    expect(payrollLinePayable("0", "0")).toBe(false);
    expect(payrollLinePayable("0.00", "0")).toBe(false);
    expect(payrollLinePayable("1500", "0")).toBe(true);
    expect(payrollLinePayable("0", "55.30")).toBe(true);
  });
});

import { suggestedPay } from "@/lib/bar/payroll";
describe("suggestedPay", () => {
  it("pays an hourly rate for exact logged hours", () => { expect(suggestedPay("hourly", 0, 0, 0, 50, 6.5)).toBe(325); });
  it("multiplies the shift rate by shifts worked", () => { expect(suggestedPay("shift", 0, 250, 6)).toBe(1500); });
  it("uses the fixed salary for monthly staff regardless of shifts", () => { expect(suggestedPay("monthly", 1000, 250, 6)).toBe(1000); });
  it("pays nothing for zero shifts", () => { expect(suggestedPay("shift", 0, 250, 0)).toBe(0); });
});
