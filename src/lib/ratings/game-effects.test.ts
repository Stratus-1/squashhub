import { describe, expect, it } from "vitest";
import { effectsFromConfig, legacyMirror, normaliseGameEffects, positionAdjustedRating } from "./game-effects";

const base = {
  game_effects: null,
  rating_enabled: true,
  ladder_from_challenges: true,
  ladder_from_tournaments: false,
  ladder_from_leagues: false,
  ladder_from_system_leagues: false,
  rating_from_challenges: true,
  rating_from_league_singles: true,
  rating_from_tournament_singles: true,
  rating_from_tournament_doubles: false,
};

describe("position first, rating follows", () => {
  it("sets the winner halfway between the player above and the player he replaced", () => {
    expect(positionAdjustedRating({ current: 700, replaced: 850, above: 860 })).toBe(855);
  });
  it("puts a new number one 1 point above the old top rating", () => {
    expect(positionAdjustedRating({ current: 940, replaced: 1000, above: null })).toBe(1001);
  });
  it("leaves the rating alone when it already fits between the neighbours", () => {
    expect(positionAdjustedRating({ current: 856, replaced: 850, above: 860 })).toBe(856);
  });
  it("never lowers the winner's rating", () => {
    expect(positionAdjustedRating({ current: 900, replaced: 850, above: 860 })).toBe(900);
  });
  it("still lands above the replaced player when the neighbours' ratings are out of order", () => {
    expect(positionAdjustedRating({ current: 700, replaced: 850, above: 840 })).toBe(850.01);
  });
});

describe("rules derived from a club's existing switches", () => {
  it("challenges that move the ladder become position first; rated tournaments and leagues follow the rating", () => {
    expect(effectsFromConfig(base)).toEqual({
      challenge: "position",
      tournament_singles: "rating",
      tournament_doubles: "none",
      club_league_singles: "rating",
      club_league_doubles: "none",
      system_league_singles: "rating",
      system_league_doubles: "none",
    });
  });
  it("offers no rating rule before the club has ratings", () => {
    const e = effectsFromConfig({ ...base, rating_enabled: false });
    expect(e.challenge).toBe("position");
    expect(e.tournament_singles).toBe("none");
  });
  it("saved rules win over the old switches, and doubles league rows can only be No effect", () => {
    const saved = normaliseGameEffects({ challenge: "rating", club_league_doubles: "rating", tournament_singles: "bogus" });
    expect(saved?.challenge).toBe("rating");
    expect(saved?.club_league_doubles).toBe("none");
    expect(saved?.tournament_singles).toBe("none");
    expect(effectsFromConfig({ ...base, game_effects: saved }).challenge).toBe("rating");
  });
  it("mirrors the rules onto the older switches without both moving and rating the same game", () => {
    const m = legacyMirror(effectsFromConfig(base));
    expect(m.ladder_from_challenges).toBe(true);
    expect(m.rating_from_challenges).toBe(false);
    expect(m.rating_from_tournament_singles).toBe(true);
    expect(m.ladder_from_tournaments).toBe(false);
  });
});
