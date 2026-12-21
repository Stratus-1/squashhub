import { describe, expect, it } from "vitest";
import { memberBalanceTotals } from "./member-balance-totals";

describe("memberBalanceTotals", () => {
  it("adds credits and amounts owed separately and nets them", () => {
    const ledger = new Map([
      ["a", { billed: 0, paid: 160 }],
      ["b", { billed: 500, paid: 100 }],
      ["c", { billed: 200, paid: 200 }],
    ]);
    expect(memberBalanceTotals(["a", "b", "c"], ledger)).toEqual({
      credit: 160, creditCount: 1, owed: 400, owedCount: 1, net: 240,
    });
  });

  it("never counts a member with nothing on the member account as owing", () => {
    const ledger = new Map([["a", { billed: 0, paid: 193 }]]);
    expect(memberBalanceTotals(["a", "no-invoice-yet"], ledger)).toEqual({
      credit: 193, creditCount: 1, owed: 0, owedCount: 0, net: -193,
    });
  });

  it("ignores accounts of members not in the list", () => {
    const ledger = new Map([["x", { billed: 900, paid: 0 }]]);
    expect(memberBalanceTotals(["a"], ledger).net).toBe(0);
  });
});
