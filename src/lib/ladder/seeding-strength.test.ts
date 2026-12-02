import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { seedingStrength, seedsFromClubRating } from "./seeding-strength";

describe("tournament seeding source", () => {
  it("uses the club rating only where the rating is on and old points are stopped", () => {
    expect(seedsFromClubRating({ rating_enabled: true, legacy_points_awarding: false })).toBe(true);
    expect(seedsFromClubRating({ rating_enabled: true, legacy_points_awarding: true })).toBe(false);
    expect(seedsFromClubRating({ rating_enabled: false, legacy_points_awarding: false })).toBe(false);
    expect(seedsFromClubRating(null)).toBe(false);
  });
  it("ignores old points once the club seeds from the rating", () => {
    const ratings = new Map([["a", 1000], ["b", 640]]);
    expect(seedingStrength(ratings, "a", 12)).toBe(1000);
    expect(seedingStrength(ratings, "c", 1900)).toBeNull();
    expect(seedingStrength(null, "c", 1900)).toBe(1900);
  });
});
