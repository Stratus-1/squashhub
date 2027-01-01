import { useState } from "react";
import { Check } from "lucide-react";
import { AlwaysShare } from "@/components/LightShare";
import type { useQuestionRows } from "@/hooks/use-question-rows";
import type { MemberInvite } from "@/lib/member-invites";

const answered = ({ who, league, annualLeague, tournament, lights }: MemberInvite, yes: boolean) => {
  if (lights) return yes ? `${who || "You"} ${who ? "pays" : "pay"} half of the lights` : `${lights.booker || "The other player"} pays for the lights`;
  if (annualLeague) return yes ? `${who || "You"}${who ? " would" : "’d"} like to play` : "Not this year";
  if (league) return `${who || "You"} ${yes ? "can" : "can’t"} play`;
  if (tournament && yes) return "Opening the entry page";
  return `${who ? `${who} is` : "You’re"} ${tournament ? "not playing" : yes ? "going" : "not going"}`;
};

/** Every yes or no of the member design, in the pop-up on Home and in the bell. */
export function QuestionRows({ questions, due }: { questions: ReturnType<typeof useQuestionRows>; /** The same questions as they are now, for a detail that loaded later. */ due: MemberInvite[] }) {
  const { said, busy, sure, setSure, answer } = questions;
  const [always, setAlways] = useState<Record<string, boolean>>({});
  return (
    <ul className="member-pilot-questions">
      {questions.rows.map((opened) => due.find((invite) => invite.id === opened.id) || opened).map((invite) => {
        const { who } = invite, about = who ? `${who}, ${invite.title}` : invite.title;
        return <li key={invite.id}>
          {who && <em>{who}</em>}
          <strong>{invite.title}</strong>
          <b>{invite.when}</b>
          {invite.detail && !(invite.lights && invite.id in said) && <span>{invite.detail}</span>}
          {invite.id in said ? (
            <p role="status"><Check aria-hidden />{answered(invite, said[invite.id])}</p>
          ) : sure === invite.id ? (
            // Declining a tournament is never one tap: it takes the member off the list.
            <div role="group" aria-label={`Not playing: ${about}?`}>
              <button type="button" className="is-yes" disabled={busy} onClick={() => answer(invite, false)}>{who ? `${who} is` : "I’m"} not playing</button>
              <button type="button" autoFocus disabled={busy} onClick={() => setSure(null)}>Go back</button>
            </div>
          ) : <>
            {invite.lights?.booker && !invite.lights.short && <AlwaysShare name={invite.lights.booker} on={!!always[invite.id]} set={(on) => setAlways((all) => ({ ...all, [invite.id]: on }))} disabled={busy} />}
            <div>
              <button type="button" className="is-yes" disabled={busy} onClick={() => answer({ ...invite, always: always[invite.id] }, true)} aria-label={`${invite.tournament ? "Enter" : invite.lights?.short ? "Top up" : "Yes"}: ${about}`}>{invite.tournament ? "Enter" : invite.lights?.short ? "Top up" : "Yes"}</button>
              <button type="button" disabled={busy} onClick={() => invite.tournament ? setSure(invite.id) : answer(invite, false)} aria-label={`${invite.tournament ? "Not this time" : "No"}: ${about}`}>{invite.tournament ? "Not this time" : "No"}</button>
            </div>
          </>}
        </li>;
      })}
    </ul>
  );
}
