import { describe, expect, it } from "vitest";
import { buildTestMatrix, calculateMatchRating, LIVE_SHARED_RATING_APPROVED, PROVISIONAL_RATING_MODEL, STANDARD_RATING_MODEL } from "./provisional-engine";

const win = (winner: number, loser: number, lost: number, cfg = PROVISIONAL_RATING_MODEL) =>
  calculateMatchRating({ ratingA: winner, ratingB: loser, gamesA: 3, gamesB: lost }, cfg);

describe("standard score-based rating model", () => {
  it("is approved without authorizing shared-identity recalculation", () => {
    expect(STANDARD_RATING_MODEL.status).toBe("approved");
    expect(STANDARD_RATING_MODEL.version).toBe("score-based-1.0");
    expect(LIVE_SHARED_RATING_APPROVED).toBe(false);
  });

  it("equal ratings: 3-0 moves about 2.5 and 3-2 about 0.5", () => {
    const sweep = win(800, 800, 0);
    expect(sweep.a.change).toBeCloseTo(2.5, 2);
    expect(sweep.b.change).toBeCloseTo(-2.5, 2);
    const close = win(800, 800, 2);
    expect(close.a.change).toBeCloseTo(0.5, 2);
    expect(close.b.change).toBeCloseTo(-0.5, 2);
  });

  it("802 loses 0-3 to 800: about -2.52 / +2.52", () => {
    const r = calculateMatchRating({ ratingA: 802, ratingB: 800, gamesA: 0, gamesB: 3 });
    expect(r.a.change).toBeCloseTo(-2.52, 2);
    expect(r.b.change).toBeCloseTo(2.52, 2);
  });

  it("gives the same answer whichever player is listed first", () => {
    for (const [ra, rb, ga, gb] of [[920, 690, 3, 1], [690, 920, 3, 2], [800, 802, 0, 3], [1000, 600, 2, 3]]) {
      const x = calculateMatchRating({ ratingA: ra, ratingB: rb, gamesA: ga, gamesB: gb });
      const y = calculateMatchRating({ ratingA: rb, ratingB: ra, gamesA: gb, gamesB: ga });
      expect(x.a).toEqual(y.b);
      expect(x.b).toEqual(y.a);
    }
  });

  it("920 v 690: favourite gains little for 3-0; weaker loser gains for taking games", () => {
    expect(win(920, 690, 0).a.change).toBeCloseTo(0.35, 2);
    expect(win(920, 690, 0).b.change).toBeCloseTo(-0.35, 2);
    const oneGame = win(920, 690, 1);
    expect(oneGame.a.change).toBe(0); // reviewed winner protection
    expect(oneGame.b.change).toBeCloseTo(0.65, 2);
    expect(oneGame.zeroSum).toBe(false);
    const twoGames = win(920, 690, 2);
    expect(twoGames.a.change).toBe(0);
    expect(twoGames.b.change).toBeCloseTo(1.65, 2);
  });

  it("920 v 690 upset: the weaker winner gains more the bigger the win", () => {
    expect(win(690, 920, 0).a.change).toBeCloseTo(4.65, 2);
    expect(win(690, 920, 1).a.change).toBeCloseTo(3.65, 2);
    expect(win(690, 920, 2).a.change).toBeCloseTo(2.65, 2);
    expect(win(690, 920, 0).b.change).toBeCloseTo(-4.65, 2);
  });

  it("without winner protection the favourite can lose points for a narrow win", () => {
    const r = win(920, 690, 2, { ...PROVISIONAL_RATING_MODEL, winnerNeverLoses: false });
    expect(r.a.change).toBeCloseTo(-1.65, 2);
    expect(r.b.change).toBeCloseTo(1.65, 2);
    expect(r.zeroSum).toBe(true);
  });

  it("never moves a player more than the cap, each player capped on their own", () => {
    for (const row of buildTestMatrix()) {
      expect(Math.abs(row.winnerChange)).toBeLessThanOrEqual(10);
      expect(Math.abs(row.loserChange)).toBeLessThanOrEqual(10);
    }
    const tight = win(600, 1000, 0, { ...PROVISIONAL_RATING_MODEL, k: 40, maxChange: 10 });
    expect(tight.a.change).toBe(10);
    expect(tight.b.change).toBe(-10);
    expect(tight.a.capped).toBe(true);
  });

  it("a winner never loses points while protection is on", () => {
    for (const row of buildTestMatrix()) expect(row.winnerChange).toBeGreaterThanOrEqual(0);
  });

  it("rejects anything that is not a 3-0, 3-1 or 3-2 result", () => {
    expect(() => calculateMatchRating({ ratingA: 800, ratingB: 800, gamesA: 2, gamesB: 1 })).toThrow();
    expect(() => calculateMatchRating({ ratingA: 800, ratingB: 800, gamesA: 3, gamesB: 3 })).toThrow();
  });

  it("is deterministic", () => {
    expect(buildTestMatrix()).toEqual(buildTestMatrix());
  });
});
