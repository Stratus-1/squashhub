import { describe, it, expect } from "vitest";
import { carriedBalance, completedYearEnds, missingYearEnd, yearEndChecks, yearEndDate } from "@/lib/finance/year-end-balances";

const line = (day: string, debit: number, credit = 0, account = "bank_current") =>
  ({ account, created_at: `${day}T10:00:00`, debit, credit });

const today = new Date(2027, 0, 2); // 2 Jan 2027
const entries = [
  line("2026-10-01", 1000),
  line("2026-12-20", 0, 300),
  line("2026-12-31", 50),
  line("2027-01-01", 200),
  line("2027-01-02", 0, 20),
  line("2027-01-02", 999, 0, "cash"),
];

describe("year-end balances", () => {
  it("finds the last day of the financial year", () => {
    expect(yearEndDate(12, 2026)).toBe("2026-12-31");
    expect(yearEndDate(2, 2028)).toBe("2028-02-29");
    expect(completedYearEnds(12, today, "2026-10-01")).toEqual(["2026-12-31"]);
    expect(completedYearEnds(2, today, "2026-10-01")).toEqual([]);
  });

  it("uses the ledger from the start while no real balance is entered", () => {
    expect(carriedBalance(entries, "bank_current", [], today)).toEqual({ balance: 930, basis: null });
  });

  it("starts the new year from the real balance and ignores the old difference", () => {
    const saved = [{ account: "bank_current", year_end: "2026-12-31", actual_balance: 700 }];
    // books say 750 at year-end, the bank said 700: the new year runs from 700.
    expect(carriedBalance(entries, "bank_current", saved, today)).toEqual({
      balance: 880, basis: { yearEnd: "2026-12-31", actual: 700 },
    });
    expect(yearEndChecks(entries, "bank_current", saved)).toEqual([
      { yearEnd: "2026-12-31", actual: 700, system: 750, difference: 50, agrees: false },
    ]);
  });

  it("shows the year-end as agreeing once the books match the bank", () => {
    const saved = [{ account: "bank_current", year_end: "2026-12-31", actual_balance: 750 }];
    expect(yearEndChecks(entries, "bank_current", saved)[0].agrees).toBe(true);
    expect(carriedBalance(entries, "bank_current", saved, today).balance).toBe(930);
  });

  it("asks for the newest finished year only when the account was in use", () => {
    expect(missingYearEnd(entries, "bank_current", [], 12, today)).toBe("2026-12-31");
    expect(missingYearEnd(entries, "cash", [], 12, today)).toBeNull();
    expect(missingYearEnd(entries, "bank_current", [{ account: "bank_current", year_end: "2026-12-31", actual_balance: 1 }], 12, today)).toBeNull();
  });
});
