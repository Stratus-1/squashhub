import { FamilyQuestions } from "@/components/FamilyQuestions";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { useMemberContext } from "@/contexts/MemberContext";

/** The league question of the member Home, on the League page: the club's message about it opens here. */
export function LeagueQuestion() {
  const { activeMember } = useMemberContext();
  return <FamilyQuestions>{({ due, answer, later }) => (
    <MemberInvitePopup key={activeMember?.id} due={due.filter((invite) => invite.league || invite.annualLeague)} onAnswer={answer} onLater={later} />
  )}</FamilyQuestions>;
}
