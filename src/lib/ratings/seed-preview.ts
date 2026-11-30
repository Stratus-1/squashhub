/**
 * Preview of starting ratings from a club ladder order (top of the ladder highest).
 * Display only. A player who already has an established rating keeps it — never reseeded.
 */
export interface SeedPlayer {
  id: string;
  name: string;
  establishedRating?: number | null;
}

export interface SeedRow extends SeedPlayer {
  position: number;
  seedRating: number;
  /** Rating the player would start with. */
  startRating: number;
  keepsExisting: boolean;
}

export function seedPreview(ordered: SeedPlayer[], top = 1000, bottom = 600): SeedRow[] {
  const n = ordered.length;
  return ordered.map((p, i) => {
    const seedRating = n <= 1 ? top : Math.round((top - ((top - bottom) * i) / (n - 1)) * 10) / 10;
    const keepsExisting = typeof p.establishedRating === "number" && Number.isFinite(p.establishedRating);
    return { ...p, position: i + 1, seedRating, startRating: keepsExisting ? (p.establishedRating as number) : seedRating, keepsExisting };
  });
}
