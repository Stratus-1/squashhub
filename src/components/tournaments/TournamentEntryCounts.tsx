/**
 * "How many players entered?" — shown on the admin tournament card and in the
 * tournament setup dialog so both read the same registration rows.
 */
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { fromExt } from "@/lib/supabase-ext";
import { countEntries } from "@/lib/tournaments/entry-counts";
import { cn } from "@/lib/utils";

interface Props {
  champId: string;
  className?: string;
}

export function TournamentEntryCounts({ champId, className }: Props) {
  const { data } = useQuery({
    queryKey: ["champ-entry-counts", champId],
    enabled: !!champId,
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("club_member_id, partner_member_id, status, division_choices, confirmed_at, paid_at, fee_paid_cents, registration_status, fee_status, registration_source")
        .eq("champ_id", champId);
      if (error) throw error;
      return countEntries((data || []) as any[]);
    },
  });

  if (!data) return null;

  return (
    <p className={cn("text-xs text-muted-foreground flex items-start gap-1 min-w-0", className)}>
      <Users className="w-3 h-3 shrink-0 mt-0.5" />
      <span className="min-w-0 whitespace-normal">
        <strong className="text-foreground">{data.uniquePlayers}</strong> unique player
        {data.uniquePlayers === 1 ? "" : "s"} ·{" "}
        <strong className="text-foreground">{data.totalEntries}</strong> category{" "}
        {data.totalEntries === 1 ? "entry" : "entries"}
        {(data.paidEntries ?? 0) + (data.outstandingEntries ?? 0) + (data.accountEntries ?? 0) + (data.waivedEntries ?? 0) > 0 && (
          <>
            {" "}· <strong className="text-foreground">{data.paidEntries ?? 0}</strong> paid ·{" "}
            <strong className="text-foreground">{data.outstandingEntries ?? 0}</strong> outstanding
          </>
        )}
        {(data.accountEntries ?? 0) > 0 && (
          <> · <strong className="text-foreground">{data.accountEntries}</strong> added to account</>
        )}
        {(data.waivedEntries ?? 0) > 0 && (
          <> · <strong className="text-foreground">{data.waivedEntries}</strong> waived</>
        )}
        {(data.invitedPlayers ?? 0) > 0 && (
          <>
            {" "}· <strong className="text-foreground">{data.invitedPlayers}</strong> invited
          </>
        )}
      </span>
    </p>
  );
}
