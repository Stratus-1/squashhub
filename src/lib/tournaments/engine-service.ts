import { stageShort } from "@/lib/tournaments/historical-pool-progress";
import { swissTable, isPositionSwap } from "./swiss-standings";
import { swissRoundGate } from "./swiss-round-gate";
import { slotTemplate, startState, MIN_ENTRANTS, MAX_ENTRANTS, type CategoryState, type PlayedRound } from "./swiss-positional";
import { gameSetsOf, rankUnits, tieIsMaterial, tieMessage, DEFAULT_TIE_BREAKS, type RankGame, type TieBreakCriterion } from "./tie-breaks";
import { mappingIssues, resolveMapping, seedPools } from "./mapping";
import { poolFixtureIssues } from "./pool-boundaries";
import { proposePairings } from "./paced-knockout";
import { strictSwissPlan, swissStrictFromRound } from "./swiss-no-repeat";
import { sequenceSwissRound } from "./swiss-sequencing";
import { planHintRound, resolveHintRound, type SwissRoundHints } from "./swiss-round-hints";
import { assertTournamentPairingWritable, swissSequencingEnabled, type SwissSequencingPolicy } from "./swiss-sequencing-policy";
import { hybridSwissTable, rrFinishIssues, rrFinishOn, rrFinishRound, rrFinishRepeats, RR_FINISH_FROM_ROUND, TEN_REMAINDER_CHART, tenRemainderSlots, usesTenRemainderChart } from "./swiss-rr-finish";
/**
 * Authoritative tournament engine service (structured architecture).
 *
 * One entry point for GENERATE / PREVIEW PLAYOFFS / CONFIRM PLAYOFFS / EDIT IMPACT.
 * The Beta Builder (create), Structured Editor (edit) and tournament detail (operate)
 * all call these functions against the same persisted spec — no competing generator.
 */
import {
  IntegrityError, assertKnockoutShape, assertStageKinds, bracketOrder, canGenerateStage, contractIssues,
  isDecided, progressionOf, disciplineOf, PAIR_FORMING, perPoolSlots, rankPoolTally, type PoolSlot, nextPow2, roundRobin, snakePools, swissRound,
  type DivisionContract, type FixtureRow, type PlannedStage, type PoolStanding, type SwissTieBreak,
} from "./contract";
import {
  effectiveTransition, planTransition, resolveTransition,
  type QualifierSlot, type SlotPairing, type StageTransition,
} from "./transition";

export interface SpecDivision extends DivisionContract {
  label: string;
  /** Entrant ids in seed order (strongest first). */
  entrants: Array<{ id: string; rank: number | null }>;
  poolLabels?: string[];
  /** Optional division override of TournamentSpec.tieBreaks. */
  tieBreaks?: import("./tie-breaks").TieBreakCriterion[];
  /**
   * Stages the owner deliberately left "Define later" (semi-finals, final, …). Planning
   * targets only: never generated, never advanced into, kept so the admin can configure
   * them once the stage before them has finished.
   */
  deferredStages?: Array<{ stageKey: string; name: string; plannedDate: string | null; plan?: PlannedPlayoff }>;
  /**
   * Tournament group (club_champs group_number) this division's games are stored under. Absent = division order + 1.
   * Cross-league divisions combine several groups: `entryGroups` lists every group whose entries play in it,
   * so each pair keeps its own league identity (standings per league read entries' own group).
   */
  groupNumber?: number;
  entryGroups?: number[];
  /**
   * Organiser round hints for this category (`beta_lifecycle.round_hints`), keyed by round number.
   * Generation follows a hint that fits the field; an unusable one leaves the standard pairing in place.
   */
  roundHints?: SwissRoundHints;
}
/** Stored group_number for a division's games. */
export const divisionGroup = (spec: TournamentSpec, d: SpecDivision) => d.groupNumber ?? spec.divisions.indexOf(d) + 1;
/** Groups whose club_champs_entries form this division. */
export const divisionEntryGroups = (spec: TournamentSpec, d: SpecDivision) => d.entryGroups?.length ? d.entryGroups : [divisionGroup(spec, d)];
export interface TournamentSpec {
  swissSequencing?: SwissSequencingPolicy;
  version: number;
  /**
   * Admin-decided order for tied finishing positions, keyed `${divisionId}/${stageId}` → pool index → unit ids
   * (best first). Only consulted where results are level; never overrides a real difference in wins.
   */
  positionOrders?: Record<string, Record<number, string[]>>;
  /** Tie-break order after wins for pool/round-robin standings and qualification (absent = DEFAULT_TIE_BREAKS). */
  tieBreaks?: import("./tie-breaks").TieBreakCriterion[];
  architecture: "structured";
  tournamentId?: string;
  name: string;
  scope?: unknown;
  divisions: SpecDivision[];
}

export interface EngineFixture extends FixtureRow {
  tournamentId: string;
  roundId: string;
  poolId: string | null;
  /** Knockout inside pools: 1-based pool number (partition only; no pool table/round robin). */
  koPool?: number;
  /** Paced knockout round: named "Round N", never a play-off name inferred from its game count. */
  pacedRound?: boolean;
  slot?: number;
  /** Real court record ID; must be one of the tournament's selected courts (tournament_venues.court_ids). */
  courtId?: number | null;
  /** mapped stages: the matchup in pool-position terms, e.g. "A1+A2 v B1+B2". */
  label?: string;
  /** stage_winners stages: fixed feeder labels persisted as placeholders, e.g. "Winner QF1". */
  placeholderA?: string | null;
  placeholderB?: string | null;
}

const poolId = (div: string, stage: string, i: number) => `${div}:${stage}:pool${i + 1}`;

/** Generate every first-stage fixture for a validated spec. Throws on unresolved contract. */
export function generateFromSpec(spec: TournamentSpec, tournamentId: string): EngineFixture[] {
  const out: EngineFixture[] = [];
  for (const d of spec.divisions) {
    const errs = contractIssues(d).filter((i) => i.level === "error");
    if (errs.length) throw new IntegrityError("contract", `${d.label}: ${errs.map((e) => e.message).join("; ")}`);
    const ordered = [...d.stages].sort((a, b) => a.order - b.order);
    out.push(...generateStage(tournamentId, d, ordered[0]));
    // Later mapped stages that draw from the same entry-seeded pools (e.g. same-evening doubles
    // by pool position) depend on no results, so they are generated now, from the same pools.
    for (const st of ordered.slice(1)) if (st.kind === "mapped" && st.mapping?.source === "seed_pools") out.push(...generateStage(tournamentId, d, st));
  }
  return out;
}

export function generateStage(tid: string, d: SpecDivision, st: PlannedStage): EngineFixture[] {
  const mk = (f: Omit<EngineFixture, "tournamentId" | "divisionId" | "stageId" | "stageKind">): EngineFixture =>
    ({ tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: st.kind, ...f });
  if (st.kind === "pools" || st.kind === "round_robin") {
    const n = st.kind === "pools" ? st.pools ?? 1 : 1;
    let pools: Array<Array<{ id: string }>>;
    if (st.poolMembers?.length) {
      // Organiser-confirmed pools: used exactly as previewed; every entrant must appear exactly once.
      const all = st.poolMembers.flat(), ids = new Set(d.entrants.map((e) => e.id));
      if (st.poolMembers.length !== n || all.length !== ids.size || new Set(all).size !== all.length || all.some((x) => !ids.has(x)))
        throw new IntegrityError("pool_members", `${st.name}: the confirmed pools don't match the current entries — refresh the preview.`);
      pools = st.poolMembers.map((p) => p.map((id) => ({ id })));
    } else {
      const r = snakePools(d.entrants, n);
      r.unranked.forEach((u, i) => r.pools[i % n].push(u)); // placed deterministically after ranked, never given a rank
      pools = r.pools;
    }
    const rows = pools.flatMap((p, pi) => {
      const once = roundRobin(p.map((x) => x.id));
      const perLeg = Math.max(0, ...once.map((m) => m.round));
      const legs = st.legs === 2 ? [...once, ...once.map((m) => ({ round: m.round + perLeg, a: m.b, b: m.a }))] : once;
      return legs.map((m) => ({ pi, row: mk({ roundId: `${st.id}:r${m.round}`, round: m.round, poolId: st.kind === "pools" ? poolId(d.divisionId, st.id, pi) : null, a: m.a, b: m.b }) }));
    });
    // Hard boundary: every pool game stays inside its own pool, with exactly n·(n−1)/2 games per leg.
    const ids = pools.map((p) => p.map((x) => x.id));
    const bad = poolFixtureIssues(ids, rows.map(({ pi, row }) => ({ a: row.a ?? null, b: row.b ?? null, poolIndex: pi })), st.legs === 2 ? 2 : 1);
    if (bad.length) throw new IntegrityError("pool_boundary", `${st.name}: ${bad.join("; ")}.`);
    return rows.map((r) => r.row);
  }
  if (st.kind === "mapped") {
    if (!st.mapping || st.mapping.source !== "seed_pools") throw new IntegrityError("mapping_source", `${st.name}: waits for the finishing positions of an earlier stage.`);
    return mappedFixtures(tid, d, st, st.mapping.positions ?? seedPools(d.entrants, st.mapping.pools, d.seeding.method));
  }
  if (st.kind === "swiss") return swissFirstRound(tid, d, st);
  if (st.kind === "knockout") return knockoutFirstRound(tid, d, st, d.entrants.map((e) => e.id));
  throw new IntegrityError("unsupported_first_stage", `${st.kind} cannot be generated as a first stage yet.`);
}

/** Explicit mapping → fixtures. Cross-pool games belong to the stage (pool_id NULL); the tie is kept in the label. */
export function mappedFixtures(tid: string, d: SpecDivision, st: PlannedStage, positions: string[][]): EngineFixture[] {
  const issues = mappingIssues(st.mapping, st.name);
  if (issues.length) throw new IntegrityError("mapping", issues.join("; "));
  const src = st.mapping!.source === "stage_winners" ? d.stages.find((s) => s.id === st.mapping!.sourceStageId) : null;
  const unitPos = new Map(st.mapping!.units.map((u) => [u.id, u.slots[0]?.position]));
  const feeder = (u: string) => (src ? `${st.mapping!.losers ? "Loser" : "Winner"} ${stageShort(src.name)}${unitPos.get(u)}` : null);
  return resolveMapping(st.mapping!, positions).map((x) => ({
    ...(src ? { placeholderA: feeder(x.a), placeholderB: feeder(x.b) } : {}),
    tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "mapped" as const,
    roundId: `${st.id}:r${x.round}`, round: x.round, poolId: null, slot: x.order, a: x.aId, b: x.bId,
    // Play-off stages carry their real name (Semifinals / Final) so pages and result messages recognise them.
    label: st.mapping!.source === "seed_pools" ? `${x.a} v ${x.b}` : x.label ?? st.name,
  }));
}

/**
 * Swiss round 1 is seeded first v last (1vN, 2vN-1 …), as the clubs run it.
 * With an odd field the lowest seed takes the bye. Later rounds pair by score via swissRound.
 */
export function swissFirstRound(tid: string, d: SpecDivision, st: PlannedStage): EngineFixture[] {
  const ids = d.entrants.map((e) => e.id);
  const mk = (a: string, b: string | null, i: number) => ({
    tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const, roundId: `${st.id}:r1`, round: 1, poolId: null, slot: i + 1, a, b,
  });
  // The organiser's Round 1 hint (positions = the seeding) wins when it fits the field.
  const hinted = d.roundHints ? resolveHintRound({ order: ids, round: 1, hints: d.roundHints, totalRounds: st.swissRounds ?? 1 }) : null;
  if (hinted) return hinted.map(([a, b], i) => mk(a, b, i));
  const bye = ids.length % 2 ? ids.pop()! : null;
  const half = ids.length / 2;
  const pairs: Array<[string, string | null]> = ids.slice(0, half).map((a, i) => [a, ids[ids.length - 1 - i]]);
  if (bye) pairs.push([bye, null]);
  return pairs.map(([a, b], i) => mk(a, b, i));
}

function swissFixtures(tid: string, d: SpecDivision, st: PlannedStage, round: number, players: Array<{ id: string; points: number; seed: number }>, played: Set<string>): EngineFixture[] {
  return swissRound(players, played).map(([a, b], i) => ({
    tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss", roundId: `${st.id}:r${round}`, round, poolId: null, slot: i + 1, a, b,
  }));
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** A bye (no opponent) counts as a win. */
const swissWinner = (f: FixtureRow) => (f.a && !f.b ? f.a : f.winner ?? null);

/**
 * Swiss standings: match wins first, then the stage's tie-breaks (default Buchholz → Sonneborn-Berger),
 * then original seed. Delegates to the shared `swissTable` that the standings page also uses.
 */
export function swissStandings(d: SpecDivision, st: PlannedStage, rows: FixtureRow[]) {
  const mine = rows.filter((f) => f.divisionId === d.divisionId && f.stageId === st.id);
  return hybridSwissTable(d.entrants.map((e) => e.id), mine.map((f) => ({ a: f.a, b: f.b, winner: swissWinner(f), round: f.round ?? null })), st.rrFinish, st.tieBreaks as SwissTieBreak[] | undefined);
}

/**
 * The organiser's hint for the round about to be drawn, resolved to real matchups.
 * Positions come from the standings going into the round, except a parts hint whose run started earlier,
 * which keeps the order its parts were formed from. Null = no hint, or one this field cannot honour.
 */
function hintedSwissRound(d: SpecDivision, st: PlannedStage, round: number, rows: FixtureRow[], mine: FixtureRow[]): Array<[string, string | null]> | null {
  if (!d.roundHints || rrFinishOn(st.rrFinish)) return null;
  const total = st.swissRounds ?? round;
  const plan = planHintRound(d.entrants.length, round, d.roundHints, total);
  if (!plan || plan.issues.length) return null;
  const from = plan.fixedFrom ?? round;
  const order = from <= 1
    ? d.entrants.map((e) => e.id)
    : swissStandings(d, st, rows.filter((f) => (f.round ?? 0) < from)).map((t) => t.id);
  const played = new Set(mine.flatMap((f) => (f.a && f.b ? [pairKey(f.a, f.b)] : [])));
  return resolveHintRound({ order, round, hints: d.roundHints, totalRounds: total, played });
}

/**
 * Next Swiss round from the latest final results. Only ever Round N+1 after Round N is fully final
 * (shared `swissRoundGate`); never skips, never exceeds the configured count. Mirrored server-side.
 */
export function nextSwissRound(tid: string, d: SpecDivision, stageId: string, rows: FixtureRow[], noRepeats = true, policy?: SwissSequencingPolicy): EngineFixture[] {
  assertTournamentPairingWritable(tid);
  const sequencing = swissSequencingEnabled(policy, tid);
  const st = d.stages.find((s) => s.id === stageId);
  if (!st || st.kind !== "swiss") throw new IntegrityError("stage_kind", "Only Swiss stages pair by results.");
  const mine = rows.filter((f) => f.divisionId === d.divisionId && f.stageId === stageId);
  const gate = swissRoundGate(mine, st.swissRounds);
  if (gate.state === "not_started") throw new IntegrityError("prereq", gate.message);
  if (gate.state === "in_progress") throw new IntegrityError("prereq", gate.message);
  if (gate.state === "finished") throw new IntegrityError("swiss_done", gate.message);
  // A saved organiser hint for this round wins over the standard pairing when it fits the field.
  const hinted = hintedSwissRound(d, st, gate.nextRound, rows, mine);
  if (hinted) return hinted.map(([a, b], i) => ({
    tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const,
    roundId: `${st.id}:r${gate.nextRound}`, round: gate.nextRound, poolId: null, slot: i + 1, a, b,
  }));
  if (rrFinishOn(st.rrFinish) && gate.nextRound >= RR_FINISH_FROM_ROUND) {
    const issues = rrFinishIssues(d.entrants.length, st.swissRounds, st.rrFinish.groups);
    if (issues.length) throw new IntegrityError("prereq", issues[0]);
    // Frozen snapshot: standings from Rounds 1–2 only (withdrawn players keep their entrant slot).
    const snapshot = swissStandings(d, st, rows.filter((f) => (f.round ?? 0) <= 2)).map((t) => t.id);
    const repeatsAllowed = usesTenRemainderChart(st.rrFinish, snapshot.length - st.rrFinish.groups * 4);
    if (!repeatsAllowed && rrFinishRepeats(snapshot, st.rrFinish.groups, mine.filter((f) => (f.round ?? 0) <= 2 && f.a && f.b).map((f) => [String(f.a), f.b])).length) {
      throw new IntegrityError("prereq", "The fixed round-robin groups would repeat qualifying opponents; confirm a different grouping before generating Round 3.");
    }
    const plan = rrFinishRound(snapshot, gate.nextRound, st.rrFinish.groups);
    const rest = new Set(plan.remainder);
    const table = swissStandings(d, st, rows).filter((t) => rest.has(t.id));
    const played = new Set(mine.flatMap((f) => f.a && f.b ? [pairKey(f.a, f.b)] : []));
    if (usesTenRemainderChart(st.rrFinish, plan.remainder.length)) {
      // Approved fixed-position chart: repeat opponents are allowed by the organiser.
      const slots = tenRemainderSlots(plan.remainder, gate.nextRound, mine.map((f) => ({ a: f.a ?? null, b: f.b ?? null, winner: swissWinner(f), round: f.round ?? 0 })));
      if (slots.some((s) => !s)) throw new IntegrityError("prereq", "Earlier remainder games are not all decided yet.");
      const chartPart = TEN_REMAINDER_CHART[gate.nextRound].map(([a, b]) => [slots[a - 1] as string, slots[b - 1] as string] as [string, string]);
      return [...plan.pairs, ...chartPart].map(([a, b], i) => ({
        tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const, roundId: `${st.id}:r${gate.nextRound}`, round: gate.nextRound, poolId: null, slot: i + 1, a, b,
      }));
    }
    const swissPart = sequencing ? sequenceSwissRound({ players: table.map((t, i) => ({ ...t, points: isPositionSwap(st.tieBreaks) ? 0 : t.points, seed: i + 1 })), played, round: gate.nextRound, finalRound: st.swissRounds ?? 5, positionOffset: snapshot.length - plan.remainder.length }).pairs : swissRound(table.map((t, i) => ({ id: t.id, points: t.points, seed: i + 1 })), played);
    if (swissPart.some(([a, b]) => b && played.has(pairKey(a, b)))) throw new IntegrityError("prereq", "The players outside the groups cannot be paired without a repeat opponent.");
    return [...plan.pairs, ...swissPart].map(([a, b], i) => ({
      tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const, roundId: `${st.id}:r${gate.nextRound}`, round: gate.nextRound, poolId: null, slot: i + 1, a, b,
    }));
  }
  // Preserve opening-round rules; later Swiss rounds use the current authoritative table,
  // not historical positional templates. Saved rounds are never regenerated here.
  if (sequencing && noRepeats && gate.nextRound >= 3) {
    const table = swissStandings(d, st, rows);
    const played = new Set(mine.flatMap((f) => f.a && f.b ? [pairKey(f.a, f.b)] : []));
    const result = sequenceSwissRound({ players: table.map((t, i) => ({ ...t, points: isPositionSwap(st.tieBreaks) ? 0 : t.points, seed: i + 1 })), played, round: gate.nextRound, finalRound: st.swissRounds ?? gate.nextRound });
    return result.pairs.map(([a, b], i) => ({ tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const, roundId: `${st.id}:r${gate.nextRound}`, round: gate.nextRound, poolId: null, slot: i + 1, a, b }));
  }
  const fixed = fixedPositionRound(d, mine, gate.nextRound, noRepeats);
  if (fixed) return fixed.map(([a, b], i) => ({
    tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "swiss" as const, roundId: `${st.id}:r${gate.nextRound}`, round: gate.nextRound, poolId: null, slot: i + 1, a, b,
  }));
  const table = swissStandings(d, st, rows);
  const played = new Set(mine.filter((f) => f.a && f.b).map((f) => pairKey(f.a!, f.b!)));
  return swissFixtures(tid, d, st, gate.nextRound, table.map((t, i) => ({ id: t.id, points: isPositionSwap(st.tieBreaks) ? 0 : t.points, seed: i + 1 })), played);
}

/**
 * Fixed-position (SportyHQ-style) pairing for the next round. Replays every saved round against the
 * slot template from seed order: winner → better slot, loser → worse slot, bye keeps its slot.
 * Returns null (caller falls back to score-based pairing) when the field is outside 8–32 or any saved
 * round does not match the template exactly — e.g. tournaments whose earlier rounds were drawn dynamically.
 */
/** Positional template for round r with bye fairness only (nobody sits out twice); matches the preview grid. */
function byeFairPlan(state: CategoryState, r: number): { pairs: Array<{ a: number; b: number }>; bye: number | null } {
  const n = state.occupants.length;
  const tpl = slotTemplate(n, r);
  const pairs = tpl.pairs.map((p) => ({ a: p.a, b: p.b }));
  let bye = tpl.bye;
  const had = new Set(state.history.map((h) => h.bye).filter(Boolean) as string[]);
  if (bye != null && had.has(state.occupants[bye - 1])) {
    for (let sl = n; sl >= 1; sl--) {
      if (had.has(state.occupants[sl - 1])) continue;
      const pi = pairs.findIndex((p) => p.a === sl || p.b === sl);
      if (pi < 0) break;
      const p = pairs[pi], other = p.a === sl ? p.b : p.a;
      pairs[pi] = { a: Math.min(other, bye), b: Math.max(other, bye) };
      bye = sl; break;
    }
  }
  return { pairs: pairs.sort((x, y) => x.a - y.a), bye };
}

export function fixedPositionRound(d: SpecDivision, mine: FixtureRow[], nextRound: number, noRepeats = true): Array<[string, string | null]> | null {
  const seeds = d.entrants.map((e) => e.id);
  const n = seeds.length;
  if (n < MIN_ENTRANTS || n > MAX_ENTRANTS) return null;
  let state: CategoryState = startState(seeds);
  const k = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const asPlan = (pairs: Array<{ a: number; b: number }>, bye: number | null) => ({ pairs, bye });
  for (let r = 1; r < nextRound; r++) {
    const saved = mine.filter((f) => (f.round ?? 1) === r);
    const occ = state.occupants;
    const raw = slotTemplate(n, r);
    // Accept rounds drawn by the raw template (older draws) or the bye-fair template (no repeat byes).
    const candidates = [asPlan(raw.pairs, raw.bye), byeFairPlan(state, r)];
    // Adjusted saved rounds remain authoritative: replay their actual occupants, never redraw history.
    if (noRepeats && r >= swissStrictFromRound(n)) {
      const pos = new Map(occ.map((id, i) => [id, i + 1]));
      const pairs = saved.flatMap((f) => {
        const a = f.a ? pos.get(f.a) : undefined, b = f.b ? pos.get(f.b) : undefined;
        return a && b ? [{ a: Math.min(a, b), b: Math.max(a, b) }] : [];
      });
      const by = saved.find((f) => f.a && !f.b);
      const bye = by?.a ? pos.get(by.a) ?? null : null;
      const slots = pairs.flatMap((p) => [p.a, p.b]).concat(bye == null ? [] : [bye]);
      if (slots.length === n && new Set(slots).size === n) candidates.unshift({ pairs, bye });
    }
    const byKey = new Map(saved.filter((f) => f.a && f.b).map((f) => [k(f.a!, f.b!), f]));
    const byeRow = saved.find((f) => f.a && !f.b);
    const tpl = candidates.find((c) => c.pairs.length === byKey.size && c.pairs.every((p) => byKey.has(k(occ[p.a - 1], occ[p.b - 1])))
      && (c.bye == null || !byeRow || byeRow.a === occ[c.bye - 1]));
    if (!tpl) return null;
    const next = [...occ];
    const played: PlayedRound = { round: r, pairs: [], bye: tpl.bye != null ? occ[tpl.bye - 1] : null };
    for (const p of tpl.pairs) {
      const A = occ[p.a - 1], B = occ[p.b - 1];
      const w = swissWinner(byKey.get(k(A, B))!);
      if (w !== A && w !== B) return null;
      next[p.a - 1] = w; next[p.b - 1] = w === A ? B : A;
      played.pairs.push({ a: A, b: B, winner: w });
    }
    state = { occupants: next, history: [...state.history, played] };
  }
  // Next round: positional template with bye fairness (nobody gets a second bye).
  const plan = byeFairPlan(state, nextRound);
  const occ = state.occupants;
  if (noRepeats && nextRound >= swissStrictFromRound(n)) {
    const strict = strictSwissPlan({ occupants: occ, round: nextRound, preferred: plan.pairs, bye: plan.bye,
      history: mine.map((f) => ({ a: f.a, b: f.b, round: f.round ?? 1 })) });
    if (!strict.ready) throw new IntegrityError("swiss_repeat", strict.issue ?? "Swiss pairing is not ready.");
    const pairs: Array<[string, string | null]> = strict.pairs.map((p) => [occ[p.a - 1], occ[p.b - 1]]);
    if (strict.bye != null) pairs.push([occ[strict.bye - 1], null]);
    return pairs;
  }
  const pairs: Array<[string, string | null]> = plan.pairs.map((p) => [occ[p.a - 1], occ[p.b - 1]]);
  if (plan.bye != null) pairs.push([occ[plan.bye - 1], null]);
  return pairs;
}

/** Organiser-confirmed pairings must be real, distinct entrants of the right field/pool — never guessed or repaired. */
function assertConfirmedPairs(stage: string, pairs: Array<[string, string]>, allowed: (id: string, k: number) => boolean) {
  const used = pairs.flat();
  if (used.some((id) => !id) || pairs.some(([a, b]) => a === b) || new Set(used).size !== used.length || used.some((id, k) => !allowed(id, k)))
    throw new IntegrityError("pool_members", `${stage}: the Round 1 matches you confirmed don't match the current entries or pools — refresh and check them.`);
}

function knockoutFirstRound(tid: string, d: SpecDivision, st: PlannedStage, seeded: Array<string | null>): EngineFixture[] {
  if (st.paced?.perPool && st.poolMembers?.length) {
    // Knockout inside pools: elimination within each pool only — never round robin, never across pools.
    const rank = new Map(seeded.filter(Boolean).map((id, i) => [id as string, i + 1]));
    const all = st.poolMembers.flat();
    if (all.length !== rank.size || new Set(all).size !== all.length || all.some((x) => !rank.has(x)))
      throw new IntegrityError("pool_members", `${st.name}: the confirmed pools don't match the current entries — refresh the preview.`);
    let slot = 0;
    const confirmed = st.paced.poolPairs;
    if (confirmed) {
      const poolOf = new Map(st.poolMembers.flatMap((m, pi) => m.map((id) => [id, pi] as [string, number])));
      const tagged = confirmed.flatMap((ps, pi) => ps.map((p) => ({ p, pi })));
      // Both players must belong to the pool the match sits in — pools never meet before the play-off.
      assertConfirmedPairs(st.name, tagged.map((t) => t.p), (id, k) => poolOf.get(id) === tagged[Math.floor(k / 2)].pi);
    }
    return st.poolMembers.flatMap((members, pi) => {
      const pairs: Array<[string, string]> = confirmed ? (confirmed[pi] ?? [])
        : proposePairings(members.map((id) => ({ id, rank: rank.get(id)! })), st.paced!.perPool![pi] ?? 0, st.paced!.pairing).pairs.map(([a, b]) => [a.id, b.id]);
      return pairs.map(([a, b]) => ({ tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "knockout" as const, roundId: `${st.id}:r1`, round: 1, poolId: null, koPool: pi + 1, pacedRound: true, slot: ++slot, a, b }));
    });
  }
  if (st.paced && (st.paced.count > 0 || st.paced.pairs)) {
    // Paced knockout: only this round's matches; nobody else is drawn or eliminated.
    const field = seeded.filter(Boolean).map((id, i) => ({ id: id as string, rank: i + 1 }));
    const ids = new Set(field.map((f) => f.id));
    if (st.paced.pairs) assertConfirmedPairs(st.name, st.paced.pairs, (id) => ids.has(id));
    const pairs: Array<[string, string]> = st.paced.pairs ?? proposePairings(field, st.paced.count, st.paced.pairing).pairs.map(([a, b]) => [a.id, b.id]);
    return pairs.map(([a, b], i) => ({ tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "knockout" as const, roundId: `${st.id}:r1`, round: 1, poolId: null, pacedRound: true, slot: i + 1, a, b }));
  }
  if (st.bottomBracket && st.drawSize) {
    // Top bracket = seeds 1..N (koPool 1); bottom bracket = seeds N+1..2N (koPool 2). Brackets never meet.
    const n = st.drawSize;
    if (seeded.filter(Boolean).length < n * 2) throw new IntegrityError("top_n", `${st.name}: the bottom bracket needs ${n * 2} players.`);
    return [0, 1].flatMap((bi) => bracketRows(tid, d, st, seeded.slice(bi * n, bi * n + n), n, bi + 1, bi * (n / 2)));
  }
  return bracketRows(tid, d, st, seeded, st.drawSize ?? nextPow2(seeded.length));
}

function bracketRows(tid: string, d: SpecDivision, st: PlannedStage, seeded: Array<string | null>, size: number, koPool?: number, slotOffset = 0): EngineFixture[] {
  const order = bracketOrder(size);
  const at = (seed: number) => seeded[seed - 1] ?? null;
  const rows: EngineFixture[] = [];
  for (let i = 0; i < order.length; i += 2) {
    rows.push({ tournamentId: tid, divisionId: d.divisionId, stageId: st.id, stageKind: "knockout", roundId: `${st.id}:r1`, round: 1, poolId: null, ...(koPool ? { koPool } : {}), slot: slotOffset + i / 2 + 1, a: at(order[i]), b: at(order[i + 1]) });
  }
  assertKnockoutShape(rows);
  return rows;
}

export interface PreviewPair { slot: number; a: string | null; b: string | null; aSlot: QualifierSlot | null; bSlot: QualifierSlot | null }
export interface PlayoffPreview {
  ok: boolean; reason?: string; stage: PlannedStage;
  /** Resolved pairings (null participants until the source stage is complete). */
  qualifiers: PreviewPair[];
  /** Structure-only mapping, available before any result exists. */
  slots: SlotPairing[];
  transition: StageTransition | null;
  poolLabels?: string[];
  /** true once every slot has resolved to an actual participant. */
  resolved: boolean;
}

/** The source stage a qualifier stage draws from. */
export const sourceStageOf = (d: SpecDivision, stage: PlannedStage) => d.stages.find((s) => s.order === stage.order - 1) ?? null;

/** Structure-only mapping preview: qualifier slots, no results needed. Never writes. */
export function previewTransition(d: SpecDivision, stageId: string): { stage: PlannedStage; source: PlannedStage; transition: StageTransition; slots: SlotPairing[]; poolCount: number } {
  const stage = d.stages.find((s) => s.id === stageId);
  if (!stage) throw new IntegrityError("no_stage", `Stage ${stageId} is not in ${d.label}.`);
  const source = sourceStageOf(d, stage);
  if (!source) throw new IntegrityError("no_source", `${stage.name} has no earlier stage to take qualifiers from.`);
  const transition = effectiveTransition(stage, source);
  const poolCount = source.kind === "pools" ? source.pools ?? 1 : 1;
  return { stage, source, transition, poolCount, slots: planTransition(transition, poolCount) };
}

/** Pure preview of who would qualify and meet whom. Never writes. */
export function previewPlayoffs(d: SpecDivision, stageId: string, standings: PoolStanding[], existing: FixtureRow[]): PlayoffPreview {
  const { stage, transition, slots, poolCount } = previewTransition(d, stageId);
  void poolCount;
  const base = { stage, slots, transition, poolLabels: d.poolLabels, resolved: false };
  const prereq = existing.filter((f) => f.divisionId === d.divisionId && d.stages.find((s) => s.id === f.stageId)!.order < stage.order);
  const gate = canGenerateStage({ stage, prerequisite: prereq, existing: existing.filter((f) => f.divisionId === d.divisionId), ownerConfirmed: true });
  const qualifiers = resolveTransition(slots, standings, d.divisionId)
    .map((p) => ({ slot: p.slot, a: p.aId, b: p.bId, aSlot: p.a, bSlot: p.b }));
  const resolved = qualifiers.every((q) => (!q.aSlot || q.a) && (!q.bSlot || q.b));
  if (!gate.ok) return { ...base, ok: false, reason: (gate as { reason: string }).reason, qualifiers, resolved };
  if (!resolved) return { ...base, ok: false, reason: "Not every qualifying place is filled yet.", qualifiers, resolved };
  return { ...base, ok: true, qualifiers, resolved: true };
}

/** Owner confirmed (or automatic mode): create the knockout stage exactly as previewed. */
export function confirmPlayoffs(tid: string, d: SpecDivision, preview: PlayoffPreview, opts: { ownerConfirmed: boolean; existing: FixtureRow[] }): EngineFixture[] {
  if (!preview.ok) throw new IntegrityError("preview_blocked", preview.reason ?? "Preview not valid.");
  if (preview.stage.generation !== "automatic" && !opts.ownerConfirmed) throw new IntegrityError("needs_confirmation", "Owner must confirm the play-off preview.");
  if (opts.existing.some((f) => f.divisionId === d.divisionId && f.stageId === preview.stage.id))
    throw new IntegrityError("exists", "This play-off stage already exists.");
  const rows: EngineFixture[] = preview.qualifiers.map((q) => ({
    tournamentId: tid, divisionId: d.divisionId, stageId: preview.stage.id, stageKind: preview.stage.kind,
    roundId: `${preview.stage.id}:r1`, round: 1, poolId: null, slot: q.slot, a: q.a, b: q.b,
  }));
  assertStageKinds(d.stages, rows);
  assertKnockoutShape(rows);
  return rows;
}

/* ───────── Edit impact ───────── */

export type ChangeKind = "label" | "schedule" | "structural";
export interface EditImpact {
  kind: "none" | "safe" | "structural";
  changes: Array<{ divisionId: string; kind: ChangeKind; what: string }>;
  blocked: boolean;
  lockedReasons: string[];
  affectedDivisions: string[];
}

const structuralKey = (d: SpecDivision) => JSON.stringify({
  unit: d.unit, seeding: d.seeding, entrants: d.entrants.map((e) => e.id),
  stages: d.stages.map((s) => ({ id: s.id, order: s.order, kind: s.kind, discipline: s.discipline, progression: s.progression, pools: s.pools, poolSize: s.poolSize, drawSize: s.drawSize, swissRounds: s.swissRounds, qualify: s.qualify, legs: s.legs, tieBreaks: s.tieBreaks, thirdPlace: s.thirdPlace, bottomBracket: s.bottomBracket, rrFinish: s.rrFinish ?? null })),
});
const scheduleKey = (d: SpecDivision) => JSON.stringify(d.stages.map((s) => [s.id, s.schedule]));

/** Classify an edit. Structural edits over decided fixtures are blocked. */
export function classifyEdit(before: TournamentSpec, after: TournamentSpec, fixtures: FixtureRow[]): EditImpact {
  const changes: EditImpact["changes"] = [];
  const lockedReasons: string[] = [];
  const affected = new Set<string>();
  const bMap = new Map(before.divisions.map((d) => [d.divisionId, d]));
  for (const a of after.divisions) {
    const b = bMap.get(a.divisionId);
    if (!b) { changes.push({ divisionId: a.divisionId, kind: "structural", what: "new division" }); affected.add(a.divisionId); continue; }
    if (a.label !== b.label || JSON.stringify(a.poolLabels ?? []) !== JSON.stringify(b.poolLabels ?? []))
      changes.push({ divisionId: a.divisionId, kind: "label", what: "renamed" });
    if (scheduleKey(a) !== scheduleKey(b)) {
      changes.push({ divisionId: a.divisionId, kind: "schedule", what: "dates/deadlines changed" });
      for (const s of a.stages) {
        const old = b.stages.find((x) => x.id === s.id);
        if (old && JSON.stringify(old.schedule) !== JSON.stringify(s.schedule) &&
          fixtures.some((f) => f.divisionId === a.divisionId && f.stageId === s.id && isDecided(f)) && s.schedule.rule === "fixed")
          lockedReasons.push(`${a.label} · ${s.name}: some games are already played; only unplayed games get the new date.`);
      }
    }
    if (structuralKey(a) !== structuralKey(b)) {
      changes.push({ divisionId: a.divisionId, kind: "structural", what: "format/pools/rounds/qualification/entrants changed" });
      const divFx = fixtures.filter((f) => f.divisionId === a.divisionId);
      const started = new Set(divFx.map((f) => f.stageId));
      const sk = (s: PlannedStage) => JSON.stringify({ ...JSON.parse(structuralKey({ ...a, stages: [s] } as SpecDivision)).stages[0], order: undefined });
      const touched = new Set<string>();
      for (const s of [...a.stages, ...b.stages]) {
        const x = a.stages.find((y) => y.id === s.id), y = b.stages.find((z) => z.id === s.id);
        if (!x || !y || x.order !== y.order || sk(x) !== sk(y)) touched.add(s.id);
      }
      const entrantsChanged = JSON.stringify(a.entrants.map((e) => e.id)) !== JSON.stringify(b.entrants.map((e) => e.id)) || a.unit !== b.unit || JSON.stringify(a.seeding) !== JSON.stringify(b.seeding);
      const lockedStages = [...touched].filter((id) => started.has(id));
      const futureOnly = !entrantsChanged && started.size > 0 && lockedStages.length === 0;
      if (!futureOnly) affected.add(a.divisionId);
      const decided = divFx.filter(isDecided);
      if (lockedStages.length) lockedReasons.push(`${a.label}: stage(s) with games already created can't be moved, removed or reconfigured. Structure is locked.`);
      else if (!futureOnly && decided.length) lockedReasons.push(`${a.label}: ${decided.length} completed game(s) would be invalidated. Structure is locked.`);
    }
  }
  for (const b of before.divisions) if (!after.divisions.some((a) => a.divisionId === b.divisionId)) {
    changes.push({ divisionId: b.divisionId, kind: "structural", what: "division removed" }); affected.add(b.divisionId);
    if (fixtures.some((f) => f.divisionId === b.divisionId && isDecided(f))) lockedReasons.push(`${b.label}: has results and cannot be removed.`);
  }
  const structural = changes.some((c) => c.kind === "structural");
  const blocked = structural && lockedReasons.some((r) => r.includes("locked") || r.includes("cannot be removed"));
  return { kind: changes.length === 0 ? "none" : structural ? "structural" : "safe", changes, blocked, lockedReasons, affectedDivisions: [...affected] };
}

/** Targeted regeneration: only affected, fully-unplayed divisions are rebuilt; everything else is kept verbatim. */
export function applyEdit(after: TournamentSpec, impact: EditImpact, fixtures: EngineFixture[], tid: string) {
  if (impact.blocked) throw new IntegrityError("locked", impact.lockedReasons.join(" "));
  const keep = fixtures.filter((f) => !impact.affectedDivisions.includes(f.divisionId));
  const removeIds = fixtures.filter((f) => impact.affectedDivisions.includes(f.divisionId)).map((f) => f.id!).filter(Boolean);
  const create = generateFromSpec({ ...after, divisions: after.divisions.filter((d) => impact.affectedDivisions.includes(d.divisionId)) }, tid);
  return { keep, removeIds, create };
}

/** Round-trip helpers so the editor reopens exactly what was saved. */
export const serializeSpec = (s: TournamentSpec) => JSON.parse(JSON.stringify(s)) as TournamentSpec;
export const isStructured = (t: { builder_architecture?: string | null }) => t.builder_architecture === "structured";

/* ───────── Multi-stage progression (same engine, no second generator) ───────── */

const unitPlayers = (u: string) => u.split("+");

/** Stage table: wins per unit in one stage, ties broken by the given seed order. */
export function stageTable(stageId: string, rows: FixtureRow[], seedOrder: string[], swiss?: { tieBreaks?: readonly string[] | null }): Array<{ id: string; wins: number }> {
  if (swiss) {
    // Swiss stages rank by the SAME table the Final standing column shows (points, then Buchholz etc.).
    const games = rows.filter((x) => x.stageId === stageId);
    const ids = [...new Set([...seedOrder, ...games.flatMap((g) => [g.a, g.b]).filter(Boolean) as string[]])].filter((id) => games.some((g) => g.a === id || g.b === id));
    return swissTable(ids, games.map((g) => ({ a: g.a, b: g.b, winner: g.a && !g.b ? g.a : g.winner ?? null, round: g.round ?? null })), swiss.tieBreaks ?? null).map((r) => ({ id: r.id, wins: r.wins }));
  }
  const t = new Map<string, number>();
  for (const f of rows.filter((x) => x.stageId === stageId)) {
    for (const u of [f.a, f.b]) if (u && !t.has(u)) t.set(u, 0);
    const w = f.a && !f.b ? f.a : f.winner;
    if (w) t.set(w, (t.get(w) ?? 0) + 1);
  }
  const seed = (id: string) => { const i = seedOrder.indexOf(id); return i < 0 ? 1e9 : i; };
  return [...t.entries()].map(([id, wins]) => ({ id, wins })).sort((x, y) => y.wins - x.wins || seed(x.id) - seed(y.id));
}

/** Per-player points across the given stages; a pair's win counts for both partners. */
export function playerPoints(stageIds: string[], rows: FixtureRow[]): Map<string, number> {
  const pts = new Map<string, number>();
  for (const f of rows.filter((x) => stageIds.includes(x.stageId))) {
    for (const u of [f.a, f.b]) if (u) for (const p of unitPlayers(u)) if (!pts.has(p)) pts.set(p, 0);
    const w = f.a && !f.b ? f.a : f.winner;
    if (w) for (const p of unitPlayers(w)) pts.set(p, (pts.get(p) ?? 0) + 1);
  }
  return pts;
}

/** Form doubles pairs from a ranked list of players. */
export function formPairs(ranked: string[], method: "fold" | "positions" | "manual", manual?: string[][]): string[] {
  if (method === "manual") {
    if (!manual?.length) throw new IntegrityError("pairs_missing", "Set the pairs before starting this stage.");
    const used = manual.flat();
    if (new Set(used).size !== used.length || manual.some((p) => p.length !== 2)) throw new IntegrityError("pairs_invalid", "Each player must be in exactly one pair of two.");
    const missing = ranked.filter((r) => !used.includes(r));
    const extra = used.filter((u) => !ranked.includes(u));
    if (missing.length || extra.length) throw new IntegrityError("pairs_invalid", "The pairs must use exactly the players from the previous stage.");
    return manual.map((p) => p.join("+"));
  }
  if (ranked.length % 2) throw new IntegrityError("odd_pairs", `${ranked.length} players can't all be paired.`);
  const out: string[] = [];
  if (method === "positions") for (let i = 0; i < ranked.length; i += 2) out.push(`${ranked[i]}+${ranked[i + 1]}`);
  else for (let i = 0; i < ranked.length / 2; i++) out.push(`${ranked[i]}+${ranked[ranked.length - 1 - i]}`);
  return out;
}

const stageFinished = (st: PlannedStage, rows: FixtureRow[]) => {
  const r = rows.filter((f) => f.stageId === st.id);
  if (!r.length || !r.every((f) => isDecided(f) || !f.a || !f.b)) return false;
  if (st.kind === "swiss") return Math.max(...r.map((f) => f.round ?? 1)) >= (st.swissRounds ?? 1);
  return true;
};

/**
 * Resolve "top N from EACH pool" into stable slots, each from its own pool's standings only
 * (the same tie-break engine the play-offs use). Order: all 1st places by pool, then all 2nd places…
 * Refuses while any source pool is unfinished — slots are never filled early.
 */
export function perPoolQualifiers(prev: PlannedStage, rows: FixtureRow[], top: number, criteria: TieBreakCriterion[] = DEFAULT_TIE_BREAKS): Array<PoolSlot & { id: string }> {
  if (prev.kind !== "pools") throw new IntegrityError("per_pool_source", `${prev.name} has no pools.`);
  const mine = rows.filter((f) => f.stageId === prev.id);
  if (!stageFinished(prev, rows)) throw new IntegrityError("prereq", `${prev.name} is not finished.`);
  const pools = prev.pools ?? 1;
  const tables: string[][] = [];
  for (let i = 0; i < pools; i++) {
    // Same tie-break engine as standings and mapped play-offs (byes count as a win).
    const units: string[] = []; const games: RankGame[] = [];
    for (const f of mine.filter((x) => (x.pool ?? 1) === i + 1)) {
      for (const u of [f.a, f.b]) if (u && !units.includes(u)) units.push(u);
      if (f.a && f.b) games.push({ a: f.a, b: f.b, winner: f.winner ?? null, ...gameSetsOf({ score: f.score }) });
    }
    const byes = new Map<string, number>();
    for (const f of mine.filter((x) => (x.pool ?? 1) === i + 1 && x.a && !x.b)) byes.set(f.a!, (byes.get(f.a!) ?? 0) + 1);
    const r = rankUnits(units, games, criteria, [], byes);
    const t = r.ties.find((x) => tieIsMaterial(x, (p) => p <= top));
    if (t) throw new IntegrityError("tie", tieMessage(`Pool ${String.fromCharCode(65 + i)}`, t, criteria));
    const ranked = r.order;
    if (ranked.length < top) throw new IntegrityError("top_exceeds_pool", `Pool ${String.fromCharCode(65 + i)} has only ${ranked.length} — can't take top ${top}.`);
    tables.push(ranked);
  }
  const out = perPoolSlots(prev, top).map((s) => ({ ...s, id: tables[s.poolIndex][s.position - 1] }));
  if (new Set(out.map((o) => o.id)).size !== out.length) throw new IntegrityError("duplicate_slot", "A participant would fill two qualifier slots.");
  return out;
}

export interface NextStagePlan { stage: PlannedStage; entrants: Array<{ id: string; rank: number }>; fixtures: EngineFixture[] }

/**
 * Next non-qualifier stage (everyone continues / form pairs). Qualifier stages use the play-off path.
 * Seeds the new stage from the previous stage (or cumulative points when carrying forward).
 */
export function nextStageFixtures(tid: string, d: SpecDivision, stageId: string, rows: FixtureRow[], opts: { ownerConfirmed: boolean; pairs?: string[][] }): NextStagePlan {
  const stage = d.stages.find((s) => s.id === stageId);
  if (!stage || stage.order === 0) throw new IntegrityError("no_stage", "Unknown later stage.");
  const p = progressionOf(stage);
  if (p.mode === "qualifiers") throw new IntegrityError("use_playoffs", "This stage takes qualifiers — use the play-off preview.");
  const errs = contractIssues(d).filter((i) => i.level === "error" && i.stageId === stage.id);
  if (errs.length) throw new IntegrityError("contract", errs.map((e) => e.message).join("; "));
  const div = rows.filter((f) => f.divisionId === d.divisionId);
  if (div.some((f) => f.stageId === stage.id)) throw new IntegrityError("exists", `${stage.name} already has games.`);
  const prev = d.stages.find((s) => s.order === stage.order - 1)!;
  if (!stageFinished(prev, div)) throw new IntegrityError("prereq", `${prev.name} is not finished.`);
  if (stage.generation !== "automatic" && !opts.ownerConfirmed) throw new IntegrityError("needs_confirmation", "Owner must confirm before the next stage is created.");
  const seedOrder = d.entrants.map((e) => e.id);
  const earlier = d.stages.filter((s) => s.order < stage.order).map((s) => s.id);
  // 1. Rank the previous stage (optionally by points carried across earlier stages).
  const prevTable = stageTable(prev.id, div, seedOrder, prev.kind === "swiss" ? { tieBreaks: prev.tieBreaks } : undefined).map((x) => x.id);
  let ranked = prevTable;
  if (p.standings === "carry") {
    const pts = playerPoints(earlier, div);
    const score = (u: string) => unitPlayers(u).reduce((n, x) => n + (pts.get(x) ?? 0), 0);
    ranked = [...prevTable].sort((x, y) => score(y) - score(x) || prevTable.indexOf(x) - prevTable.indexOf(y));
  }
  // 2. Who continues.
  if (p.mode === "top_n" && p.perPool) {
    ranked = perPoolQualifiers(prev, div, p.top ?? 0, d.tieBreaks ?? DEFAULT_TIE_BREAKS).map((q) => q.id);
  } else if (p.mode === "top_n") {
    if (!p.top || p.top > ranked.length) throw new IntegrityError("top_n", `Only ${ranked.length} can continue from ${prev.name}.`);
    ranked = ranked.slice(0, p.top);
  }
  // 3. Participant shape for THIS stage's own discipline — never implicit.
  const dPrev = disciplineOf(d, prev), dCur = disciplineOf(d, stage);
  let units: string[];
  if (dPrev === "singles" && dCur === "doubles") {
    if (!p.pairing || !PAIR_FORMING.includes(p.pairing)) throw new IntegrityError("pairs_model", "Choose how pairs are formed before starting this stage.");
    units = formPairs(ranked, p.pairing as "fold" | "positions" | "manual", opts.pairs);
  } else if (dPrev === "doubles" && dCur === "singles") {
    if (p.pairing !== "split") throw new IntegrityError("split_model", "Choose how pairs become singles players before starting this stage.");
    units = ranked.flatMap(unitPlayers);
  } else units = ranked;
  const entrants = units.map((id, i) => ({ id, rank: i + 1 }));
  const fixtures = generateStage(tid, { ...d, entrants }, stage);
  assertStageKinds(d.stages, fixtures);
  return { stage, entrants, fixtures };
}

/** Final standings per player: last stage only, or points added up across every stage. */
export function finalStandings(d: SpecDivision, rows: FixtureRow[]): Array<{ id: string; points: number; position: number }> {
  const div = rows.filter((f) => f.divisionId === d.divisionId);
  const ordered = [...d.stages].sort((a, b) => a.order - b.order);
  const ids = d.finalStandings === "cumulative" ? ordered.map((s) => s.id) : [ordered[ordered.length - 1].id];
  const pts = playerPoints(ids, div);
  const seed = d.entrants.flatMap((e) => unitPlayers(e.id));
  return [...pts.entries()].sort((x, y) => y[1] - x[1] || seed.indexOf(x[0]) - seed.indexOf(y[0])).map(([id, points], i) => ({ id, points, position: i + 1 }));
}

/** What the builder captured for a later play-off stage (planning only — never generated from on its own). */
export interface PlannedPlayoff { pairing?: string | null; mode?: string | null; date?: string | null; deadline?: string | null; from?: string | null; to?: string | null; courtIds?: number[];
  /** "Start this stage": auto = when the previous stage is complete; confirm = organiser confirms. Unset = confirm. */
  trigger?: "auto" | "confirm" | null }
