import { useQueryClient } from "@tanstack/react-query";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { useCapabilities } from "@/hooks/use-club-capabilities";
import { useEventInvitations } from "@/hooks/use-event-invitations";
import { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useMemberInvites } from "@/hooks/use-member-invites";
import { usePendingApplicant } from "@/hooks/use-pending-applicant";
import { ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { isRiversideMemberPilot, memberAgenda, type HomeInvitation } from "@/lib/member-pilot";

/** What one person on this login still has to answer, on any page. For everyone together: FamilyQuestions. */
export function usePersonQuestions(memberId: string, /** Shown with each question. */ who?: string) {
  // The main address names no club: then it is the member's own.
  const { club: contextClub } = useClubContext();
  const { data: mine } = useMyClub();
  const club = contextClub || mine?.club;
  const gate = useMemberAccessGate(memberId);
  const applicant = usePendingApplicant(memberId);
  const { enabled: modules } = useCapabilities(club?.id);
  const asks = isRiversideMemberPilot(club) && !applicant;
  const may = (module: "events" | "leagues", block: "events" | "league") => asks && modules.has(module) && !(gate.suspended && gate.blocks.includes(block));
  const asksEvents = may("events", "events"), asksLeague = may("leagues", "league");
  const { data: events } = useEventInvitations({ memberId, enabled: asksEvents });
  const league = useLeagueWeekAvailability(asksLeague, memberId);
  // shortcut: names the games once Home has loaded them for this person, without asking for them again on every page. Move that query out of Dashboard when another page needs it.
  const games = useQueryClient().getQueriesData<Parameters<typeof memberAgenda>[1]>({ queryKey: ["my-upcoming-league-fixtures", club?.id, memberId] }).at(-1)?.[1];
  return useMemberInvites({
    clubId: club?.id ?? "", memberId, who,
    events: asksEvents ? ownEventInvitations((events || []) as HomeInvitation[], memberId) : [],
    tournaments: asks && !gate.suspended && modules.has("tournaments"),
    league: asksLeague ? league : undefined,
    annualLeague: asks,
    lights: asks,
    games: memberAgenda([], (games || []).filter((game) => !game.isTournament)),
  });
}
