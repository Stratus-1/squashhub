import { describe, expect, it } from "vitest";
import { clubRatingDisplay } from "./club-rating-display";

const config = { rating_enabled: true, rating_provisional_results: 3, rating_seeded_final: true };
const seeded = { rating: 979.4, rated_results: 0, seeded_from_ladder: true };

describe("club leaderboard rating", () => {
  it("uses the player's exact saved seeded rating immediately", () => {
    expect(clubRatingDisplay(config, seeded)).toEqual({ rating: 979.4, provisional: false });
  });
  it("does not allocate a rating when ratings are inactive", () => {
    expect(clubRatingDisplay({ ...config, rating_enabled: false }, seeded)).toBeNull();
  });
  it("does not invent a rating for a player without a saved rating", () => {
    expect(clubRatingDisplay(config, undefined)).toBeNull();
  });
  it("preserves the club's provisional setting for non-seeded players", () => {
    expect(clubRatingDisplay(config, { ...seeded, seeded_from_ladder: false })?.provisional).toBe(true);
    expect(clubRatingDisplay(config, { ...seeded, seeded_from_ladder: false, rated_results: 3 })?.provisional).toBe(false);
  });
});