import { describe, expect, it } from "vitest";

import { compareLadderPositions } from "./ladder-order";

describe("club ladder ordering", () => {
  it("lists every unranked player after the ranked players", () => {
    const rows = [
      { name: "Zulu Unranked", position: null },
      { name: "Rank Ten", position: 10 },
      { name: "Alpha Unranked", position: null },
      { name: "Rank Two", position: 2 },
    ];

    expect(
      rows
        .sort((a, b) => compareLadderPositions(a.position, b.position, a.name, b.name))
        .map((row) => row.name),
    ).toEqual(["Rank Two", "Rank Ten", "Alpha Unranked", "Zulu Unranked"]);
  });
});
