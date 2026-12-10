import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useIsSuperAdmin } from "@/hooks/use-club";

/** Free court lights only exist where SquashHub switches the lights and charges a light fee. */
export function clubChargesLightFees(club?: { lights_integration_enabled?: boolean | null; light_fee_per_hour?: number | null } | null) {
  return !!club?.lights_integration_enabled && Number(club?.light_fee_per_hour ?? 0) > 0;
}

export type FreeLightsClub = { applies: boolean; office_bearers: boolean; shared_mode: "own_share" | "whole_game" };

export function useFreeLightsClub(clubId?: string | null) {
  return useQuery({
    queryKey: ["free-lights-club", clubId],
    enabled: !!clubId,
    queryFn: async (): Promise<FreeLightsClub> => {
      const { data, error } = await (supabase as any).from("clubs")
        .select("lights_integration_enabled, light_fee_per_hour, free_lights_office_bearers, free_lights_shared_mode")
        .eq("id", clubId).maybeSingle();
      if (error) throw error;
      return {
        applies: clubChargesLightFees(data),
        office_bearers: !!data?.free_lights_office_bearers,
        shared_mode: data?.free_lights_shared_mode === "whole_game" ? "whole_game" : "own_share",
      };
    },
  });
}

/** A Super Admin sees the controls at every club; where no light fee is charged they are marked "not in use yet". */
export function useFreeLightsSuperAdmin() {
  return useIsSuperAdmin();
}

/** show = render the controls; dormant = shown to a Super Admin only, no light fee is charged here yet. */
export function useFreeLightsView(clubId?: string | null) {
  const applies = !!useFreeLightsClub(clubId).data?.applies;
  const superAdmin = useIsSuperAdmin();
  return { show: !!clubId && (applies || superAdmin), dormant: !!clubId && !applies && superAdmin };
}

/** Only people the Chairman gave the "Free court lights" permission (or a platform admin) may change it. */
export function useFreeLightsCanManage(clubId?: string | null) {
  return useQuery({
    queryKey: ["free-lights-can-manage", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("free_lights_can_manage", { _club: clubId });
      if (error) throw error;
      return data === true;
    },
  });
}

export function useSaveFreeLightsClub(clubId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { shared_mode?: "own_share" | "whole_game" }) => {
      const { error } = await (supabase.rpc as any)("free_lights_set_club", {
        _club: clubId, _office_bearers: null, _shared_mode: v.shared_mode ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["free-lights-club", clubId] });
      void qc.invalidateQueries({ queryKey: ["free-lights-member"] });
    },
  });
}

export type FreeLightsMember = {
  applies: boolean; effective: boolean; entitled?: boolean; override: boolean | null;
  yearly_limit?: number | null; used?: number; remaining?: number | null; year?: number;
  by_category: boolean; by_office: boolean; can_edit: boolean;
};

export function useFreeLightsMember(memberId?: string | null) {
  return useQuery({
    queryKey: ["free-lights-member", memberId],
    enabled: !!memberId,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("free_lights_member_status", { _member: memberId });
      if (error) throw error;
      return data as FreeLightsMember;
    },
  });
}

export function useSaveFreeLightsMember(memberId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (override: boolean | null) => {
      const { error } = await (supabase.rpc as any)("free_lights_set_member", { _member: memberId, _override: override });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["free-lights-member", memberId] });
      void qc.invalidateQueries({ queryKey: ["account-booking-gate"] });
    },
  });
}

export type FreeLightsUsageRow = { club_member_id: string; member_name: string; sessions: number; minutes: number; amount: number };

export function useFreeLightsUsage(clubId: string, from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: ["free-lights-usage", clubId, from, to],
    enabled: enabled && !!clubId,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("free_lights_usage", { _club: clubId, _from: from, _to: to });
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({ ...r, sessions: Number(r.sessions), minutes: Number(r.minutes), amount: Number(r.amount) })) as FreeLightsUsageRow[];
    },
  });
}

/** Why a member has (or does not have) free lights, in the club's own words. */
export function freeLightsReason(s: FreeLightsMember): string {
  if (s.override === true) return "Given by an administrator for this member";
  if (s.override === false) return "Switched off by an administrator for this member";
  if (s.by_category) return "From the member's fee category";
  return "Not included in the club's free lights";
}

/** Limit edits never grant entitlement; NULL preserves unlimited free lights. */
export function useSaveFreeLightsLimit(memberId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (limit: number | null) => {
      const { error } = await (supabase.rpc as any)("free_lights_set_limit", { _member: memberId, _limit: limit });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["free-lights-member", memberId] });
      void qc.invalidateQueries({ queryKey: ["account-booking-gate"] });
    },
  });
}
