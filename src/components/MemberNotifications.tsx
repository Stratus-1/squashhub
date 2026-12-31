import { useEffect, useRef, type ReactElement } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type { UseQueryResult } from "@tanstack/react-query";
import { Loader2, Trash2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { isEventInviteNotification } from "@/components/EventInviteActions";
import { MonthlySetupActions } from "@/components/MonthlySetupReminder";
import type { NotificationRow } from "@/components/NotificationsDropdown";
import { FamilyQuestions, type Questions } from "@/components/FamilyQuestions";
import { QuestionRows } from "@/components/QuestionRows";
import { useQuestionRows } from "@/hooks/use-question-rows";
import type { MemberInvite } from "@/lib/member-invites";
import { shortDay, southernAfricaToday } from "@/lib/member-pilot";
import { messageWithoutActionLinks, messageWithoutEntryLink, notificationActions } from "@/lib/notification-actions";

const DAY = 24 * 60 * 60 * 1000;
const sent = (at: string) => {
  const day = southernAfricaToday(new Date(at));
  if (day === southernAfricaToday()) return new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });
  return day === southernAfricaToday(new Date(Date.now() - DAY)) ? "Yesterday" : shortDay(at);
};

/** The club's message that asks the same as this question. */
const asksTheSame = (message: NotificationRow, { memberId, event, league, tournament, lights }: MemberInvite) => {
  if (message.club_member_id !== memberId) return false;
  const about = message.data || {};
  if (lights) return about.booking_id === lights.booking_id && !!message.url?.startsWith("/share-lights/");
  if (league) return message.type === "league_availability" && about.week_start_date === league.from;
  if (event) return isEventInviteNotification(message) && about.event_id === event.event_id && (!about.instance_id || about.instance_id === event.instance_id);
  return message.type === "tournament_invite" && !!tournament && (about.registration_id === tournament.id || about.champ_id === tournament.champ_id);
};

type Props = {
  trigger: (dot: boolean) => ReactElement;
  open: boolean; setOpen: (open: boolean) => void;
  list: Pick<UseQueryResult<NotificationRow[]>, "data" | "isError" | "refetch">;
  unread: number;
  onMessage: (message: NotificationRow) => void; onRemove: (id: string) => void; /** Left out while it is saving. */ onReadAll?: () => void;
};

/** The bell of the member design: what the family still has to answer, also after Answer later, and below it the messages. */
export function MemberNotifications(props: Props) {
  return <FamilyQuestions>{(questions) => <Panel {...props} {...questions} />}</FamilyQuestions>;
}

function Panel({ trigger, open, setOpen, list, unread, onMessage, onRemove, onReadAll, all, answer, later }: Props & Questions) {
  const navigate = useNavigate();
  const questions = useQuestionRows(async (invite, yes) => {
    const saved = await answer(invite, yes);
    if (saved === false || (invite.tournament && yes)) setOpen(false); // its own page opens
    return saved;
  });
  // One that was answered elsewhere, or may no longer be asked, goes away.
  const rows = questions.rows.filter((row) => row.id in questions.said || all.some((invite) => invite.id === row.id));
  const waiting = rows.filter((row) => !(row.id in questions.said));
  const heading = useRef<HTMLHeadingElement>(null);
  const { join } = questions;
  useEffect(() => { if (open) join(all); }, [open, all, join]);

  const close = () => {
    if (waiting.length) later(waiting); // seen here, so Home does not ask again straight away
    setOpen(false);
  };
  const repeats = (message: NotificationRow) => rows.some((row) => asksTheSame(message, row));
  const messages = list.data?.filter((message) => !repeats(message));
  // Which ones repeat a question is only known once they have loaded.
  const fresh = messages || !rows.length ? Math.max(0, unread - (list.data || []).filter((message) => !message.read && repeats(message)).length) : 0;
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) return close(); questions.start(all); setOpen(true); }}>
      <Dialog.Trigger asChild>{trigger(unread > 0 || all.length > 0)}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
          <div className="member-pilot-card">
            <div>
              <Dialog.Title asChild><h2 ref={heading} tabIndex={-1}>Notifications</h2></Dialog.Title>
              <p>{[waiting.length > 0 && `${waiting.length} to answer`, fresh > 0 && `${fresh} new ${fresh === 1 ? "message" : "messages"}`].filter(Boolean).join(", ") || "All caught up"}</p>
            </div>
            <Dialog.Close className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
          </div>
          <div className="member-pilot-messages">
            {rows.length > 0 && <>
              <h3>To answer</h3>
              <QuestionRows questions={{ ...questions, rows }} due={all} />
            </>}
            <header>
              <h3>Messages</h3>
              {fresh > 0 && <button type="button" disabled={!onReadAll} onClick={onReadAll}>Mark all read</button>}
            </header>
            {messages?.length ? (
              <ul>
                {messages.map((message) => {
                  const actions = notificationActions(message);
                  return (
                    <li key={message.id}>
                      <button type="button" onClick={() => { close(); onMessage(message); }}>
                        <strong>{message.title}</strong>
                        <span>{messageWithoutEntryLink(messageWithoutActionLinks(message.message, actions))}</span>
                        <small>{!message.read && <b>New</b>}{sent(message.created_at)}</small>
                      </button>
                      <button type="button" aria-label={`Remove: ${message.title}`} onClick={() => onRemove(message.id)}><Trash2 aria-hidden /></button>
                      {message.type === "monthly_setup" && typeof message.data?.mandate_id === "string" && !message.data.monthly_setup_resolved && (
                        <div><MonthlySetupActions reminder={{ id: message.id, mandate_id: message.data.mandate_id }} onDone={close} /></div>
                      )}
                      {actions.length > 0 && <div>{actions.map((action) => (
                        <button key={action.kind + action.url} type="button" className={action.kind === "pay" ? "is-yes" : undefined} onClick={() => {
                          close();
                          if (action.url.startsWith("/")) navigate(action.url); else window.open(action.url, "_blank", "noopener,noreferrer");
                        }}>{action.label}</button>
                      ))}</div>}
                    </li>
                  );
                })}
              </ul>
            ) : messages ? <p>No messages yet</p>
              : list.isError ? <p role="alert">Could not load your messages. <button type="button" onClick={() => list.refetch()}>Try again</button></p>
              : <p role="status" aria-label="Loading your messages"><Loader2 className="animate-spin" aria-hidden /></p>}
          </div>
          <button type="button" className="member-pilot-invites-later" onClick={() => { close(); navigate("/notifications"); }}>See all messages</button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
