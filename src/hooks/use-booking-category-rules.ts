import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { CategoryRule, MemberRulesPayload, RULE_FIELDS, ruleFollowsStandard } from "@/lib/bookings/category-rules";

const KEY = "booking-category-rules";
export const MEMBER_BOOKING_RULES_KEY = "member-booking-rules";

/** Every membership type's saved changes for a club (admin screen). */
export function useBookingCategoryRules(clubId?: string) {
  return useQuery({
    queryKey: [KEY, clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_booking_category_rules")
        .select(["fee_category_id", ...RULE_FIELDS].join(", "))
        .eq("club_id", clubId!);
      if (error) throw error;
      return (data || []) as CategoryRule[];
    },
    enabled: !!clubId,
  });
}

/** Save the table: keep a row only for a membership type that differs from the club standard. */
export function useSaveBookingCategoryRules(clubId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rules: CategoryRule[]) => {
      const keep = rules.filter((r) => !ruleFollowsStandard(r));
      const drop = rules.filter((r) => ruleFollowsStandard(r)).map((r) => r.fee_category_id);
      if (keep.length) {
        const { error } = await fromExt("club_booking_category_rules")
          .upsert(keep.map((r) => ({ ...r, club_id: clubId })), { onConflict: "fee_category_id" });
        if (error) throw error;
      }
      if (drop.length) {
        const { error } = await fromExt("club_booking_category_rules").delete().eq("club_id", clubId!).in("fee_category_id", drop);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [KEY, clubId] });
      void qc.invalidateQueries({ queryKey: [MEMBER_BOOKING_RULES_KEY] });
    },
  });
}

/** The rules that apply to one member (club standard with his membership type's changes). */
export function useMemberBookingRules(memberId?: string | null) {
  return useQuery({
    queryKey: [MEMBER_BOOKING_RULES_KEY, memberId],
    queryFn: async () => {
      const { data, error } = await rpcExt("booking_rules_for_member", { _member_id: memberId });
      if (error) throw error;
      return (data || null) as MemberRulesPayload | null;
    },
    enabled: !!memberId,
    staleTime: 60_000,
  });
}
