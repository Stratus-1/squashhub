import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { rpcExt } from "@/lib/supabase-ext";
import { leagueStatusLine, type LeagueStatus } from "@/lib/leagues/league-status";
import { cn } from "@/lib/utils";

export function useLeagueStatus(clubMemberId: string | null | undefined) {
  return useQuery({
    queryKey: ["member-league-status", clubMemberId],
    enabled: !!clubMemberId,
    staleTime: 60_000,
    queryFn: async (): Promise<LeagueStatus | null> => {
      const { data, error } = await rpcExt("member_league_status", { _club_member_id: clubMemberId });
      if (error) throw error;
      return (data as LeagueStatus) ?? null;
    },
  });
}

/** One small line: the member's team this season, or that he is waiting to be placed. */
export function LeagueStatusLine({ clubMemberId, className }: { clubMemberId: string | null | undefined; className?: string }) {
  const { data } = useLeagueStatus(clubMemberId);
  const line = leagueStatusLine(data);
  if (!line) return null;
  return (
    <p className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <Trophy className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="min-w-0">{line}</span>
    </p>
  );
}
