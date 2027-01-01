import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { rpcExt } from "@/lib/supabase-ext";
import { useLeagueStatus } from "@/components/LeagueStatusLine";
import { isActiveLeaguePlayer, leagueStatusLine } from "@/lib/leagues/league-status";

/** Member's league block: this season's team plus the optional "would like to play" tick. */
export function LeagueInterestSwitch({ clubMemberId }: { clubMemberId: string }) {
  const qc = useQueryClient();
  const { data: status, isLoading } = useLeagueStatus(clubMemberId);
  const save = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await rpcExt("set_league_interest", { _club_member_id: clubMemberId, _interested: on });
      if (error) throw error;
    },
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["member-league-status", clubMemberId] }),
      qc.invalidateQueries({ queryKey: ["club-member-league-interest"] }),
    ]),
    onError: (e: any) => toast.error(e?.message || "Could not save"),
  });
  if (isLoading || !status) return null;
  const active = isActiveLeaguePlayer(status);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {active ? leagueStatusLine(status) : "League: not in a team this season"}
      </p>
      <label className="flex items-center justify-between gap-3 rounded-md border border-border p-2.5">
        <span className="text-xs">
          <span className="font-medium text-foreground">I would like to play league in {status.interest_season}</span>
          <span className="block text-muted-foreground">Your club sees this when it puts its teams together.</span>
        </span>
        <Switch
          aria-label={`I would like to play league in ${status.interest_season}`}
          checked={status.interested}
          disabled={save.isPending}
          onCheckedChange={(v) => save.mutate(v)}
        />
      </label>
    </div>
  );
}
