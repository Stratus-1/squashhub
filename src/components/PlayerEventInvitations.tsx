import { Link } from "react-router-dom";
import { CalendarDays, Check, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useEventInvitations, useEventReply } from "@/hooks/use-event-invitations";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { format } from "date-fns";
import { dashboardAttendanceDue, eventReplyPresentation, ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { useEffect, useRef, useState } from "react";

export function PlayerEventInvitations({ memberId, eventId, instanceId, awayOnly = false, dashboard = false, slim = false, onResolved }: {
  memberId?: string | null; eventId?: string; instanceId?: string | null; awayOnly?: boolean; dashboard?: boolean; /** As short notices, for the member Home. */ slim?: boolean; onResolved?: () => void;
}) {
  const { activeMember } = useMemberContext();
  const { club } = useClubContext();
  const selectedId = memberId || activeMember?.id;
  const resolved = useRef(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!dashboard) return;
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [dashboard]);
  const { data = [], isLoading, error } = useEventInvitations({ memberId: selectedId, eventId, instanceId, refresh: dashboard });
  const respond = useEventReply(selectedId);
  const reply = (vars: Parameters<typeof respond.mutate>[0]) => respond.mutate(vars, {
    onSuccess: () => {
      resolved.current = true;
      onResolved?.();
    },
  });
  useEffect(() => {
    if (onResolved && !resolved.current && data.length > 0 && data.every(i => i.status === "confirmed" || i.status === "declined")) {
      resolved.current = true;
      onResolved();
    }
  }, [data, onResolved]);
  const scoped = ownEventInvitations(data, selectedId);
  const byClub = awayOnly ? scoped.filter(i => i.club_id !== club?.id) : scoped;
  const invitations = dashboard ? byClub.filter(i => dashboardAttendanceDue(i, now)) : byClub;
  if (!selectedId) return null;
  if (error) return <p className="text-xs text-destructive">Could not load your event invitations. Please try again.</p>;
  if (isLoading) return eventId ? <p className="text-xs text-muted-foreground">Loading your invitation…</p> : null;
  if (!invitations.length) return eventId ? <p className="text-xs text-muted-foreground">No upcoming invitation for your selected profile.</p> : null;
  const eventPath = (i: (typeof invitations)[number]) => `/events/${i.event_id}?member=${selectedId}${i.instance_id ? `&instance=${i.instance_id}` : ""}`;
  if (slim) return <div data-testid="player-event-invitations">
    {invitations.map(i => {
      const answer = (status: string) => reply({ event_id: i.event_id, instance_id: i.instance_id, status });
      const id = `${i.event_id}:${i.instance_id}:${i.invitation_member_id}:${i.guest_id || "member"}`;
      return <HomeNotice key={id} id={`invitation:${id}:${i.event_date}`} priority={5} listedBelow title={i.title} to={eventPath(i)}
        detail={`${[i.club_id !== club?.id && i.club_name, format(new Date(`${i.event_date}T00:00:00`), "EEE d MMM"), i.start_time.slice(0, 5)].filter(Boolean).join(", ")}. ${i.can_reply ? "Going?" : "Only the invited player can reply."}`}>
        {i.can_reply && <>
          <button type="button" className="is-yes" disabled={respond.isPending} onClick={() => answer("confirmed")} aria-label={`Yes, I’m going to ${i.title}`}>Yes</button>
          <button type="button" disabled={respond.isPending} onClick={() => answer("declined")} aria-label={`No, I can’t go to ${i.title}`}>No</button>
        </>}
      </HomeNotice>;
    })}
  </div>;
  return <div className="space-y-2" data-testid="player-event-invitations">
    {dashboard && <h2 className="text-sm font-semibold">Please confirm attendance</h2>}
    {awayOnly && <p className="text-xs font-semibold">Invitations from other clubs</p>}
    {invitations.map(i => {
      const shown = eventReplyPresentation(i.status);
      return <Card key={`${i.event_id}:${i.instance_id}:${i.invitation_member_id}:${i.guest_id || "member"}`} className="p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{i.title}</p>
          <p className="text-xs text-muted-foreground">{i.club_name} · {format(new Date(`${i.event_date}T00:00:00`), "EEE d MMM")} · {i.start_time.slice(0, 5)}–{i.end_time.slice(0, 5)}</p>
        </div>
        {!eventId && <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
          <Link to={eventPath(i)} aria-label={`Open ${i.title}`}><CalendarDays className="w-3.5 h-3.5" />Open</Link>
        </Button>}
      </div>
      {eventId && i.description && <p className="text-xs text-muted-foreground whitespace-pre-line">{i.description}</p>}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground" role="status">{shown.statusLabel}</p>
        {i.can_reply ? <div className="flex gap-2">
          {shown.showConfirm && <Button size="sm" variant="outline" disabled={respond.isPending} onClick={() => reply({ event_id: i.event_id, instance_id: i.instance_id, status: "confirmed" })}><Check className="w-3.5 h-3.5 mr-1" />Confirm</Button>}
          <Button size="sm" variant={i.status === "declined" ? "destructive" : "outline"} disabled={respond.isPending} onClick={() => reply({ event_id: i.event_id, instance_id: i.instance_id, status: "declined" })}><X className="w-3.5 h-3.5 mr-1" />{shown.declineLabel}</Button>
        </div> : <p className="text-xs text-muted-foreground">Only the invited player can reply.</p>}
      </div>
    </Card>;
    })}
  </div>;
}