import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { MemberActivity } from "@/lib/ladder/active-ladder";

/** Results per member (SquashHub + imported) used for the Active players / Unranked split. */
export function useLadderActivity(clubId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ["ladder-activity", clubId],
    enabled: !!clubId && enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, MemberActivity>> => {
      const { data, error } = await (supabase as any).rpc("club_member_activity", { _club_id: clubId });
      if (error) throw error;
      const map = new Map<string, MemberActivity>();
      for (const r of (data || []) as MemberActivity[]) map.set(r.club_member_id, r);
      return map;
    },
  });
}

export interface MemberRating {
  rating: number;
  rated_results: number;
  seeded_from_ladder: boolean;
}

export function useClubRatings(clubId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ["club-ratings", clubId],
    enabled: !!clubId && enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, MemberRating>> => {
      const { data, error } = await (supabase as any)
        .from("club_member_ratings")
        .select("club_member_id, rating, rating_exact, rated_results, seeded_from_ladder")
        .eq("club_id", clubId);
      if (error) throw error;
      const map = new Map<string, MemberRating>();
      for (const r of data || []) map.set(r.club_member_id, { rating: Number(r.rating_exact ?? r.rating), rated_results: Number(r.rated_results), seeded_from_ladder: !!r.seeded_from_ladder });
      return map;
    },
  });
}

export function useAddUnrankedToLadder(clubId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ memberId, position }: { memberId: string; position?: number | null }) => {
      // Admin choice: the player stays ranked even without recent league/tournament games.
      const { data, error } = await (supabase as any).rpc("ladder_admin_set_ranked", {
        _club_id: clubId,
        _member_id: memberId,
        _ranked: true,
        _position: position ?? null,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (pos) => {
      qc.invalidateQueries({ queryKey: ["ladder", clubId] });
      qc.invalidateQueries({ queryKey: ["club-members"] });
      qc.invalidateQueries({ queryKey: ["ladder-unranked", clubId] });
      toast.success(`Ranked at #${pos}`);
    },
    onError: (e: any) => toast.error(e?.message || "Could not add player to the ladder"),
  });
}

/** Admin takes a ranked player off the ladder; they stay unranked until an admin ranks them again. */
export function useUnrankLadderPlayer(clubId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ memberId }: { memberId: string }) => {
      const { error } = await (supabase as any).rpc("ladder_admin_set_ranked", { _club_id: clubId, _member_id: memberId, _ranked: false, _position: null });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ladder", clubId] });
      qc.invalidateQueries({ queryKey: ["club-members"] });
      qc.invalidateQueries({ queryKey: ["ladder-unranked", clubId] });
      toast.success("Player is now unranked");
    },
    onError: (e: any) => toast.error(e?.message || "Could not unrank the player"),
  });
}

export function useSeedRatings(clubId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc("ladder_seed_ratings", { _club_id: clubId });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["club-ratings", clubId] });
      toast.success(n ? `Starting ratings set for ${n} players` : "Everyone on the ladder already has a rating");
    },
    onError: (e: any) => toast.error(e?.message || "Could not set starting ratings"),
  });
}

export function useRedoStartRatings(clubId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc("ladder_redo_start_ratings", { _club_id: clubId });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["club-ratings", clubId] });
      qc.invalidateQueries({ queryKey: ["club-rating-list", clubId] });
      toast.success(`Starting ratings redone for ${n} players`);
    },
    onError: (e: any) => toast.error(e?.message || "Could not redo starting ratings"),
  });
}
