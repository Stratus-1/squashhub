/**
 * Proposed ratings for a club: start everyone from a saved ladder order, then run the
 * PROVISIONAL model over the results played since. Pure — the outcome is only a proposal
 * for a club admin to approve or reject; nothing here saves a rating.
 */
import { PROVISIONAL_RATING_MODEL, type RatingModelConfig } from "./provisional-engine";
import { DEFAULT_RATING_SETTINGS, emptyLedger, processResult, type ProcessOutcome, type RatedMatch, type RatingSettings } from "./rating-ledger";
import { seedPreview } from "./seed-preview";

/** Games won by each side from "11-7, 8-11, 11-9, 11-5" (game scores) or "3-1" (games). Null when unreadable. */
export function gamesFromScore(score: string | null | undefined): { a: number; b: number } | null {
  const parts = (score || "").split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const pairs: Array<[number, number]> = [];
  for (const p of parts) {
    const m = /^(\d+)\s*[-–:]\s*(\d+)$/.exec(p);
    if (!m) return null;
    pairs.push([Number(m[1]), Number(m[2])]);
  }
  if (pairs.length === 1 && Math.max(pairs[0][0], pairs[0][1]) <= 3) return { a: pairs[0][0], b: pairs[0][1] };
  let a = 0;
  let b = 0;
  for (const [x, y] of pairs) {
    if (x === y) return null;
    if (x > y) a += 1; else b += 1;
  }
  return { a, b };
}

/**
 * True when a saved score records a result without play: a "w/o", "no show", forfeit or
 * withdrawal note, or a straight-games win entered as 11-0 in every game (the walkover score).
 */
export function looksLikeWalkover(score: string | null | undefined): boolean {
  const text = (score || "").trim();
  if (/w\/?o|walk|no\s*show|forf|withd|scratch/i.test(text)) return true;
  const games = text.split(",").map((p) => /^(\d+)\s*[-–:]\s*(\d+)$/.exec(p.trim()));
  if (games.length < 2 || games.some((g) => !g)) return false;
  const wins = games.map((g) => (Number(g![1]) > Number(g![2]) ? "a" : "b"));
  return wins.every((w) => w === wins[0]) && games.every((g) => Math.min(Number(g![1]), Number(g![2])) === 0);
}

export interface ProposalPlayer { id: string; name: string }
export interface ProposalMatch extends RatedMatch { date: string; event: string }

export interface ProposalRow {
  id: string;
  name: string;
  startPosition: number;
  startRating: number;
  games: number;
  won: number;
  change: number;
  proposedRating: number;
  proposedRank: number;
}

export interface ProposalMatchLine {
  date: string;
  event: string;
  playerA: string;
  playerB: string;
  score: string;
  changeA: number;
  changeB: number;
}

export interface RatingProposal {
  modelVersion: string;
  rows: ProposalRow[];
  matches: ProposalMatchLine[];
  counted: number;
  skipped: Partial<Record<ProcessOutcome, number>>;
}

/** `ladder` is the saved ladder order, top first; `matches` are processed in the order given (oldest first). */
export function buildRatingProposal(
  ladder: ProposalPlayer[],
  matches: ProposalMatch[],
  opts: { top?: number; bottom?: number; settings?: RatingSettings; cfg?: RatingModelConfig } = {},
): RatingProposal {
  const cfg = opts.cfg ?? PROVISIONAL_RATING_MODEL;
  const seeds = seedPreview(ladder, opts.top ?? 1000, opts.bottom ?? 600);
  let state = emptyLedger(Object.fromEntries(seeds.map((s) => [s.id, s.startRating])));
  const stats = new Map(seeds.map((s) => [s.id, { games: 0, won: 0 }]));
  const skipped: Partial<Record<ProcessOutcome, number>> = {};
  const lines: ProposalMatchLine[] = [];
  let counted = 0;
  for (const m of matches) {
    const before = state.lines.length;
    const res = processResult(state, m, opts.settings ?? DEFAULT_RATING_SETTINGS, cfg);
    if (res.outcome !== "applied") { skipped[res.outcome] = (skipped[res.outcome] ?? 0) + 1; continue; }
    state = res.state;
    counted += 1;
    const [la, lb] = state.lines.slice(before);
    const aWon = m.gamesA > m.gamesB;
    stats.get(m.playerA)!.games += 1; stats.get(m.playerB)!.games += 1;
    stats.get(aWon ? m.playerA : m.playerB)!.won += 1;
    lines.push({ date: m.date, event: m.event, playerA: m.playerA, playerB: m.playerB, score: `${m.gamesA}-${m.gamesB}`, changeA: la.change, changeB: lb.change });
  }
  const f = 10 ** cfg.decimals;
  const rows = seeds.map((s) => {
    const proposedRating = state.ratings[s.id];
    return {
      id: s.id, name: s.name, startPosition: s.position, startRating: s.startRating,
      games: stats.get(s.id)!.games, won: stats.get(s.id)!.won,
      change: Math.round((proposedRating - s.startRating) * f) / f, proposedRating, proposedRank: 0,
    };
  });
  // Rating decides rank; equal ratings keep their starting ladder order.
  [...rows].sort((x, y) => y.proposedRating - x.proposedRating || x.startPosition - y.startPosition).forEach((r, i) => { r.proposedRank = i + 1; });
  return { modelVersion: cfg.version, rows, matches: lines, counted, skipped };
}
