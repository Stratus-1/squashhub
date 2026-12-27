import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { useLeagueStatus } from "@/components/LeagueStatusLine";
import { rpcExt } from "@/lib/supabase-ext";
import { Button } from "@/components/ui/button";
import { useState } from "react";

/** Once a year, from 1 January, an active member confirms interest in that league season. */
export function MemberLeagueInterestGate({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const { activeMember, isViewingAs, isLoading } = useMemberContext();
  const { club: contextClub } = useClubContext();
  const { data: own } = useMyClub();
  const club = contextClub || own?.club;
  const sharedMemberHome = isRiversideMemberPilot(club);
  const memberId = user && !isViewingAs ? activeMember?.id : null;
  const query = useLeagueStatus(sharedMemberHome ? null : memberId);
  const qc = useQueryClient();
  const [saving, setSaving] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState("");

  if (!user || isViewingAs) return <>{children}</>;
  // Club members answer in MemberInvitePopup on Home/League; associations keep this original gate.
  if (sharedMemberHome) return <>{children}</>;
  if (isLoading || (memberId && query.isPending)) return <p className="p-6 text-sm">Checking your league preference…</p>;
  if (!memberId) return <>{children}</>;
  if (query.isError) {
    return <div className="p-6 space-y-3">
      <p>Could not check your league preference. Please try again.</p>
      <div className="flex gap-2"><Button onClick={() => void query.refetch()}>Try again</Button><Button variant="outline" onClick={() => void signOut()}>Sign out</Button></div>
    </div>;
  }
  if (!query.data?.interest_confirmation_due) return <>{children}</>;

  const season = query.data.interest_season;
  const answer = async (interested: boolean) => {
    setSaving(interested ? "yes" : "no");
    setError("");
    try {
      const { error: saveError } = await rpcExt("set_league_interest", { _club_member_id: memberId, _interested: interested });
      if (saveError) throw saveError;
      await qc.invalidateQueries({ queryKey: ["member-league-status", memberId] });
    } catch (e: any) {
      setError(e?.message || "Could not save your answer. Please try again.");
    } finally {
      setSaving(null);
    }
  };

  return <section className="mx-auto my-8 max-w-md rounded-lg border bg-card p-5 space-y-4" aria-label="Annual league interest confirmation">
    <h1 className="text-lg font-semibold">Would you like to play league in {season}?</h1>
    <p className="text-sm">Please confirm Yes or No for {season}. Your club uses this when it puts its teams together.</p>
    <p className="text-xs text-muted-foreground">This only records your interest. It does not place you in a team, change your league number or charge a fee. You can change your answer later on your Profile.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button className="flex-1" disabled={!!saving} onClick={() => void answer(true)}>{saving === "yes" ? "Saving…" : "Yes, I would like to play"}</Button>
      <Button className="flex-1" variant="outline" disabled={!!saving} onClick={() => void answer(false)}>{saving === "no" ? "Saving…" : "No, not this year"}</Button>
    </div>
    <Button variant="ghost" size="sm" disabled={!!saving} onClick={() => void signOut()}>Sign out</Button>
  </section>;
}
