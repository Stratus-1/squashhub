import { supabase } from "@/integrations/supabase/client";

/**
 * A club that shows only the club rating and has stopped awarding the old points
 * (`ladder_configs.rating_enabled` on, `legacy_points_awarding` off) seeds tournaments
 * from the rating; every other club keeps seeding from `club_members.ranking_points`.
 */
export function seedsFromClubRating(
  config: { rating_enabled?: boolean | null; legacy_points_awarding?: boolean | null } | null | undefined,
): boolean {
  return config?.rating_enabled === true && config?.legacy_points_awarding === false;
}

/** Seeding strength of one player: the rating where the club seeds from it, else the old points. */
export function seedingStrength(
  ratings: Map<string, number> | null,
  memberId: string,
  oldPoints: number | null | undefined,
): number | null {
  if (!ratings) return oldPoints ?? null;
  return ratings.get(memberId) ?? null;
}

/** Club ratings by member id, or null when the club still seeds from the old points. Read-only. */
export async function fetchClubSeedingRatings(clubId: string): Promise<Map<string, number> | null> {
  const { data: config } = await supabase
    .from("ladder_configs")
    .select("rating_enabled, legacy_points_awarding")
    .eq("club_id", clubId)
    .maybeSingle();
  if (!seedsFromClubRating(config as any)) return null;
  const out = new Map<string, number>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("club_member_ratings")
      .select("club_member_id, rating, rating_exact")
      .eq("club_id", clubId)
      .order("club_member_id")
      .range(from, from + PAGE - 1);
    if (error || !data) break;
    for (const r of data as any[]) {
      const v = Number(r.rating_exact ?? r.rating);
      if (Number.isFinite(v)) out.set(String(r.club_member_id), v);
    }
    if (data.length < PAGE) break;
  }
  return out;
}
