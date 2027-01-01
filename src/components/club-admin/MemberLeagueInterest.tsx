import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { rpcExt } from "@/lib/supabase-ext";

export type LeagueInterestAnswer = "yes" | "no" | "unanswered";
export interface MemberLeagueAnswer {
  club_member_id: string;
  season: number;
  answer: LeagueInterestAnswer;
}
export const leagueAnswerLabel = (answer: LeagueInterestAnswer) =>
  answer === "yes" ? "Yes" : answer === "no" ? "No" : "Not answered";

export function MemberLeagueInterest({ memberId, clubId, response, canManage }: {
  memberId: string; clubId: string; response?: MemberLeagueAnswer; canManage: boolean;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<boolean | null>(null);
  useEffect(() => setDraft(null), [memberId, response?.answer, response?.season]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await rpcExt("set_league_interest", { _club_member_id: memberId, _interested: draft });
      if (error) throw error;
    },
    onSuccess: async () => {
      setDraft(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["club-member-league-interest", clubId] }),
        qc.invalidateQueries({ queryKey: ["member-league-status", memberId] }),
        qc.invalidateQueries({ queryKey: ["club-league-pool", clubId] }),
        qc.invalidateQueries({ queryKey: ["member-invites"] }),
        qc.invalidateQueries({ queryKey: ["person-questions"] }),
      ]);
      toast.success("League answer saved");
    },
    onError: (e: any) => toast.error(e?.message || "Could not save league answer"),
  });
  if (!response) return <p className="text-xs text-muted-foreground">League answer unavailable. Reload to try again.</p>;
  return (
    <div className="space-y-2 rounded-md border border-border p-2.5">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox aria-label={`Play league in ${response.season}?`}
          checked={draft ?? (response.answer === "unanswered" ? "indeterminate" : response.answer === "yes")}
          disabled={!canManage || save.isPending}
          onCheckedChange={v => setDraft(v === true)} />
        Play league in {response.season}?
      </label>
      <p className="text-xs text-muted-foreground">Saved answer: {leagueAnswerLabel(response.answer)}. Interest only — does not place the member in a team or charge a fee.</p>
      {canManage && <Button type="button" size="sm" variant="outline" disabled={draft === null || save.isPending}
        onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save league answer"}</Button>}
      {!canManage && <p className="text-xs text-muted-foreground">A club administrator or someone with Leagues permission can change this answer.</p>}
    </div>
  );
}