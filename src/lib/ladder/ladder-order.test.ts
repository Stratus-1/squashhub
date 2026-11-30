import { describe, expect, it } from "vitest";

import { compareLadderPositions, splitLadderPlayers } from "./ladder-order";

describe("club ladder ordering", () => {
  it("keeps unranked players out of the ranked pyramid despite display numbering", () => {
    const ranked = { id: "ranked", saved_ladder_position: 2, ladder_position: 1 };
    const unranked = { id: "unranked", saved_ladder_position: null, ladder_position: 2 };
    expect(splitLadderPlayers([ranked, unranked])).toEqual({ ranked: [ranked], unranked: [unranked] });
  });

  it("retains an empty unranked group when every member has a saved position", () => {
    const rows = [{ saved_ladder_position: 1 }, { saved_ladder_position: 2 }];
    expect(splitLadderPlayers(rows)).toEqual({ ranked: rows, unranked: [] });
  });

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
