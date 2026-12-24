import { entityIdForEntry, type Entry } from "@/lib/swiss-pairing";

const identity = (entry: Entry, doubles: boolean) => doubles && entry.partner_member_id
  ? [entry.club_member_id, entry.partner_member_id].sort().join("+")
  : entry.club_member_id;

/** Saved allocations are the pre-draw display authority only; live pools stay factual. */
export function standingsPoolCount(legacyCount: number, persistedCount: number, saved: string[][] | undefined, hasPoolGames: boolean) {
  return Math.max(1, legacyCount || 1, persistedCount || 1, hasPoolGames ? 1 : saved?.length || 1);
}

/** Read-only pre-draw projection; saved games must always retain their actual pools. */
export function plannedStandingsPools(entries: Entry[], group: number, doubles: boolean, saved: string[][] | undefined, poolCount: number, hasPoolGames: boolean) {
  if (hasPoolGames || !saved || saved.length !== poolCount) return null;
  const positions = new Map<string, { pool: number; order: number }>();
  let order = 0;
  for (const [index, pool] of saved.entries()) for (const id of pool) {
    const key = id.split("+").sort().join("+");
    if (positions.has(key)) return null;
    positions.set(key, { pool: index + 1, order: order++ });
  }
  const pools = new Map<string, number>();
  const orders = new Map<string, number>();
  for (const entry of entries.filter(e => e.group_number === group)) {
    const position = positions.get(identity(entry, doubles));
    if (!position) continue;
    pools.set(entityIdForEntry(entry, doubles), position.pool);
    orders.set(identity(entry, doubles), position.order);
  }
  return { pools, orderOf: (entry: Entry) => orders.get(identity(entry, doubles)) ?? Number.MAX_SAFE_INTEGER };
}