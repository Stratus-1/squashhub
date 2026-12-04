/** Junior district rankings: juniors ranked inside their Boys/Girls × age group by SportyHQ rating. Display only. */
import { AGE_GROUPS, type AgeGroup, type GenderGroup, type SquadRow } from "./squads";

export type JuniorRating = { member_id: string; rating: number | null; rating_confidence: number | null; matches_all_time: number | null; fetched_at: string | null };
export type RankedJunior = { row: SquadRow; rating: number; confidence: number | null; position: number };
export type JuniorRankingGroup = { gender: GenderGroup; age: AgeGroup; ranked: RankedJunior[]; unrated: SquadRow[] };

/** Never fall back to the shared senior snapshot while junior scope is unresolved. */
export function rankingWorkspaceSource(body: { found: boolean; org_id?: string } | undefined, pending: boolean, failed: boolean): "pending" | "blocked" | "junior" | "senior" {
  if (failed) return "blocked";
  if (pending || !body) return "pending";
  if (body.found) return body.org_id ? "junior" : "blocked";
  return "senior";
}

/**
 * Groups playing juniors by gender and age group and ranks each group by rating, highest first.
 * Equal ratings share a position. Juniors without a rating, gender or age group are never given a position.
 */
export function buildJuniorRankings(rows: SquadRow[], ratings: JuniorRating[]): { groups: JuniorRankingGroup[]; unplaced: SquadRow[] } {
  const byMember = new Map(ratings.filter(r => r.rating != null).map(r => [String(r.member_id), r]));
  const groups: JuniorRankingGroup[] = [];
  const unplaced: SquadRow[] = [];
  const index = new Map<string, JuniorRankingGroup>();
  for (const gender of ["boys", "girls"] as GenderGroup[]) for (const age of AGE_GROUPS) {
    const g: JuniorRankingGroup = { gender, age, ranked: [], unrated: [] };
    groups.push(g); index.set(`${gender}:${age}`, g);
  }
  for (const row of rows) {
    if (!row.junior_player) continue;
    const g = row.gender_group && row.age_group ? index.get(`${row.gender_group}:${row.age_group}`) : undefined;
    if (!g) { unplaced.push(row); continue; }
    const r = byMember.get(String(row.member_id));
    if (r) g.ranked.push({ row, rating: Number(r.rating), confidence: r.rating_confidence != null ? Number(r.rating_confidence) : null, position: 0 });
    else g.unrated.push(row);
  }
  const byName = (a: SquadRow, b: SquadRow) => (a.name ?? "").localeCompare(b.name ?? "");
  for (const g of groups) {
    g.ranked.sort((a, b) => b.rating - a.rating || byName(a.row, b.row));
    g.ranked.forEach((r, i) => { r.position = i > 0 && g.ranked[i - 1].rating === r.rating ? g.ranked[i - 1].position : i + 1; });
    g.unrated.sort(byName);
  }
  unplaced.sort(byName);
  return { groups: groups.filter(g => g.ranked.length || g.unrated.length), unplaced };
}
