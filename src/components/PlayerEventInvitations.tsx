import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarDays, Check, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { toast } from "sonner";
import { format } from "date-fns";
import { dashboardAttendanceDue, eventReplyPresentation, ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { useEffect, useRef, useState } from "react";

export function PlayerEventInvitations({ memberId, eventId, instanceId, awayOnly = false, dashboard = false, onResolved }: {
  memberId?: string | null; eventId?: string; instanceId?: string | null; awayOnly?: boolean; dashboard?: boolean; onResolved?: () => void;
}) {
  const { activeMember } = useMemberContext();
  const { club } = useClubContext();
  const selectedId = memberId || activeMember?.id;
  const qc = useQueryClient();
  const resolved = useRef(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!dashboard) return;
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [dashboard]);
  const { data = [], isLoading, error } = useQuery({
    queryKey: ["player-event-invitations", selectedId, eventId, instanceId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_event_invitations", {
        _member_id: selectedId!, _event_id: eventId || undefined, _instance_id: instanceId || undefined,
      });
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedId,
    refetchInterval: dashboard ? 60_000 : false,
  });
  const respond = useMutation({
    mutationFn: async ({ event_id, instance_id, status }: { event_id: string; instance_id: string | null; status: string }) => {
      const { error } = await supabase.rpc("my_event_invitation_reply", {
        _member_id: selectedId!, _event_id: event_id, _instance_id: instance_id!, _status: status,
      });
      if (error) throw error;
    },
    onSuccess: (_data, vars) => {
      for (const key of ["player-event-invitations", "club-event-rsvps-data", "club-event-my-rsvps", "event-invite-rsvps", "club-event-rsvp-counts", "event-guests"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      toast.success(vars.status === "confirmed" ? "You're confirmed — see you there!" : "RSVP declined");
      resolved.current = true;
      onResolved?.();
    },
    onError: (e: Error) => toast.error(e.message || "Could not update your RSVP"),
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
  return <div className="space-y-2" data-testid="player-event-invitations">
    {dashboard && <h2 className="text-sm font-semibold">Please confirm attendance</h2>}
    {awayOnly && <p className="text-xs font-semibold">Invitations from other clubs</p>}
    {invitations.map(i => {
      const reply = eventReplyPresentation(i.status);
      return <Card key={`${i.event_id}:${i.instance_id}:${i.invitation_member_id}:${i.guest_id || "member"}`} className="p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{i.title}</p>
          <p className="text-xs text-muted-foreground">{i.club_name} · {format(new Date(`${i.event_date}T00:00:00`), "EEE d MMM")} · {i.start_time.slice(0, 5)}–{i.end_time.slice(0, 5)}</p>
        </div>
        {!eventId && <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
          <Link to={`/events/${i.event_id}?member=${selectedId}${i.instance_id ? `&instance=${i.instance_id}` : ""}`} aria-label={`Open ${i.title}`}><CalendarDays className="w-3.5 h-3.5" />Open</Link>
        </Button>}
      </div>
      {eventId && i.description && <p className="text-xs text-muted-foreground whitespace-pre-line">{i.description}</p>}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground" role="status">{reply.statusLabel}</p>
        {i.can_reply ? <div className="flex gap-2">
          {reply.showConfirm && <Button size="sm" variant="outline" disabled={respond.isPending} onClick={() => respond.mutate({ event_id: i.event_id, instance_id: i.instance_id, status: "confirmed" })}><Check className="w-3.5 h-3.5 mr-1" />Confirm</Button>}
          <Button size="sm" variant={i.status === "declined" ? "destructive" : "outline"} disabled={respond.isPending} onClick={() => respond.mutate({ event_id: i.event_id, instance_id: i.instance_id, status: "declined" })}><X className="w-3.5 h-3.5 mr-1" />{reply.declineLabel}</Button>
        </div> : <p className="text-xs text-muted-foreground">Only the invited player can reply.</p>}
      </div>
    </Card>;
    })}
  </div>;
}