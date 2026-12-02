/**
 * Preview of starting ratings from a club ladder order (top of the ladder highest).
 * Display only. A player who already has an established rating keeps it — never reseeded.
 */
export const STANDARD_RATING_SEED = Object.freeze({ top: 1000, bottom: 600 });

/** Standardize settings writes without touching existing ratings or result rules. */
export function withStandardRatingSeed<T extends object>(settings: T) {
  return { ...settings, rating_top: STANDARD_RATING_SEED.top, rating_bottom: STANDARD_RATING_SEED.bottom };
}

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

export function seedPreview(ordered: SeedPlayer[], top: number = STANDARD_RATING_SEED.top, bottom: number = STANDARD_RATING_SEED.bottom): SeedRow[] {
  const n = ordered.length;
  return ordered.map((p, i) => {
    const seedRating = n <= 1 ? top : Math.round((top - ((top - bottom) * i) / (n - 1)) * 10) / 10;
    const keepsExisting = typeof p.establishedRating === "number" && Number.isFinite(p.establishedRating);
    return { ...p, position: i + 1, seedRating, startRating: keepsExisting ? (p.establishedRating as number) : seedRating, keepsExisting };
  });
}
