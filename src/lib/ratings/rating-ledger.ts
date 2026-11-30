/**
 * Draft, in-memory result processing for the PROVISIONAL shared rating model.
 * Simulation only: nothing here reads or writes saved ratings.
 *
 * Rules modelled: one shared rating per person (not per club); each match counts once;
 * processing the same match twice changes nothing; a reversal or correction adds new
 * ledger lines against today's rating and never rewrites earlier lines or later matches.
 */
import { calculateMatchRating, PROVISIONAL_RATING_MODEL, scoreKey, type RatingModelConfig } from "./provisional-engine";

export type RatingCategory = "tournament" | "internal_league" | "regional_league" | "challenge";

export interface RatingSettings {
  /** Club switches per competition type. */
  categories: Record<RatingCategory, boolean>;
}

export const DEFAULT_RATING_SETTINGS: RatingSettings = {
  categories: { tournament: true, internal_league: true, regional_league: true, challenge: true },
};

export interface RatedMatch {
  /** Where the result was recorded, e.g. "club_champs_matches" + id. */
  source: string;
  sourceId: string;
  /** When this row is a copy of a result recorded elsewhere, the original it came from. */
  originSource?: string | null;
  originId?: string | null;
  category: RatingCategory;
  /** Per-event / per-league "Affects ratings" override; null or undefined follows the club switch. */
  affectsRatings?: boolean | null;
  /** Shared person identity, never a club membership id. */
  playerA: string;
  playerB: string;
  gamesA: number;
  gamesB: number;
  /** Forfeit, walkover or withdrawal: never changes a rating (owner rule). */
  forfeit?: boolean;
}

export interface LedgerLine {
  id: string;
  matchKey: string;
  revision: number;
  kind: "result" | "reversal";
  personId: string;
  before: number;
  change: number;
  after: number;
  modelVersion: string;
}

export interface LedgerState {
  ratings: Record<string, number>;
  lines: LedgerLine[];
  matches: Record<string, { revision: number; status: "applied" | "reversed" }>;
}

export type ProcessOutcome =
  | "applied"
  | "already_processed"
  | "category_off"
  | "event_excluded"
  | "forfeit"
  | "unrated_player"
  | "unsupported_score"
  | "same_player";

export const emptyLedger = (ratings: Record<string, number> = {}): LedgerState => ({ ratings: { ...ratings }, lines: [], matches: {} });

/** One key per real match: a copied result uses its original's key, so it cannot count twice. */
export function matchKey(m: Pick<RatedMatch, "source" | "sourceId" | "originSource" | "originId">): string {
  return m.originSource && m.originId ? `${m.originSource}:${m.originId}` : `${m.source}:${m.sourceId}`;
}

/** The event's own choice wins; otherwise the club's switch for that competition type. */
export function countsForRatings(m: Pick<RatedMatch, "category" | "affectsRatings">, settings: RatingSettings): boolean {
  if (m.affectsRatings === true || m.affectsRatings === false) return m.affectsRatings;
  return settings.categories[m.category] === true;
}

/**
 * Starting rating for a person joining a club's rankings. An established shared rating is
 * never reseeded; only a person with no rating yet takes the club's seed.
 */
export function initialSharedRating(established: number | null | undefined, clubSeed: number): { rating: number; reseeded: boolean } {
  if (typeof established === "number" && Number.isFinite(established)) return { rating: established, reseeded: false };
  return { rating: clubSeed, reseeded: true };
}

function apply(state: LedgerState, m: RatedMatch, key: string, revision: number, cfg: RatingModelConfig): LedgerState {
  const res = calculateMatchRating({ ratingA: state.ratings[m.playerA], ratingB: state.ratings[m.playerB], gamesA: m.gamesA, gamesB: m.gamesB }, cfg);
  const line = (personId: string, p: typeof res.a): LedgerLine => ({
    id: `${key}#${revision}:result:${personId}`, matchKey: key, revision, kind: "result", personId,
    before: p.before, change: p.change, after: p.after, modelVersion: res.modelVersion,
  });
  return {
    ratings: { ...state.ratings, [m.playerA]: res.a.after, [m.playerB]: res.b.after },
    lines: [...state.lines, line(m.playerA, res.a), line(m.playerB, res.b)],
    matches: { ...state.matches, [key]: { revision, status: "applied" } },
  };
}

export function processResult(
  state: LedgerState,
  m: RatedMatch,
  settings: RatingSettings = DEFAULT_RATING_SETTINGS,
  cfg: RatingModelConfig = PROVISIONAL_RATING_MODEL,
): { state: LedgerState; outcome: ProcessOutcome } {
  const key = matchKey(m);
  if (state.matches[key]?.status === "applied") return { state, outcome: "already_processed" };
  if (m.forfeit) return { state, outcome: "forfeit" };
  if (m.affectsRatings === false) return { state, outcome: "event_excluded" };
  if (!countsForRatings(m, settings)) return { state, outcome: "category_off" };
  if (m.playerA === m.playerB) return { state, outcome: "same_player" };
  if (!scoreKey(m.gamesA, m.gamesB)) return { state, outcome: "unsupported_score" };
  if (!(m.playerA in state.ratings) || !(m.playerB in state.ratings)) return { state, outcome: "unrated_player" };
  const revision = (state.matches[key]?.revision ?? 0) + 1;
  return { state: apply(state, m, key, revision, cfg), outcome: "applied" };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Takes back exactly what the match gave each player, as new lines against today's ratings. */
export function reverseResult(state: LedgerState, key: string): { state: LedgerState; outcome: "reversed" | "nothing_to_reverse" } {
  const rec = state.matches[key];
  if (!rec || rec.status !== "applied") return { state, outcome: "nothing_to_reverse" };
  const ratings = { ...state.ratings };
  const lines = [...state.lines];
  for (const l of state.lines.filter((x) => x.matchKey === key && x.revision === rec.revision && x.kind === "result")) {
    const before = ratings[l.personId];
    const after = round2(before - l.change);
    ratings[l.personId] = after;
    lines.push({ ...l, id: `${key}#${rec.revision}:reversal:${l.personId}`, kind: "reversal", before, change: round2(-l.change), after });
  }
  return { state: { ratings, lines, matches: { ...state.matches, [key]: { revision: rec.revision, status: "reversed" } } }, outcome: "reversed" };
}

/** A corrected score: reverse the saved outcome, then rate the corrected one at today's ratings. */
export function correctResult(
  state: LedgerState,
  corrected: RatedMatch,
  settings: RatingSettings = DEFAULT_RATING_SETTINGS,
  cfg: RatingModelConfig = PROVISIONAL_RATING_MODEL,
): { state: LedgerState; outcome: ProcessOutcome | "nothing_to_reverse" } {
  const rev = reverseResult(state, matchKey(corrected));
  if (rev.outcome !== "reversed") return { state, outcome: "nothing_to_reverse" };
  return processResult(rev.state, corrected, settings, cfg);
}
