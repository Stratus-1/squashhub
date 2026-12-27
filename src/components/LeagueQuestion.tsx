import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMyQuestions } from "@/hooks/use-my-questions";

/** The league question of the member Home, on the League page: the club's message about it opens here. */
export function LeagueQuestion() {
  const { activeMember } = useMemberContext();
  const { due, answer, later } = useMyQuestions();
  return <MemberInvitePopup key={activeMember?.id} due={due.filter((invite) => invite.league || invite.annualLeague)} onAnswer={answer} onLater={later} />;
}
