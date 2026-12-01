import { describe, it, expect } from "vitest";
import { hasStats, isReadyToJoin, startRating, nextRating, isProvisional, competitionLadderPlacement, isAdminLadderUnranked, isOffAdminLadder } from "./active-ladder";
import { evaluateChallenge, DEFAULT_LADDER_CONFIG } from "./eligibility";

const act = (results: number, has_external = false) => ({ club_member_id: "m", results, has_external });

describe("active players / unranked", () => {
  it("a saved rank alone does not qualify without a completed competition game in the past 12 months", () => {
    expect(competitionLadderPlacement(12, 0, 800, 0).position).toBeNull();
    expect(competitionLadderPlacement(12, 1, 800, 0).position).toBe(12);
  });

  it("unranked players receive the minimum points while active players retain their points", () => {
    expect(competitionLadderPlacement(12, 0, 800, 0).points).toBe(0);
    expect(competitionLadderPlacement(12, 1, 800, 0).points).toBe(800);
  });

  it("an admin can rank a player without recent games and unrank one who has them", () => {
    expect(competitionLadderPlacement(12, 0, 0, 0, "ranked").position).toBe(12);
    expect(competitionLadderPlacement(12, 5, 800, 0, "unranked")).toEqual({ position: null, points: 0 });
    expect(isAdminLadderUnranked(12, "ranked", 0)).toBe(false);
    expect(isAdminLadderUnranked(12, "unranked", 9)).toBe(true);
    expect(isAdminLadderUnranked(12, null, 0)).toBe(true);
    expect(isAdminLadderUnranked(null, "ranked", 3)).toBe(true);
  });

  it("players with no results anywhere are unranked; SportyHQ stats count as active", () => {
    expect(hasStats(act(0))).toBe(false);
    expect(hasStats(undefined)).toBe(false);
    expect(hasStats(act(0, true))).toBe(true);
    expect(hasStats(act(2))).toBe(true);
  });

  it("after-results rule needs the admin's number of results (default 3)", () => {
    expect(isReadyToJoin(act(2), "after_results", 3)).toBe(false);
    expect(isReadyToJoin(act(3), "after_results", 3)).toBe(true);
  });

  it("manual mode never marks anyone ready; challenge mode needs a result", () => {
    expect(isReadyToJoin(act(10), "manual", 3)).toBe(false);
    expect(isReadyToJoin(act(0), "challenge", 3)).toBe(false);
    expect(isReadyToJoin(act(1), "challenge", 3)).toBe(true);
  });
});

describe("rating scale", () => {
  it("spreads starting ratings from top 1000 to lowest 600 by ladder position", () => {
    expect(startRating(1, 5, 1000, 600)).toBe(1000);
    expect(startRating(3, 5, 1000, 600)).toBe(800);
    expect(startRating(5, 5, 1000, 600)).toBe(600);
  });

  it("never goes above the top or below the lowest rating", () => {
    expect(nextRating(1000, 600, true, 1000, 600)).toBe(1000);
    expect(nextRating(600, 1000, false, 1000, 600)).toBe(600);
    expect(nextRating(800, 800, true, 1000, 600)).toBe(810);
  });

  it("stays provisional until the required number of rated results", () => {
    expect(isProvisional(2, 3)).toBe(true);
    expect(isProvisional(3, 3)).toBe(false);
  });
});

describe("challenge-only entry", () => {
  const cfg = { ...DEFAULT_LADDER_CONFIG, active_only: true, unranked_entry_mode: "challenge" as const, challenge_levels_up: 2 };
  it("unranked players may challenge only the bottom players", () => {
    expect(evaluateChallenge({ config: cfg, myPosition: null, opponentPosition: 10, sameGenderGroup: true, groupSize: 10 }).allowed).toBe(true);
    expect(evaluateChallenge({ config: cfg, myPosition: null, opponentPosition: 8, sameGenderGroup: true, groupSize: 10 }).allowed).toBe(false);
  });
  it("other entry rules keep unranked players from challenging", () => {
    expect(evaluateChallenge({ config: { ...cfg, unranked_entry_mode: "manual" }, myPosition: null, opponentPosition: 10, sameGenderGroup: true, groupSize: 10 }).allowed).toBe(false);
  });
});

describe("isOffAdminLadder", () => {
  it("lists an admin-unranked player for re-ranking even when Only active players is off", () => {
    expect(isOffAdminLadder(false, null, "unranked", 5)).toBe(true);
    expect(isOffAdminLadder(false, 4, null, 0)).toBe(false);
    expect(isOffAdminLadder(false, null, null, 0)).toBe(false);
  });
  it("keeps the active-only rule when the switch is on", () => {
    expect(isOffAdminLadder(true, 12, null, 0)).toBe(true);
    expect(isOffAdminLadder(true, 12, "ranked", 0)).toBe(false);
  });
});
