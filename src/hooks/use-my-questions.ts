import { useQueryClient } from "@tanstack/react-query";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { useMemberContext } from "@/contexts/MemberContext";
import { useCapabilities } from "@/hooks/use-club-capabilities";
import { useEventInvitations } from "@/hooks/use-event-invitations";
import { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useMemberInvites } from "@/hooks/use-member-invites";
import { usePendingApplicant } from "@/hooks/use-pending-applicant";
import { ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { isRiversideMemberPilot, memberAgenda, type HomeInvitation } from "@/lib/member-pilot";

/** What the member still has to answer, on any page: the same questions, for the same people, as on the member Home. */
export function useMyQuestions() {
  // The main address names no club: then it is the member's own.
  const { club: contextClub } = useClubContext();
  const { data: myClub } = useMyClub();
  const club = contextClub || myClub?.club;
  const { activeMember, linkedMembers } = useMemberContext();
  const gate = useMemberAccessGate();
  const applicant = usePendingApplicant();
  const { enabled: modules } = useCapabilities(club?.id);
  const memberId = activeMember?.id ?? null;
  // Not for an administrator who is looking on, nor for someone whose membership is not approved yet.
  const mine = isRiversideMemberPilot(club) && !applicant && linkedMembers.some((member) => member.id === memberId);
  const may = (module: "events" | "leagues", block: "events" | "league") => mine && modules.has(module) && !(gate.suspended && gate.blocks.includes(block));
  const asksEvents = may("events", "events"), asksLeague = may("leagues", "league");
  const { data: events } = useEventInvitations({ memberId, enabled: asksEvents });
  const league = useLeagueWeekAvailability(asksLeague);
  // shortcut: names the member's games once Home has loaded them, without asking for them again on every page. Move that query out of Dashboard when another page needs it.
  const games = useQueryClient().getQueriesData<Parameters<typeof memberAgenda>[1]>({ queryKey: ["my-upcoming-league-fixtures", club?.id, memberId] }).at(-1)?.[1];
  return useMemberInvites({
    clubId: club?.id ?? "", memberId,
    events: asksEvents ? ownEventInvitations((events || []) as HomeInvitation[], memberId) : [],
    tournaments: mine && !gate.suspended && modules.has("tournaments"),
    league: asksLeague ? league : undefined,
    annualLeague: mine,
    games: memberAgenda([], (games || []).filter((game) => !game.isTournament)),
  });
}
