import { describe, expect, it } from "vitest";
import { fixtureHasPlayer } from "../fixture-player-search";

describe("fixture player search", () => {
  const game = ["Albert Erasmus", "Dylan Campbell", "Craig Nieuwoudt", null];
  it("finds a game by any player or partner, ignoring case", () => {
    expect(fixtureHasPlayer(game, "albert")).toBe(true);
    expect(fixtureHasPlayer(game, " CAMPBELL ")).toBe(true);
  });
  it("hides games the player is not in and keeps all games for an empty search", () => {
    expect(fixtureHasPlayer(game, "Charlie")).toBe(false);
    expect(fixtureHasPlayer(game, "  ")).toBe(true);
  });
});
