import { describe, expect, it } from "vitest";
import { instalment, recurringTotal } from "../../supabase/functions/_shared/recurring-offer";
import { recurringYearTotal } from "@/lib/recurring-payments";

// Owner rule (Willem, 9 Dec 2026): recurring payments use the category's monthly fee.
describe("monthly fee for recurring payments", () => {
  it("uses the annual fee divided by 12 when no monthly fee is entered", () => {
    expect(recurringTotal(2580, 2580, null)).toBe(2580);
    expect(instalment(recurringTotal(2580, 2580, null), 12)).toBe(215);
    expect(recurringYearTotal(2580, null)).toBe(2580);
  });

  it("charges the monthly fee each month over 12 months (Uitsig Premium R235)", () => {
    expect(recurringTotal(2580, 2580, 235)).toBe(2820);
    expect(instalment(recurringTotal(2580, 2580, 235), 12)).toBe(235);
    expect(recurringYearTotal(2580, 235)).toBe(2820);
  });

  it("charges three monthly fees a month over 4 months and two over 6 months", () => {
    const total = recurringTotal(2580, 2580, 235);
    expect(instalment(total, 4)).toBe(705);
    expect(instalment(total, 6)).toBe(470);
  });

  it("scales a part-year invoice by the same monthly rate", () => {
    expect(recurringTotal(1290, 2580, 235)).toBe(1410);
  });
});
