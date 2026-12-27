import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMemberContext } from "@/contexts/MemberContext";

/**
 * True while the club row of the active member, or of the given person, is still an unapproved application.
 * The server hides courts from pending applicants, so booking entry points
 * (tiles, nav buttons) should be hidden too.
 */
export function usePendingApplicant(person?: string): boolean {
  const { activeMember } = useMemberContext();
  const memberId = person ?? activeMember?.id;
  const { data } = useQuery({
    queryKey: ["pending-applicant", memberId],
    enabled: !!memberId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("club_members")
        .select("is_pending_approval")
        .eq("id", memberId!)
        .maybeSingle();
      return !!(data as any)?.is_pending_approval;
    },
  });
  return !!data;
}
