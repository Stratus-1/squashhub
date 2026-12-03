/**
 * Court pair rule (mirror of DB trigger `enforce_court_pair_category_rule`, which is the authority):
 * a court may carry an age; a booking is refused only when BOTH players are younger than it.
 * A younger player with an older partner is allowed.
 */
export function courtPairBlocked(
  underAge: number | null | undefined,
  playerAge: number | null | undefined,
  opponentAge: number | null | undefined,
): boolean {
  if (!underAge || underAge <= 0 || playerAge == null || opponentAge == null) return false;
  return playerAge < underAge && opponentAge < underAge;
}
