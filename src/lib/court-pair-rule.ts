/**
 * Court pair rule (mirror of DB trigger `enforce_court_pair_category_rule`, which is the authority):
 * a court may list fee categories that may not book it together. A booking is refused only when
 * BOTH players are on a listed category; one such player with any other member is allowed.
 */
export function courtPairBlocked(
  blockedCategoryIds: readonly string[] | null | undefined,
  playerCategoryId: string | null | undefined,
  opponentCategoryId: string | null | undefined,
): boolean {
  const blocked = blockedCategoryIds || [];
  if (blocked.length === 0 || !playerCategoryId || !opponentCategoryId) return false;
  return blocked.includes(playerCategoryId) && blocked.includes(opponentCategoryId);
}
