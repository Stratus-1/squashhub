import { describe, expect, it } from "vitest";
import { clubRatingStanding } from "@/lib/ladder/club-rating-standing";

const rows = [
  { id: "m1", rating: 1000, gender: "Men" }, { id: "m2", rating: 995.7, gender: "Men" }, { id: "m3", rating: 600, gender: "Men" },
  { id: "l1", rating: 1000, gender: "Ladies" }, { id: "l2", rating: 988.2, gender: "Ladies" },
];

describe("club rating standing", () => {
  it("ranks a player by the seeded 1000–600 rating within their own ladder", () => {
    expect(clubRatingStanding(rows, "m2")).toEqual({ rank: 2, rating: 995.7, total: 3 });
    expect(clubRatingStanding(rows, "l2")).toEqual({ rank: 2, rating: 988.2, total: 2 });
  });
  it("ranks everyone together on a mixed ladder", () => {
    expect(clubRatingStanding(rows, "l2", true)).toEqual({ rank: 4, rating: 988.2, total: 5 });
  });
  it("gives no standing to a player without a rating", () => {
    expect(clubRatingStanding(rows, "x")).toBeNull();
  });
});
