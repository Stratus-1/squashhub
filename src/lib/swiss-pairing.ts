// Swiss-pairing helpers for club tournaments.
//
// Pools within a league are derived from entry.order_index via snake
// distribution — matching the display logic in the wizard so admins see
// the same assignment before matches exist. Once matches are auto-paired
// they carry a `pool_number` on club_champs_matches for grouping.

import { resolveHintRound, type SwissRoundHints } from "@/lib/tournaments/swiss-round-hints";

export type Entry = {
  id: string;
  club_member_id: string;
  partner_member_id?: string | null;
  group_number: number;
  order_index?: number | null;
};

export type Match = {
  id: string;
  group_number: number;
  pool_number?: number | null;
  round_number: number | null;
  player_a_member_id: string | null;
  player_b_member_id: string | null;
  partner_a_member_id?: string | null;
  partner_b_member_id?: string | null;
  status: string | null;
  winner_member_id?: string | null;
  side_a_points?: number | null;
  side_b_points?: number | null;
  is_bye?: boolean;
  bye_member_id?: string | null;
};

/** Entity id used for pairing: pair-id for doubles, member-id for singles. */
export function entityIdForEntry(e: Entry, isDoubles: boolean): string {
  return isDoubles ? e.id : e.club_member_id;
}

/** Block distribution — returns pool_number (1-based) for each entity id.
 *  Pool A = first chunk of ordered entries, Pool B = next chunk, etc.
 *  Admins arrange strength manually by dragging within each pool. */
export function assignPools(
  entries: Entry[],
  groupNumber: number,
  poolCount: number,
  isDoubles: boolean,
): Map<string, number> {
  const ordered = entries
    .filter((e) => e.group_number === groupNumber)
    .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  const map = new Map<string, number>();
  const pools = Math.max(1, poolCount);
  const size = Math.ceil(ordered.length / pools);
  ordered.forEach((e, i) => {
    const idx = Math.min(pools - 1, Math.floor(i / size));
    map.set(entityIdForEntry(e, isDoubles), idx + 1);
  });
  return map;
}

export type PoolStanding = {
  entityId: string;
  memberId: string;
  partnerId?: string | null;
  played: number;
  won: number;
  lost: number;
  points: number; // 2 per win, 1 per loss (played)
  gameDiff: number;
  opponents: Set<string>; // entity IDs already faced
};

function matchEntityIds(m: Match, isDoubles: boolean): { a: string | null; b: string | null } {
  if (!isDoubles) return { a: m.player_a_member_id, b: m.player_b_member_id };
  // For doubles, entity id = pair id, which isn't stored on the match.
  // Callers should pass a resolver; here we key by the "player_a" member.
  return { a: m.player_a_member_id, b: m.player_b_member_id };
}

/**
 * Standings for a single pool. `entityMemberIds` is the ordered set of
 * entity IDs (singles) or lead-member IDs (doubles) in this pool.
 */
export function poolStandings(
  entities: { entityId: string; memberId: string; partnerId?: string | null }[],
  matches: Match[],
  groupNumber: number,
  poolNumber: number,
  isDoubles: boolean,
): PoolStanding[] {
  const byMember = new Map(entities.map((e) => [e.memberId, e]));
  const init = new Map<string, PoolStanding>();
  entities.forEach((e) =>
    init.set(e.entityId, {
      entityId: e.entityId,
      memberId: e.memberId,
      partnerId: e.partnerId,
      played: 0,
      won: 0,
      lost: 0,
      points: 0,
      gameDiff: 0,
      opponents: new Set(),
    }),
  );

  const relevant = matches.filter(
    (m) =>
      m.group_number === groupNumber &&
      (m.pool_number ?? null) === poolNumber &&
      !m.is_bye,
  );

  for (const m of relevant) {
    const a = m.player_a_member_id ? byMember.get(m.player_a_member_id) : null;
    const b = m.player_b_member_id ? byMember.get(m.player_b_member_id) : null;
    if (!a || !b) continue;
    const sa = init.get(a.entityId)!;
    const sb = init.get(b.entityId)!;
    sa.opponents.add(b.entityId);
    sb.opponents.add(a.entityId);
    if (m.status !== "completed") continue;
    sa.played++; sb.played++;
    const pa = Number(m.side_a_points) || 0;
    const pb = Number(m.side_b_points) || 0;
    sa.gameDiff += pa - pb;
    sb.gameDiff += pb - pa;
    const winnerIsA =
      m.winner_member_id === m.player_a_member_id ||
      (isDoubles && m.winner_member_id === m.partner_a_member_id);
    const winnerIsB =
      m.winner_member_id === m.player_b_member_id ||
      (isDoubles && m.winner_member_id === m.partner_b_member_id);
    if (winnerIsA) { sa.won++; sb.lost++; sa.points += 2; sb.points += 1; }
    else if (winnerIsB) { sb.won++; sa.lost++; sb.points += 2; sa.points += 1; }
    else { sa.points += 1; sb.points += 1; }
  }

  return Array.from(init.values()).sort((x, y) => {
    if (y.points !== x.points) return y.points - x.points;
    if (y.gameDiff !== x.gameDiff) return y.gameDiff - x.gameDiff;
    return y.won - x.won;
  });
}

export type PairProposal = { entityA: string; entityB: string; bye?: boolean };

/**
 * The organiser's saved hint for this round, turned into pair proposals for one pool.
 * Positions are the standings going into the round (Round 1 = the entry order). Returns null when the
 * pool has no hint for the round, the hint no longer fits the field, or it would repeat an opponent —
 * the caller then keeps its score-based pairing.
 */
export function hintedPairProposals(
  standings: PoolStanding[],
  roundNumber: number,
  hints: SwissRoundHints,
  totalRounds: number,
): PairProposal[] | null {
  if (!Object.keys(hints).length) return null;
  const played = new Set<string>(
    standings.flatMap((s) => [...s.opponents].map((o) => (s.entityId < o ? `${s.entityId}|${o}` : `${o}|${s.entityId}`))),
  );
  const pairs = resolveHintRound({ order: standings.map((s) => s.entityId), round: roundNumber, hints, totalRounds, played });
  if (!pairs) return null;
  return pairs.map(([a, b]) => (b ? { entityA: a, entityB: b } : { entityA: a, entityB: a, bye: true }));
}

/**
 * Swiss round 1.
 *   "seeded" → strongest v weakest, in order: with 10 seeds that is
 *              1v10, 2v9, 3v8, 4v7, 5v6.
 *   "random" → a shuffled draw.
 * An odd field leaves the last entity without an opponent (`bye`).
 */
export function firstRoundSwissPairs(
  orderedEntityIds: string[],
  mode: "seeded" | "random" = "seeded",
  rng: () => number = Math.random,
): { pairs: [string, string][]; bye: string | null } {
  const ids = orderedEntityIds.filter(Boolean);
  if (mode === "random") {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
  }
  const bye = ids.length % 2 === 1 ? ids[ids.length - 1] : null;
  const field = bye ? ids.slice(0, -1) : ids;
  const half = field.length / 2;
  const pairs: [string, string][] = [];
  for (let i = 0; i < half; i++) pairs.push([field[i], field[field.length - 1 - i]]);
  return { pairs, bye };
}

/**
 * Greedy Swiss pairing:
 *   1. Sort by score (points desc, gameDiff, wins).
 *   2. Walk score groups top→bottom; pair with earliest partner not already faced.
 *   3. If odd-length score group and next group exists, float the last player down.
 *   4. If someone can't avoid a rematch, allow the rematch (last resort).
 *   5. Odd number of total players → lowest-scoring un-byed player gets a bye.
 */
export function pairNextRound(standings: PoolStanding[]): PairProposal[] {
  const ordered = [...standings];
  const paired: PairProposal[] = [];
  const used = new Set<string>();

  const tryPair = (i: number, allowRematch = false): boolean => {
    const a = ordered[i];
    for (let j = i + 1; j < ordered.length; j++) {
      const b = ordered[j];
      if (used.has(b.entityId)) continue;
      if (!allowRematch && a.opponents.has(b.entityId)) continue;
      used.add(a.entityId); used.add(b.entityId);
      paired.push({ entityA: a.entityId, entityB: b.entityId });
      return true;
    }
    return false;
  };

  for (let i = 0; i < ordered.length; i++) {
    if (used.has(ordered[i].entityId)) continue;
    if (!tryPair(i, false)) tryPair(i, true);
  }

  const leftover = ordered.filter((s) => !used.has(s.entityId));
  if (leftover.length === 1) {
    paired.push({ entityA: leftover[0].entityId, entityB: leftover[0].entityId, bye: true });
  }
  return paired;
}

/**
 * Pool membership is proven by the pool games already created: in a pool
 * format, every pool-stage game is between two players of the same pool.
 * When entry order is re-saved after the draw (or the display split differs
 * from the generator's), re-deriving pools from order would break the link
 * between standings and the games actually played. So players who already
 * have pool games are grouped by who they played; each connected group keeps
 * a persisted pool_number when present, otherwise the pool most of its
 * members derive to (ties → lowest unused number). Players with no games
 * keep the derived pool.
 */
export function poolsFromGames(
  derived: Map<string, number>,
  entries: Entry[],
  matches: Array<Match & { stage?: string | null; section_number?: number | null }>,
  groupNumber: number,
  isDoubles: boolean,
): Map<string, number> {
  const groupEntries = entries.filter((e) => e.group_number === groupNumber);
  const entityOfMember = new Map<string, string>();
  for (const e of groupEntries) {
    const id = entityIdForEntry(e, isDoubles);
    entityOfMember.set(e.club_member_id, id);
    if (e.partner_member_id) entityOfMember.set(e.partner_member_id, id);
  }
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const pinned = new Map<string, number>(); // entity -> persisted pool
  const games = matches.filter((m) => m.group_number === groupNumber && (m.stage || "group") === "group" && !m.is_bye);
  for (const m of games) {
    const a = entityOfMember.get(m.player_a_member_id || "") ?? entityOfMember.get(m.partner_a_member_id || "");
    const b = entityOfMember.get(m.player_b_member_id || "") ?? entityOfMember.get(m.partner_b_member_id || "");
    if (!a || !b || a === b) continue;
    for (const x of [a, b]) if (!parent.has(x)) parent.set(x, x);
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
    const persisted = m.pool_number ?? m.section_number ?? null;
    if (persisted != null) { pinned.set(a, persisted); pinned.set(b, persisted); }
  }
  if (parent.size === 0) return derived;
  const comps = new Map<string, string[]>();
  for (const x of parent.keys()) {
    const r = find(x);
    comps.set(r, [...(comps.get(r) || []), x]);
  }
  const out = new Map(derived);
  const used = new Set<number>();
  const pick = (members: string[]) => {
    const pin = members.map((m) => pinned.get(m)).find((v) => v != null);
    if (pin != null) return pin;
    const votes = new Map<number, number>();
    for (const m of members) {
      const p = derived.get(m);
      if (p != null) votes.set(p, (votes.get(p) || 0) + 1);
    }
    const ranked = [...votes.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).map(([p]) => p);
    const free = ranked.find((p) => !used.has(p));
    if (free != null) return free;
    let n = 1;
    while (used.has(n)) n++;
    return n;
  };
  // Largest groups choose first so a full pool wins its natural letter.
  for (const members of [...comps.values()].sort((x, y) => y.length - x.length)) {
    const p = pick(members);
    used.add(p);
    for (const m of members) out.set(m, p);
  }
  return out;
}
