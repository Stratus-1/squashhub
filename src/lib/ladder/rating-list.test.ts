import { describe, expect, it } from "vitest";

import { filterRatingRows, ratingListSummary, sortRatingRows, type RatingListRow } from "./rating-list";

const row = (over: Partial<RatingListRow> & Pick<RatingListRow, "clubMemberId" | "name">): RatingListRow => ({
  rating: 800,
  ratedResults: 5,
  ladderPosition: null,
  updatedAt: null,
  ...over,
});

describe("rating list ordering", () => {
  it("puts the highest rating first and uses the ladder position to break ties", () => {
    const sorted = sortRatingRows([
      row({ clubMemberId: "a", name: "Zed", rating: 742.4, ladderPosition: 9 }),
      row({ clubMemberId: "b", name: "Alpha", rating: 1000, ladderPosition: 1 }),
      row({ clubMemberId: "c", name: "Nia", rating: 742.4, ladderPosition: 4 }),
      row({ clubMemberId: "d", name: "No Rank", rating: 820 }),
    ]);

    expect(sorted.map((r) => r.clubMemberId)).toEqual(["b", "d", "c", "a"]);
  });

  it("does not reorder the input array", () => {
    const rows = [row({ clubMemberId: "a", name: "B" }), row({ clubMemberId: "b", name: "A" })];
    sortRatingRows(rows);
    expect(rows.map((r) => r.clubMemberId)).toEqual(["a", "b"]);
  });
});

describe("rating list filtering", () => {
  const rows = [
    row({ clubMemberId: "p1", name: "Bernice Barnard", rating: 900, ratedResults: 1 }),
    row({ clubMemberId: "p2", name: "Michelle Schlodder", rating: 880, ratedResults: 4 }),
    row({ clubMemberId: "p3", name: "Berni la Grange", rating: 600, ratedResults: 0 }),
  ];

  it("searches the player name case-insensitively", () => {
    expect(filterRatingRows(rows, { search: " LA ", threshold: 3 }).map((r) => r.clubMemberId)).toEqual(["p3"]);
    expect(filterRatingRows(rows, { search: "beRn", threshold: 3 }).map((r) => r.clubMemberId)).toEqual(["p1", "p3"]);
    expect(filterRatingRows(rows, { search: "  ", threshold: 3 })).toHaveLength(3);
  });

  it("splits provisional players from established ones at the club threshold", () => {
    expect(
      filterRatingRows(rows, { provisionalFilter: "provisional", threshold: 3 }).map((r) => r.clubMemberId),
    ).toEqual(["p1", "p3"]);
    expect(
      filterRatingRows(rows, { provisionalFilter: "established", threshold: 3 }).map((r) => r.clubMemberId),
    ).toEqual(["p2"]);
    expect(filterRatingRows(rows, { provisionalFilter: "all", threshold: 3 })).toHaveLength(3);
    // A freshly seeded club has no established players yet: "all" must still show them.
    expect(filterRatingRows(rows, { threshold: 3 })).toHaveLength(3);
  });

  it("caps a search result without capping the plain list", () => {
    const big = Array.from({ length: 40 }, (_, i) => row({ clubMemberId: `m${i}`, name: `Player ${i}` }));
    expect(filterRatingRows(big, { search: "Player", threshold: 3 })).toHaveLength(40);
    expect(filterRatingRows(big, { search: "Player", threshold: 3, searchMax: 25 })).toHaveLength(25);
  });

  it("counts provisional players for the heading", () => {
    expect(ratingListSummary(rows, 3)).toEqual({ total: 3, rated: 3, provisional: 2, established: 1 });
  });

  it("shows everyone as established when a club needs no results", () => {
    expect(ratingListSummary(rows, 0).provisional).toBe(0);
  });
});

import { isProvisional as _isProv } from "./active-ladder";
describe("ladder-seeded ratings", () => {
  it("are final immediately; others stay provisional", () => {
    expect(_isProv(0, 3, true)).toBe(false);
    expect(_isProv(0, 3)).toBe(true);
  });
});
