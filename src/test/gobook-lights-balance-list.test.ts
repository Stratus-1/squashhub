import { describe, expect, it } from "vitest";
import { goBookLightsCsv, goBookLightsTotals, type GoBookLightsRow } from "@/lib/gobook/lights-balance-list";

const row = (o: Partial<GoBookLightsRow>): GoBookLightsRow => ({
  memberId: "m", name: "A", memberNumber: "1", status: "active", clientId: 1, clientName: "A",
  state: "available", balance: 0, asAt: null, ...o,
});

describe("GoBook lights balance list", () => {
  it("totals credit and owed separately and never counts an unknown balance as zero", () => {
    expect(goBookLightsTotals([
      row({ balance: 120.1 }), row({ balance: 30.2 }), row({ balance: -25.6 }),
      row({ state: "unavailable", balance: null }), row({ state: "failed", balance: null }),
    ])).toEqual({ credit: 150.3, owed: -25.6, unknown: 2 });
  });

  it("lists unknown and unlinked members with a note and an empty amount", () => {
    const csv = goBookLightsCsv([row({ name: "Ann", balance: 50 }), row({ name: "Ben", state: "unavailable", balance: null })],
      [{ name: "Cas", memberNumber: "9" }]);
    const lines = csv.split("\r\n");
    expect(lines[1]).toContain('"Ann","active","A","1","50",""');
    expect(lines[2]).toContain('"","No Lights account found"');
    expect(lines[3]).toContain('"Cas","active","","","","Not linked to GoBook"');
  });
});
