import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type EarlyBonusSettings = {
  enabled: boolean; percent: number; pay_by: string | null; season_year: number | null;
  can_edit: boolean; given: number; total: number; waiting: number;
};
export type EarlyBonusRow = {
  id: string; member_name: string; fee_label: string; fee_amount: number; percent: number;
  amount: number; granted_at: string; reversed_at: string | null;
};

/** The bonus on a fee: a percentage of the full fee, to the cent. Mirrors the database rule. */
export function earlyBonusAmount(fee: number, percent: number): number {
  if (!(fee > 0) || !(percent > 0)) return 0;
  return Math.round(fee * percent) / 100;
}

export function useEarlyBonusSettings(clubId?: string | null) {
  return useQuery({
    queryKey: ["early-payment-bonus", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("early_payment_bonus_settings", { _club: clubId });
      if (error) throw error;
      return { ...data, percent: Number(data.percent), total: Number(data.total) } as EarlyBonusSettings;
    },
  });
}

export function useSaveEarlyBonus(clubId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { enabled: boolean; percent: number; pay_by: string | null; season_year: number | null }) => {
      const { error } = await (supabase.rpc as any)("early_payment_bonus_set", {
        _club: clubId, _enabled: v.enabled, _percent: v.percent, _pay_by: v.pay_by, _season_year: v.season_year,
      });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["early-payment-bonus", clubId] }),
  });
}

export function useEarlyBonusCatchUp(clubId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase.rpc as any)("early_payment_bonus_catch_up", { _club: clubId });
      if (error) throw error;
      return Number(data ?? 0);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["early-payment-bonus", clubId] });
      void qc.invalidateQueries({ queryKey: ["early-payment-bonus-list", clubId] });
    },
  });
}

export function useEarlyBonusList(clubId: string, season: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["early-payment-bonus-list", clubId, season],
    enabled: enabled && !!clubId,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("early_payment_bonus_list", { _club: clubId, _season: season });
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({ ...r, fee_amount: Number(r.fee_amount), percent: Number(r.percent), amount: Number(r.amount) })) as EarlyBonusRow[];
    },
  });
}
