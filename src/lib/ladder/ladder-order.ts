/** Ranked players first by saved position; unranked players last by name. */
export function compareLadderPositions(
  aPosition: number | null | undefined,
  bPosition: number | null | undefined,
  aName = "",
  bName = "",
): number {
  if (aPosition != null && bPosition != null) return aPosition - bPosition || aName.localeCompare(bName);
  if (aPosition != null) return -1;
  if (bPosition != null) return 1;
  return aName.localeCompare(bName);
}
