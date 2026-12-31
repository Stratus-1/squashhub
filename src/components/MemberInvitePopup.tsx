import { useEffect, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { QuestionRows } from "@/components/QuestionRows";
import { useQuestionRows } from "@/hooks/use-question-rows";
import type { MemberInvite } from "@/lib/member-invites";

/**
 * The only thing that may pop up over the member Home: a question that needs a yes or a no. The lists on Home only inform.
 *
 *  - One pop-up for all of them, never one after the other.
 *  - It comes back every time the app is opened, until each one has a yes or a no. Closing it only means "later".
 *  - Messages that ask nothing go to the bell, not here.
 */
export function MemberInvitePopup({ due, onAnswer, onLater }: {
  due: MemberInvite[];
  /** Rejects when the answer was not saved: the question then stays. */
  onAnswer: (invite: MemberInvite, yes: boolean) => Promise<void | false>;
  onLater: (invites: MemberInvite[]) => void;
}) {
  const questions = useQuestionRows(onAnswer);
  const { rows: shown, waiting, busy, start, join } = questions;
  const heading = useRef<HTMLHeadingElement>(null);
  const open = shown.length > 0;
  const done = open && waiting.length === 0;
  const league = shown.filter((invite) => invite.league).length, annual = shown.filter((invite) => invite.annualLeague).length, lights = shown.filter((invite) => invite.lights).length, family = shown.some((invite) => invite.who), invited = league + annual + lights === 0 && !family;

  useEffect(() => {
    if (open) {
      join(due); // or it would pop up again after this one
      return;
    }
    if (!due.length) return;
    // Wait for any other dialog to close first, never on top of it. A tap to change an answer opens it at once.
    const timer = setInterval(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      start(due);
    }, due.some((invite) => invite.again) ? 50 : 600);
    return () => clearInterval(timer);
  }, [open, due, join, start]);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => start([]), 1400);
    return () => clearTimeout(timer);
  }, [done, start]);

  const later = () => {
    if (waiting.length) onLater(waiting);
    start([]);
  };
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && later()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
          <div className="member-pilot-card">
            <div>
              <Dialog.Title asChild><h2 ref={heading} tabIndex={-1}>{invited ? "You’re invited" : annual === shown.length ? "League this year" : league === shown.length && !family ? "Can you play?" : lights === shown.length ? "Share the lights?" : "Please answer"}</h2></Dialog.Title>
              <p>{done ? "Thank you" : waiting.length > 1 ? `${waiting.length} ${invited ? "invitations" : "questions"} to answer` : lights === shown.length ? "Only if you want to" : "Please let the club know"}</p>
            </div>
            <Dialog.Close className="member-pilot-shut" aria-label="Answer later"><X aria-hidden /></Dialog.Close>
          </div>
          <QuestionRows questions={questions} due={due} />
          {!done && <button type="button" className="member-pilot-invites-later" disabled={busy} onClick={later}>Answer later</button>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
