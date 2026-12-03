import { describe, expect, it } from "vitest";
import { sheetNames, standingsLogFilename, topRowLabel } from "@/lib/tournaments/standings-log-export";

describe("standings log", () => {
  it("says Top position while games are still in progress, Winner only when done", () => {
    expect(topRowLabel({ complete: false })).toBe("Top position");
    expect(topRowLabel({ complete: false, historical: true })).toBe("Top position");
    expect(topRowLabel({ complete: true })).toBe("Winner");
    expect(topRowLabel({ complete: true, historical: true })).toBe("Pool winner");
  });
  it("makes valid, unique Excel sheet names", () => {
    expect(sheetNames(["Mens · Doubles", "Mixed/Open: A", "Mixed/Open: A", "x".repeat(40)])).toEqual(["Mens · Doubles", "Mixed Open A", "Mixed Open A (2)", "x".repeat(31)]);
  });
  it("names the file after the tournament, and the category when only one is included", () => {
    const base = { tournament: "No Frills Doubles 2026", asAt: "3 Dec 2026" };
    expect(standingsLogFilename({ ...base, categories: [{ title: "Mens · Doubles", pools: [] }] }, "pdf")).toBe("no-frills-doubles-2026_mens-doubles_log.pdf");
    expect(standingsLogFilename({ ...base, categories: [{ title: "A", pools: [] }, { title: "B", pools: [] }] }, "xlsx")).toBe("no-frills-doubles-2026_log.xlsx");
  });
});
