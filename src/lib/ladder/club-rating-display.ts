import { isProvisional } from "./active-ladder";

export interface ClubRatingDisplay {
  rating: number;
  provisional: boolean;
}

/** Show saved club ratings only while enabled; never derive or overwrite points. */
export function clubRatingDisplay(
  config: { rating_enabled: boolean; rating_provisional_results: number; rating_seeded_final: boolean } | null | undefined,
  saved: { rating: number; rated_results: number; seeded_from_ladder: boolean } | null | undefined,
): ClubRatingDisplay | null {
  if (!config?.rating_enabled || !saved || !Number.isFinite(saved.rating)) return null;
  return {
    rating: saved.rating,
    provisional: isProvisional(saved.rated_results, config.rating_provisional_results, saved.seeded_from_ladder && config.rating_seeded_final),
  };
}