import { useQuery } from "@tanstack/react-query";
import { fromExt } from "@/lib/supabase-ext";
import { fetchClubBetaFeature } from "./use-club-beta-feature";
import { ENTRY_SAFEGUARDS_FEATURE, entrySafeguardsEnabled } from "@/lib/tournaments/entry-safeguards";
import { RIVERSIDE_CLUB_ID } from "@/lib/tournaments/swiss-riverside-aabb-charts";

/** Read-only pilot lookup. The database also enforces the identical prospective gate. */
export function useTournamentEntrySafeguards(champId: string | null | undefined, clubId?: string | null) {
  return useQuery({
    queryKey: ["tournament-entry-safeguards", clubId ?? "token-scope", champId],
    enabled: !!champId && (!clubId || clubId === RIVERSIDE_CLUB_ID),
    staleTime: 60_000,
    queryFn: async () => {
      if (!champId) return false;
      let query = fromExt("tournaments").select("club_id, created_at").eq("id", champId);
      if (clubId) query = query.eq("club_id", clubId);
      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      if (!data || data.club_id !== RIVERSIDE_CLUB_ID) return false;
      const flag = await fetchClubBetaFeature(data.club_id, ENTRY_SAFEGUARDS_FEATURE);
      return entrySafeguardsEnabled(data.club_id, data.created_at, flag);
    },
  });
}