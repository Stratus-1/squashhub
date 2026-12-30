/**
 * Organiser round hints for a Swiss category.
 * The system proposes its standard format first; a hint replaces ONE round's proposed position pairings.
 * Stored at `tournaments.beta_lifecycle.round_hints[<game group>][<round>]`. Nothing here creates games:
 * the preview and the draw generator both ask `resolveHintRound` for the round they are showing or drawing.
 * Positions are the standings going into the round (Round 1 = seeding).
 */
import type { GridBlock, GridRound, GridRow, SwissProgressionModel } from "@/lib/tournaments/swiss-progression-view";

export const MAX_PAIR_HINTS = 4;
export const MAX_HINT_PARTS = 4;
export type SwissRoundHint = { kind: "pairs"; pairs: Array<[number, number]> } | { kind: "groups"; parts: number };
export type SwissRoundHints = Record<number, SwissRoundHint>;
export interface HintPlan { pairs: Array<[number, number]>; byes: number[]; notes: string[]; issues: string[]; /** Round whose entering standings fix the parts (groups only). */ fixedFrom?: number }

/** "1 v 11, 12 vs 22" / "1-11 and 12-22" → position pairs. Unreadable pieces are reported, never guessed. */
export function parsePairHints(text: string): { pairs: Array<[number, number]>; issues: string[] } {
  const pairs: Array<[number, number]> = [], issues: string[] = [];
  for (const raw of text.split(/,|;|\n|\band\b|&/i).map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d{1,3})\s*(?:vs?\.?|[-–x])\s*(\d{1,3})$/i.exec(raw);
    if (!m) { issues.push(`"${raw}" is not a pairing. Write it like 1 v 11.`); continue; }
    pairs.push([Number(m[1]), Number(m[2])]);
  }
  return { pairs, issues };
}
export const formatPairHints = (pairs: Array<[number, number]>) => pairs.map(([a, b]) => `${a} v ${b}`).join(", ");

/** Saved value → clean hints (unknown shapes dropped). */
export function readRoundHints(raw: unknown): SwissRoundHints {
  const out: SwissRoundHints = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    const round = Number(k);
    if (!Number.isInteger(round) || round < 1 || !v) continue;
    if (v.kind === "groups" && Number.isInteger(v.parts)) out[round] = { kind: "groups", parts: v.parts };
    else if (v.kind === "pairs" && Array.isArray(v.pairs)) {
      const pairs = v.pairs.filter((p: any) => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1])).map((p: any) => [p[0], p[1]] as [number, number]);
      if (pairs.length) out[round] = { kind: "pairs", pairs };
    }
  }
  return out;
}

const range = (s: number, e: number) => Array.from({ length: Math.max(0, e - s + 1) }, (_, i) => s + i);

function planPairs(n: number, hint: Extract<SwissRoundHint, { kind: "pairs" }>): HintPlan {
  const issues: string[] = [], notes: string[] = [], pairs: Array<[number, number]> = [], left: number[] = [];
  if (!hint.pairs.length) issues.push("Give at least one example pairing.");
  if (hint.pairs.length > MAX_PAIR_HINTS) issues.push(`Use at most ${MAX_PAIR_HINTS} example pairings per round.`);
  const hints = hint.pairs.map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]).sort((x, y) => x[0] - y[0]);
  for (const [a, b] of hints) {
    if (a < 1 || b > n) issues.push(`${a} v ${b} is outside positions 1–${n}.`);
    if (a === b) issues.push(`Position ${a} cannot play itself.`);
  }
  const flat = hints.flat();
  if (new Set(flat).size !== flat.length) issues.push("A position appears in more than one example.");
  if (issues.length) return { pairs: [], byes: [], notes, issues };
  hints.forEach(([lo, hi], k) => {
    const s = k === 0 ? 1 : lo, e = k === hints.length - 1 ? n : hints[k + 1][0] - 1;
    if (hi > e) { issues.push(`${lo} v ${hi} reaches into the next example's positions (from ${e + 1}). Each example must stay in its own part.`); return; }
    const made: Array<[number, number]> = [];
    if (lo === s && hi === e) {
      for (let i = 0; s + i < e - i; i++) made.push([s + i, e - i]);
      if ((e - s + 1) % 2) left.push(s + (e - s) / 2);
      notes.push(`Positions ${s}–${e}: top plays bottom (${s} v ${e}, ${s + 1} v ${e - 1} …).`);
    } else {
      const slide = (from: number, to: number, g: number) => {
        let p = from;
        for (; p + 2 * g - 1 <= to; p += 2 * g) for (let i = 0; i < g; i++) made.push([p + i, p + i + g]);
        const rest = to - p + 1;
        if (rest >= 2) slide(p, to, Math.floor(rest / 2)); else if (rest === 1) left.push(p);
      };
      const g = hi - lo;
      slide(s, e, g);
      notes.push(`Positions ${s}–${e}: each plays the player ${g} place${g === 1 ? "" : "s"} below (${lo} v ${hi} …).`);
      if (!made.some(([a, b]) => a === lo && b === hi)) issues.push(`${lo} v ${hi} does not fit a regular pattern for positions ${s}–${e}. Try an example that starts at position ${s}.`);
    }
    pairs.push(...made);
  });
  left.sort((a, b) => a - b);
  const byes: number[] = [];
  for (let i = 0; i < left.length; i += 2) {
    if (i + 1 < left.length) { pairs.push([left[i], left[i + 1]]); notes.push(`Positions ${left[i]} and ${left[i + 1]} have no partner in their own part, so they play each other.`); }
    else { byes.push(left[i]); notes.push(`Position ${left[i]} has no opponent this round (bye).`); }
  }
  return { pairs: pairs.sort((x, y) => x[0] - y[0]), byes, notes, issues };
}

/** Sizes of the parts, as even as possible; any extra players go to the top parts. */
export function partSizes(n: number, parts: number): number[] {
  const base = Math.floor(n / parts), extra = n % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

function planGroups(n: number, parts: number, round: number, hints: SwissRoundHints, totalRounds: number): HintPlan {
  const issues: string[] = [], notes: string[] = [];
  if (!Number.isInteger(parts) || parts < 2 || parts > MAX_HINT_PARTS) issues.push(`Choose 2 to ${MAX_HINT_PARTS} parts.`);
  else if (n < parts * 2) issues.push(`${n} players are too few for ${parts} parts.`);
  if (issues.length) return { pairs: [], byes: [], notes, issues };
  const same = (r: number) => { const h = hints[r]; return h?.kind === "groups" && h.parts === parts; };
  let from = round; while (from > 1 && same(from - 1)) from--;
  let to = round; while (to < totalRounds && same(to + 1)) to++;
  const j = round - from, run = to - from + 1;
  const pairs: Array<[number, number]> = [], byes: number[] = [];
  let s = 1, short = 0;
  for (const size of partSizes(n, parts)) {
    const e = s + size - 1;
    const arr: Array<number | null> = range(s, e); if (arr.length % 2) arr.unshift(null); // the lowest position sits out first
    const len = arr.length, needed = len - 1;
    const rest = arr.slice(1), shift = j % needed;
    const order = [arr[0], ...rest.slice(rest.length - shift), ...rest.slice(0, rest.length - shift)];
    for (let i = 0; i < len / 2; i++) {
      const a = order[i], b = order[len - 1 - i];
      if (a != null && b != null) pairs.push([Math.min(a, b), Math.max(a, b)]); else byes.push((a ?? b) as number);
    }
    const sitOut = size % 2 ? ", one player sits out each round" : "";
    notes.push(`Positions ${s}–${e} play among themselves for places ${s}–${e}${sitOut}.`);
    if (j >= needed) issues.push(`Positions ${s}–${e} have already met everyone in their part by this round; choose another hint for Round ${round}.`);
    else if (run < needed) short = Math.max(short, needed);
    s = e + 1;
  }
  if (short) notes.push(`${run} round${run === 1 ? "" : "s"} in parts ${run === 1 ? "is" : "are"} not enough for everyone in a part to meet (that needs ${short}).`);
  notes.unshift(from === 1 ? "Parts are fixed from the seeding." : `Parts are fixed from the standings after Round ${from - 1}.`);
  return { pairs: pairs.sort((x, y) => x[0] - y[0]), byes: byes.sort((a, b) => a - b), notes, issues, fixedFrom: from };
}

/** Whole-round proposal for one hint. Issues mean the hint is not used. */
export function planHintRound(n: number, round: number, hints: SwissRoundHints, totalRounds: number): HintPlan | null {
  const hint = hints[round];
  if (!hint) return null;
  if (n < 2) return { pairs: [], byes: [], notes: [], issues: ["Not enough players yet."] };
  return hint.kind === "pairs" ? planPairs(n, hint) : planGroups(n, hint.parts, round, hints, totalRounds);
}

/** Hints only apply while no game of the category exists; afterwards saved games are the authority. */
export const hintsAllowed = (model: SwissProgressionModel) => model.rows.length >= 2 && !model.rounds.some((r) => r.created);

/**
 * Replace the proposed blocks of hinted rounds (preview only). Rounds without a usable hint keep the standard proposal.
 * Names show only where the occupant is already certain: Round 1, and parts fixed from the seeding.
 */
export function applyRoundHints(model: SwissProgressionModel, proposed: GridRound[], hints: SwissRoundHints): GridRound[] {
  if (!hintsAllowed(model) || !Object.keys(hints).length) return proposed;
  const n = model.rows.length;
  const seeds = [...model.rows].sort((a, b) => a.seed - b.seed);
  const byRound = new Map(proposed.map((r) => [r.round, r]));
  const out: GridRound[] = [];
  for (let round = 1; round <= model.totalRounds; round++) {
    const base = byRound.get(round);
    const plan = planHintRound(n, round, hints, model.totalRounds);
    if (!plan || plan.issues.length) { if (base) out.push(base); continue; }
    const when = base?.schedule?.label ?? base?.blocks[0]?.rows[0]?.when ?? null;
    const known = round === 1 || plan.fixedFrom === 1;
    const row = (pos: number): GridRow => {
      const p = known ? seeds[pos - 1] : undefined;
      return p ? { pos, id: p.id, name: p.name, when, result: "", projected: true } : { pos, id: null, name: "TBD", when, result: "" };
    };
    const blocks: GridBlock[] = [
      ...plan.pairs.map(([a, b]): GridBlock => ({ matchId: `hint-${round}-${a}-${b}`, rows: [row(a), row(b)], score: null, court: null, playBy: null })),
      ...plan.byes.map((p): GridBlock => ({ matchId: `hint-${round}-bye-${p}`, rows: [row(p), { pos: null, id: null, name: "Bye", when: null, result: "" }], score: null, court: null, playBy: null })),
    ].sort((x, y) => (x.rows[0].pos ?? 999) - (y.rows[0].pos ?? 999));
    out.push({ round, created: false, blocks, ...(base?.schedule ? { schedule: base.schedule } : {}) });
  }
  return out;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * One round's hint resolved to real matchups. `order` is the player ids in the position order the hint was
 * written against (Round 1 = the seeding; later rounds = the standings going into the round, or the order a
 * parts hint's run was formed from). Returns null when the round has no hint, the field no longer fits it,
 * or it would repeat an opponent — the caller then keeps its own standard pairing.
 */
export function resolveHintRound(opts: {
  order: string[];
  round: number;
  hints: SwissRoundHints;
  totalRounds: number;
  played?: Set<string>;
}): Array<[string, string | null]> | null {
  const { order, round, hints, totalRounds, played } = opts;
  const plan = planHintRound(order.length, round, hints, totalRounds);
  if (!plan || plan.issues.length) return null;
  const at = (pos: number) => order[pos - 1];
  if ([...plan.pairs.flat(), ...plan.byes].some((p) => !Number.isInteger(p) || p < 1 || p > order.length || !at(p))) return null;
  const out: Array<[string, string | null]> = plan.pairs.map(([a, b]) => [at(a), at(b)] as [string, string]);
  for (const p of plan.byes) out.push([at(p), null]);
  if (played?.size && out.some(([a, b]) => b && played.has(pairKey(a, b)))) return null;
  return out;
}
