import { isProvisional } from "@/lib/ladder/active-ladder";

/**
 * What to show beside a member's club rating on My Rankings:
 * "established" = seeded from the ladder or enough rated results ("SquashHub club rating"),
 * "provisional" = has a rating but too few results, "none" = the club does not run the club rating.
 */
export function clubRatingLabel(
  ratingOn: boolean,
  rating: { rated_results: number; seeded_from_ladder: boolean } | undefined,
  provisionalUntil: number,
): "established" | "provisional" | "none" {
  if (!ratingOn) return "none";
  if (!rating) return "provisional";
  return isProvisional(rating.rated_results, provisionalUntil, rating.seeded_from_ladder) ? "provisional" : "established";
}
