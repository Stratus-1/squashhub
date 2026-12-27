import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, X } from "lucide-react";
import type { MemberInvite } from "@/lib/member-invites";

/**
 * The only thing that may pop up over the member Home: a question that needs a yes or a no. The lists on Home only inform.
 *
 *  - One pop-up for all of them, never one after the other.
 *  - It comes back every time the app is opened, until each one has a yes or a no. Closing it only means "later".
 *  - Messages that ask nothing go to the envelope, not here.
 */
export function MemberInvitePopup({ due, onAnswer, onLater }: {
  due: MemberInvite[];
  /** Rejects when the answer was not saved: the question then stays. */
  onAnswer: (invite: MemberInvite, yes: boolean) => Promise<void>;
  onLater: (invites: MemberInvite[]) => void;
}) {
  // What it opened with, so an answered row stays to say what you answered.
  const [shown, setShown] = useState<MemberInvite[]>([]);
  const [said, setSaid] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const open = shown.length > 0;
  const waiting = shown.filter((invite) => !(invite.id in said));
  const done = open && waiting.length === 0;
  const league = shown.filter((invite) => invite.league).length, annual = shown.filter((invite) => invite.annualLeague).length, invited = league === 0 && annual === 0;

  useEffect(() => {
    if (open) {
      // Events and tournaments load apart. What comes in later joins the open list, or it would pop up again after this one.
      setShown((rows) => {
        const late = due.filter((invite) => !rows.some((row) => row.id === invite.id));
        return late.length ? [...rows, ...late] : rows;
      });
      return;
    }
    if (!due.length) return;
    // Wait for any other dialog to close first, never on top of it. A tap to change an answer opens it at once.
    const timer = setInterval(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      setSaid({});
      setSure(null);
      setShown(due);
    }, due.some((invite) => invite.again) ? 50 : 600);
    return () => clearInterval(timer);
  }, [open, due]);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setShown([]), 1400);
    return () => clearTimeout(timer);
  }, [done]);

  const later = () => {
    if (waiting.length) onLater(waiting);
    setShown([]);
  };
  const answer = async (invite: MemberInvite, yes: boolean) => {
    setBusy(true);
    try {
      await onAnswer(invite, yes);
      setSaid((all) => ({ ...all, [invite.id]: yes }));
    } catch { /* the message is already on screen, and the question stays */ } finally { setBusy(false); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && later()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
          <div className="member-pilot-card">
            <div>
              <Dialog.Title asChild><h2 ref={heading} tabIndex={-1}>{invited ? "You’re invited" : annual === shown.length ? "League this year" : league === shown.length ? "Can you play?" : "Please answer"}</h2></Dialog.Title>
              <p>{done ? "Thank you" : waiting.length > 1 ? `${waiting.length} ${invited ? "invitations" : "questions"} to answer` : "Please let the club know"}</p>
            </div>
            <Dialog.Close className="member-pilot-shut" aria-label="Answer later"><X aria-hidden /></Dialog.Close>
          </div>
          <ul>
            {shown.map((opened) => due.find((invite) => invite.id === opened.id) || opened).map((invite) => (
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
          {!done && <button type="button" className="member-pilot-invites-later" disabled={busy} onClick={later}>Answer later</button>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
