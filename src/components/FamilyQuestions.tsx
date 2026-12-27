import type { ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { usePersonQuestions } from "@/hooks/use-person-questions";
import { peopleToAsk } from "@/lib/member-invites";

export type Questions = ReturnType<typeof usePersonQuestions>;
type Props = { people: ReturnType<typeof peopleToAsk>; found: (Questions & { id: string })[]; children: (questions: Questions) => ReactNode };

/** Everything that everyone on this login still has to answer, the selected person first: for the pop-up and the envelope. */
export function FamilyQuestions({ children }: { children: (questions: Questions) => ReactNode }) {
  const { user } = useAuth();
  const { activeMember, linkedMembers } = useMemberContext();
  return <Ask people={peopleToAsk(linkedMembers, activeMember?.id, user?.id)} found={[]}>{children}</Ask>;
}

function Ask({ people, found, children }: Props) {
  if (people.length) return <AskNext people={people} found={found}>{children}</AskNext>;
  return children({
    all: found.flatMap((one) => one.all),
    due: found.flatMap((one) => one.due),
    // Each answer goes to the server for the person it is about. A question always comes from one of them.
    answer: (invite, yes) => found.find((one) => one.id === invite.memberId)!.answer(invite, yes),
    later: (invites) => found[0]?.later(invites),
  });
}

/** One component per person: a family can be of any size, and hooks can't be called in a loop. */
function AskNext({ people: [person, ...others], found, children }: Props) {
  const questions = usePersonQuestions(person.id, person.who);
  return <Ask people={others} found={[...found, { ...questions, id: person.id }]}>{children}</Ask>;
}
