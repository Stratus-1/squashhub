import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { useClubContext } from "@/contexts/ClubContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMyClub } from "@/hooks/use-club";
import { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useMemberInvites } from "@/hooks/use-member-invites";
import { isRiversideMemberPilot } from "@/lib/member-pilot";

/** The league question of the member Home, on the League page: the club's message about it opens here. */
export function LeagueQuestion() {
  // The main address names no club: then it is the member's own.
  const { club: contextClub } = useClubContext();
  const { data: own } = useMyClub();
  const club = contextClub || own?.club;
  const { activeMember, linkedMembers } = useMemberContext();
  const gate = useMemberAccessGate();
  const memberId = activeMember?.id ?? null;
  // As on Home: not for an administrator who is looking on, nor while league is blocked.
  const mine = isRiversideMemberPilot(club) && linkedMembers.some((member) => member.id === memberId) && !(gate.suspended && gate.blocks.includes("league"));
  const league = useLeagueWeekAvailability(mine);
  const invites = useMemberInvites({ clubId: club?.id ?? "", memberId, events: [], tournaments: false, league: mine ? league : undefined, annualLeague: mine });
  return <MemberInvitePopup key={memberId} due={invites.due} onAnswer={invites.answer} onLater={invites.later} />;
}
