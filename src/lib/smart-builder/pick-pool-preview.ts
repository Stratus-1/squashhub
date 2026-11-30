import { defaultPools, NO_PARTNER_ERROR, orderUnits, rankingIssue, unitsFor, type RegLite } from "./step-draw";
import type { PoolAllocationMode } from "../tournaments/pools";

/**
 * Read-only pool projection from selected entrants; never invent doubles partners.
 * Complete pairs are placed; players still without a partner are listed in `waiting` (not placed),
 * and the draw itself stays blocked by the generator until every pair is complete.
 */
export function pickPoolPreview(input: {
  ids: string[]; pairs: Array<[string, string]>; registrations: RegLite[];
  group: number; groups: number; doubles: boolean; pools: number;
  seeding: string | null; scope: string | null; points: Map<string, number | null>;
  ladder: Map<string, number | null>; order?: string[]; mode: PoolAllocationMode;
}) {
  const regs = input.ids.map((id): RegLite => {
    const saved = input.registrations.find((r) => r.club_member_id === id);
    const partner = input.pairs.find((p) => p.includes(id))?.find((p) => p !== id);
    return { club_member_id: id, partner_member_id: partner ?? saved?.partner_member_id ?? null,
      division_partners: partner ? { [String(input.group)]: partner } : saved?.division_partners,
      status: "confirmed", division_choices: [input.group] };
  });
  const field = unitsFor(regs, input.group, input.groups, input.doubles);
  const seeding = input.seeding === "ranking" || input.seeding === "ladder" || input.seeding === "random" ? input.seeding : "entry_order";
  const waiting = field.unpaired;
  const issue = field.errors.find((e) => e !== NO_PARTNER_ERROR) ?? (seeding === "ranking" ? rankingIssue(field.units, input.scope, input.points) : null);
  if (issue) return { pools: Array.from({ length: input.pools }, () => [] as typeof field.units), issue, waiting };
  let units = orderUnits(field.units, seeding, { seed: 1 + input.group, points: input.points, ladder: input.ladder });
  if (input.order?.length) {
    const order = input.order;
    const at = (id: string) => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
    const rank = (u: typeof units[number]) => Math.min(at(u.member), u.partner ? at(u.partner) : Infinity);
    units = [...units].sort((a, b) => rank(a) - rank(b));
  }
  const byId = new Map(units.map((u) => [u.partner ? `${u.member}+${u.partner}` : u.member, u]));
  return { pools: defaultPools(units, input.pools, input.mode).map((pool) => pool.flatMap((id) => {
    const unit = byId.get(id); return unit ? [unit] : [];
  })), issue: null as string | null, waiting };
}
/** Apply a saved manual pool arrangement to the current entries: keep saved spots, drop withdrawn entries, add new ones to the smallest pool. */
export function resolvePoolPairIds(saved: string[][], current: string[]): string[][] {
  const pairKey = (id: string) => id.split("+").sort().join("+");
  const byPair = new Map(current.map((id) => [pairKey(id), id]));
  return saved.map((pool) => pool.map((id) => byPair.get(pairKey(id)) ?? id));
}

export function applyManualPools(calculated: string[][], saved: string[][] | undefined | null): string[][] {
  if (!saved || saved.length !== calculated.length) return calculated;
  const all = calculated.flat(); const live = new Set(all);
  const pools = resolvePoolPairIds(saved, all).map((p) => p.filter((id) => live.has(id)));
  const placed = new Set(pools.flat());
  for (const id of all) if (!placed.has(id)) { let k = 0; pools.forEach((p, i) => { if (p.length < pools[k].length) k = i; }); pools[k].push(id); placed.add(id); }
  return pools;
}

/** Move one entry to a pool (optionally before another entry); everything else keeps its place. */
export function moveInPools(pools: string[][], id: string, to: number, beforeId?: string): string[][] {
  const next = pools.map((p) => p.filter((x) => x !== id));
  const i = beforeId ? next[to].indexOf(beforeId) : -1;
  next[to].splice(i < 0 ? next[to].length : i, 0, id);
  return next;
}
