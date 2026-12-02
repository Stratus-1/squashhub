import { describe, expect, it } from "vitest";
import { dateRangeValid, setupDaySteps, tournamentDateRange } from "@/lib/smart-builder/setup-day-steps";

describe("setup dates versus managed court allocation", () => {
  it("uses the existing Basics page rather than a separate Dates or Courts step in the pilot", () => {
    expect(setupDaySteps(true)).toEqual([]);
  });
  it("preserves court setup for clubs without the management allocation page", () => {
    expect(setupDaySteps(false)).toEqual(["Dates", "Courts"]);
  });
  it("reads legacy dates in chronological order without altering playing days", () => {
    const days = [{ date: "2026-12-05" }, { date: "2026-12-01" }];
    expect(tournamentDateRange({ days })).toEqual({ start: "2026-12-01", end: "2026-12-05" });
    expect(days[0].date).toBe("2026-12-05");
  });
  it("uses the chosen tournament range without replacing saved allocations", () => {
    expect(tournamentDateRange({ periodStart: "2026-12-02", periodEnd: "2026-12-06", days: [{ date: "2026-12-03" }] })).toEqual({ start: "2026-12-02", end: "2026-12-06" });
  });
  it("rejects an end or closing date before its start or opening date", () => {
    expect(dateRangeValid("2026-12-05", "2026-12-01")).toBe(false);
    expect(dateRangeValid("2026-12-01", "2026-12-05")).toBe(true);
  });
});