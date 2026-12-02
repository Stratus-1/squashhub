/**
 * Reviewed score-based rating model, approved by Willem on 2 December 2026.
 * Shared-identity activation/recalculation remains separate and disabled.
 *
 * Inputs are only: who won, the games score (3-0, 3-1, 3-2) and the two pre-match ratings.
 * Game-point scores are never used. Pure and deterministic: same inputs, same output,
 * whichever player is listed first.
 */

/** Shared-identity migration/recalculation is not authorized by formula approval. */
export const LIVE_SHARED_RATING_APPROVED = false;
/** Per-club pilot switch (club_beta_features row, set from Super Admin only). */
export const SHARED_RATING_FEATURE = "club_rankings_shared_rating";

export interface RatingModelConfig {
  version: string;
  status: "provisional" | "approved";
  /** Points at stake: change = k × (score value − expected result). */
  k: number;
  /** Rating gap that shifts the expected result; larger = flatter. */
  scale: number;
  /** Winner's share of the match by games score. The loser gets 1 − this. */
  scoreValue: Record<"3-0" | "3-1" | "3-2", number>;
  /** Hard limit on any one player's change in one match, applied to each player separately. */
  maxChange: number;
  /** Reviewed winner protection: the match winner never loses rating points. */
  winnerNeverLoses: boolean;
  decimals: number;
}

export const STANDARD_RATING_MODEL: RatingModelConfig = {
  version: "score-based-1.0",
  status: "approved",
  k: 10,
  scale: 575,
  scoreValue: { "3-0": 0.75, "3-1": 0.65, "3-2": 0.55 },
  maxChange: 10,
  winnerNeverLoses: true,
  decimals: 2,
};

/** Compatibility name for existing proposal/sandbox consumers; numerical rules are unchanged. */
export const PROVISIONAL_RATING_MODEL = STANDARD_RATING_MODEL;

export interface MatchRatingInput {
  ratingA: number;
  ratingB: number;
  gamesA: number;
  gamesB: number;
}

export interface PlayerRatingChange {
  before: number;
  change: number;
  after: number;
  won: boolean;
  /** Change before winner protection and the cap. */
  rawChange: number;
  protectedWinner: boolean;
  capped: boolean;
}

export interface MatchRatingResult {
  modelVersion: string;
  a: PlayerRatingChange;
  b: PlayerRatingChange;
  /** False when protection or the cap made the two changes unequal. */
  zeroSum: boolean;
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const r = Math.round((value + Number.EPSILON * Math.sign(value)) * f) / f;
  return r === 0 ? 0 : r;
}

/** Supported results: a 3-0, 3-1 or 3-2 win for either player. Returns null for anything else. */
export function scoreKey(gamesA: number, gamesB: number): "3-0" | "3-1" | "3-2" | null {
  const hi = Math.max(gamesA, gamesB);
  const lo = Math.min(gamesA, gamesB);
  if (!Number.isInteger(gamesA) || !Number.isInteger(gamesB) || hi !== 3 || lo < 0 || lo > 2) return null;
  return `3-${lo}` as "3-0" | "3-1" | "3-2";
}

/** Chance-like expectation that the first rating wins, from the rating gap only. */
export function expectedResult(rating: number, opponent: number, scale: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / scale));
}

function side(before: number, raw: number, won: boolean, cfg: RatingModelConfig): PlayerRatingChange {
  let change = raw;
  const protectedWinner = won && cfg.winnerNeverLoses && change < 0;
  if (protectedWinner) change = 0;
  const capped = Math.abs(change) > cfg.maxChange;
  if (capped) change = Math.sign(change) * cfg.maxChange;
  change = round(change, cfg.decimals);
  return { before, change, after: round(before + change, cfg.decimals), won, rawChange: round(raw, 4), protectedWinner, capped };
}

export function calculateMatchRating(input: MatchRatingInput, cfg: RatingModelConfig = PROVISIONAL_RATING_MODEL): MatchRatingResult {
  const key = scoreKey(input.gamesA, input.gamesB);
  if (!key) throw new Error("Only 3-0, 3-1 and 3-2 results can be rated");
  if (!Number.isFinite(input.ratingA) || !Number.isFinite(input.ratingB)) throw new Error("Both players need a rating");
  const aWon = input.gamesA > input.gamesB;
  const winner = aWon ? input.ratingA : input.ratingB;
  const loser = aWon ? input.ratingB : input.ratingA;
  // Always worked out from the winner's side, so player order cannot change the answer.
  const winnerRaw = cfg.k * (cfg.scoreValue[key] - expectedResult(winner, loser, cfg.scale));
  const w = side(winner, winnerRaw, true, cfg);
  const l = side(loser, -winnerRaw, false, cfg);
  return { modelVersion: cfg.version, a: aWon ? w : l, b: aWon ? l : w, zeroSum: round(w.change + l.change, cfg.decimals) === 0 };
}

export interface MatrixRow {
  label: string;
  winner: number;
  loser: number;
  score: "3-0" | "3-1" | "3-2";
  winnerChange: number;
  loserChange: number;
}

/** Reference scenarios shown in the sandbox and pinned by tests. */
export const TEST_MATRIX_SCENARIOS: Array<{ label: string; winner: number; loser: number }> = [
  { label: "Equal ratings", winner: 800, loser: 800 },
  { label: "800 beats 802", winner: 800, loser: 802 },
  { label: "920 beats 690 (favourite wins)", winner: 920, loser: 690 },
  { label: "690 beats 920 (upset)", winner: 690, loser: 920 },
  { label: "1000 beats 600 (largest gap)", winner: 1000, loser: 600 },
  { label: "600 beats 1000 (largest upset)", winner: 600, loser: 1000 },
];

export function buildTestMatrix(cfg: RatingModelConfig = PROVISIONAL_RATING_MODEL): MatrixRow[] {
  const rows: MatrixRow[] = [];
  for (const s of TEST_MATRIX_SCENARIOS) {
    for (const [score, lost] of [["3-0", 0], ["3-1", 1], ["3-2", 2]] as const) {
      const r = calculateMatchRating({ ratingA: s.winner, ratingB: s.loser, gamesA: 3, gamesB: lost }, cfg);
      rows.push({ label: s.label, winner: s.winner, loser: s.loser, score, winnerChange: r.a.change, loserChange: r.b.change });
    }
  }
  return rows;
}
