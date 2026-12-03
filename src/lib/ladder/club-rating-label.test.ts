import { describe, expect, it } from "vitest";
import { clubRatingLabel } from "./club-rating-label";

describe("label beside a member's club rating", () => {
  it("a player seeded from the ladder is never provisional", () => {
    expect(clubRatingLabel(true, { rated_results: 0, seeded_from_ladder: true }, 3)).toBe("established");
  });
  it("an unseeded player stays provisional until enough rated results", () => {
    expect(clubRatingLabel(true, { rated_results: 2, seeded_from_ladder: false }, 3)).toBe("provisional");
    expect(clubRatingLabel(true, { rated_results: 3, seeded_from_ladder: false }, 3)).toBe("established");
  });
  it("clubs without the club rating keep their existing badge", () => {
    expect(clubRatingLabel(false, { rated_results: 9, seeded_from_ladder: true }, 3)).toBe("none");
  });
});
