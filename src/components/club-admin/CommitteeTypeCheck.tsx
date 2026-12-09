import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useClubMembers } from "@/hooks/use-club";
import { committeeTypeOutsiders } from "./committee-type-check";

const FIELDS = "chairman_member_id, vice_chairman_member_id, secretary_member_id, treasurer_member_id, club_captain_member_id, club_manager_member_id, league_captain_member_id, general_management_member_id";

/** Always-current check: who is on the Club Committee membership type without holding an office. */
export function CommitteeTypeCheck({ clubId }: { clubId: string }) {
  const { data: members = [] } = useClubMembers(clubId);
  const { data: bearers } = useQuery({
    queryKey: ["club-office-bearer-ids", clubId, members.length],
    enabled: !!clubId,
    queryFn: async () => {
      const { data } = await (supabase as any).from("clubs").select(FIELDS).eq("id", clubId).maybeSingle();
      return data ? (Object.values(data) as Array<string | null>) : [];
    },
  });
  if (!bearers) return null;
  const outsiders = committeeTypeOutsiders(members as any[], bearers);
  if (outsiders.length === 0) return null;
  return (
    <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 flex gap-2">
      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="text-xs">
        <p className="font-medium text-foreground">
          {outsiders.length} member{outsiders.length !== 1 ? "s are" : " is"} on the Club Committee membership type without being an office bearer
        </p>
        <p className="text-muted-foreground">
          {outsiders.map((m: any) => m.name || "Unnamed member").join(", ")}. If they should pay membership fees, change their type under Members → Edit Membership Types.
        </p>
      </div>
    </div>
  );
}
