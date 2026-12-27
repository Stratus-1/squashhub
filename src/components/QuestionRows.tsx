import { Check } from "lucide-react";
import type { useQuestionRows } from "@/hooks/use-question-rows";
import type { MemberInvite } from "@/lib/member-invites";

/** Every yes or no of the member design, in the pop-up on Home and in the bell. */
export function QuestionRows({ questions, due }: { questions: ReturnType<typeof useQuestionRows>; /** The same questions as they are now, for a detail that loaded later. */ due: MemberInvite[] }) {
  const { said, busy, sure, setSure, answer } = questions;
  return (
    <ul className="member-pilot-questions">
      {questions.rows.map((opened) => due.find((invite) => invite.id === opened.id) || opened).map((invite) => (
        <li key={invite.id}>
          <strong>{invite.title}</strong>
          <b>{invite.when}</b>
          {invite.detail && <span>{invite.detail}</span>}
          {invite.id in said ? (
            <p role="status"><Check aria-hidden />{invite.annualLeague ? (said[invite.id] ? "You’d like to play" : "Not this year") : invite.league ? (said[invite.id] ? "You can play" : "You can’t play") : invite.tournament ? (said[invite.id] ? "Opening the entry page" : "You’re not playing") : said[invite.id] ? "You’re going" : "You’re not going"}</p>
          ) : sure === invite.id ? (
            // Declining a tournament is never one tap: it takes the member off the list.
            <div role="group" aria-label={`Not playing in ${invite.title}?`}>
              <button type="button" className="is-yes" disabled={busy} onClick={() => answer(invite, false)}>I’m not playing</button>
              <button type="button" autoFocus disabled={busy} onClick={() => setSure(null)}>Go back</button>
            </div>
          ) : (
            <div>
              <button type="button" className="is-yes" disabled={busy} onClick={() => answer(invite, true)} aria-label={`${invite.tournament ? "Enter" : "Yes"}: ${invite.title}`}>{invite.tournament ? "Enter" : "Yes"}</button>
              <button type="button" disabled={busy} onClick={() => invite.tournament ? setSure(invite.id) : answer(invite, false)} aria-label={`${invite.tournament ? "Not this time" : "No"}: ${invite.title}`}>{invite.tournament ? "Not this time" : "No"}</button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
