/** Split by the saved club position, never by generated display numbering. */
export function splitLadderPlayers<T extends { saved_ladder_position: number | null | undefined }>(rows: readonly T[]) {
  return {
    ranked: rows.filter((row) => row.saved_ladder_position != null),
    unranked: rows.filter((row) => row.saved_ladder_position == null),
  };
}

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
