import { describe, expect, it } from "vitest";
import { filterStatementPeriod, statementPeriod } from "@/lib/statement-period";

describe("member statement periods", () => {
  const now = new Date("2026-12-12T18:53:00Z");
  const lines = [
    { date: "2026-12-11T10:00:00Z", balance: 117.8 },
    { date: "2026-11-10T10:00:00Z", balance: 106.95 },
    { date: "2026-10-09T10:00:00Z", balance: 78.95 },
  ];
  it("defaults to this month and retains historical running balances", () => {
    expect(statementPeriod(null)).toBe("this-month");
    expect(statementPeriod("invalid")).toBe("this-month");
    expect(filterStatementPeriod(lines, statementPeriod(null), now)).toEqual([lines[0]]);
    expect(lines[0].balance).toBe(117.8);
  });
  it("shows only the previous month", () => {
    expect(filterStatementPeriod(lines, statementPeriod("previous-month"), now)).toEqual([lines[1]]);
  });
  it("shows full history in its existing order with unchanged balances", () => {
    expect(filterStatementPeriod(lines, statementPeriod("full"), now)).toBe(lines);
  });
  it("handles the previous month across a new year", () => {
    expect(filterStatementPeriod(lines, "previous-month", new Date("2027-01-01T10:00:00Z"))).toEqual([lines[0]]);
  });
  it("uses Johannesburg month boundaries, not UTC or the phone timezone", () => {
    const boundary = [{ date: "2026-11-30T22:00:00Z" }, { date: "2026-11-30T21:59:59Z" }, { date: "2026-12-31T22:00:00Z" }];
    expect(filterStatementPeriod(boundary, "this-month", now)).toEqual([boundary[0]]);
    expect(filterStatementPeriod(boundary, "previous-month", now)).toEqual([boundary[1]]);
  });
  it("returns no lines for an empty month without altering history", () => {
    expect(filterStatementPeriod(lines, "this-month", new Date("2027-02-01T10:00:00Z"))).toEqual([]);
    expect(lines).toHaveLength(3);
  });
});