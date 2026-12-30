import { PageHeader } from "@/components/PageHeader";
import { EventVisitingPlayers } from "@/components/EventGuests";
import { EventGuestRecordBook } from "@/components/EventGuestRecordBook";
import { PlayerEventInvitations } from "@/components/PlayerEventInvitations";
import { CreateClubEvent } from "@/components/CreateClubEvent";
import { Card } from "@/components/ui/card";
import { useMemberFrame } from "@/lib/member-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { eventInvitationScope } from "@/lib/events/invitation-scope";
import { fromExt } from "@/lib/supabase-ext";
import { eventInspectionInvitationOnly } from "@/lib/events/dashboard-visibility";

type ClubEventRow = {
  id: string;
  club_id: string;
  title: string;
  description: string | null;
  start_date: string;
  start_time: string;
  end_time: string;
  recurrence: string;
  event_type: string;
  status: string;
  created_by: string;
};

function localDate(date: string, time: string | null) {
  if (!date) return null;
  const d = new Date(`${date}T${(time || "00:00").slice(0, 5)}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default function EventDetail() {
  const memberPage = useMemberFrame();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const addressedInstanceId = searchParams.get("instance");
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeMember, isViewingAs, effectiveUserId } = useMemberContext();
  const invitationMemberId = searchParams.get("member") || activeMember?.id;

  const { data: event, isLoading, error } = useQuery({
    queryKey: ["club-event", id],
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await supabase
        .from("club_events")
        .select("*, club_event_courts(court_id)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return (data || null) as unknown as ClubEventRow | null;
    },
    enabled: !!id,
  });

  // Next upcoming occurrence for recurring events.
  const { data: nextInstance, isSuccess: instanceLoaded } = useQuery({
    queryKey: ["club-event-next-instance", id, addressedInstanceId],
    queryFn: async () => {
      if (!id) return null;
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
      let query = supabase
        .from("club_event_instances")
        .select("id,instance_date,status")
        .eq("event_id", id)
        .eq("status", "scheduled");
      query = addressedInstanceId ? query.eq("id", addressedInstanceId) : query.gte("instance_date", today);
      const { data, error } = await query
        .order("instance_date", { ascending: true })
        .limit(1);
      if (error) throw error;
      return (data || [])[0] || null;
    },
    enabled: !!id && !!event,
  });

  const { data: counts } = useQuery({
    queryKey: ["club-event-rsvp-counts", id, nextInstance?.id],
    queryFn: async () => {
      if (!id) return null;
      const scope = eventInvitationScope(nextInstance?.id);
      const { data, error } = await fromExt(scope.table)
        .select("status")
        .eq(scope.column, scope.id || id);
      if (error) throw error;
      const rows = (data || []) as { status: string }[];
      return {
        confirmed: rows.filter((r) => String(r.status).toLowerCase() === "confirmed").length,
        invited: rows.filter((r) => String(r.status).toLowerCase() === "invited").length,
        declined: rows.filter((r) => String(r.status).toLowerCase() === "declined").length,
      };
    },
    enabled: !!id && !!event && instanceLoaded && (event.recurrence === "once" || !!nextInstance),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <SEO title="Event" path={id ? `/events/${id}` : "/events"} noIndex />
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (event && eventInspectionInvitationOnly(isViewingAs, effectiveUserId, event.created_by)) {
    return (
      <div className="bottom-nav-safe">
        <SEO title="Event invitation" path={`/events/${event.id}`} noIndex />
        <PageHeader title="Event" subtitle={event.title} />
        <div className="px-4 mt-3 space-y-3 mb-20">
          <PlayerEventInvitations memberId={invitationMemberId} eventId={id} instanceId={addressedInstanceId} />
          <Button variant="outline" onClick={() => navigate("/")}>Back to home</Button>
        </div>
      </div>
    );
  }

  if (error || !event) {
    // The event exists but is only visible to members of its club. An
    // anonymous visitor (e.g. someone tapping a WhatsApp invite link in a
    // browser where they are not logged in) gets no row back from the
    // database, so guide them to log in instead of showing a dead end.
    return (
      <div className="bottom-nav-safe">
        <SEO title="Event" path={id ? `/events/${id}` : "/events"} noIndex />
        <PageHeader title="Event" />
        <div className="px-4 mt-3 space-y-3">
          {user && <PlayerEventInvitations memberId={invitationMemberId} eventId={id} instanceId={addressedInstanceId} />}
          <Card className="p-4 text-sm text-muted-foreground space-y-2">
            {!user ? (
              <>
                <p className="font-medium text-foreground">Log in to view this event</p>
                <p>
                  This event is only visible to members of the club. Log in with the account
                  linked to your club membership to see the details and reply Yes or No.
                </p>
                <Button
                  className="mt-1"
                  onClick={() => navigate(`/auth?redirectTo=${encodeURIComponent(`/events/${id}`)}`)}
                >
                  Log in to continue
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium text-foreground">Visiting another club?</p>
                <p>
                  Your invitation above lets you reply without switching clubs.
                  Other event details are available only to the host club. If no invitation
                  appears, ask the organiser to check that you are on the invitation list.
                </p>
              </>
            )}
          </Card>
          <Button variant="outline" onClick={() => navigate("/events")}>
            Back to events
          </Button>
        </div>
      </div>
    );
  }

  const displayDate = (nextInstance as any)?.instance_date || event.start_date;
  const starts = localDate(displayDate, event.start_time);
  const ends = localDate(displayDate, event.end_time);
  const when = `${starts ? format(starts, "EEE, d MMM yyyy · HH:mm") : "Date to be confirmed"}${ends ? ` – ${format(ends, "HH:mm")}` : ""}`;
  const cancelled = String(event.status).toLowerCase() === "cancelled";
  const eventUrlPath = `/events/${event.id}`;
  const seoDescription = (event.description || "").replace(/\s+/g, " ").trim().slice(0, 160) || "Upcoming club event.";

  return (
    <div className="bottom-nav-safe">
      <SEO title={event.title} description={seoDescription} path={eventUrlPath} type="article" noIndex />
      <PageHeader title={memberPage ? event.title : "Event"} subtitle={memberPage ? when : event.title} backTo={memberPage ? "/events" : undefined} />

      <div className="px-4 sm:px-6 lg:px-[5%] mt-3 space-y-3 mb-20">
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {memberPage ? <h2 className="font-semibold">About this event</h2> : <>
                <p className="text-sm font-semibold font-heading">{event.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{when}</p>
              </>}
            </div>
            {cancelled ? (
              <Badge variant="secondary" className="bg-destructive/10 text-destructive">Cancelled</Badge>
            ) : (
              <Badge variant="secondary">{event.recurrence === "once" ? "One-off" : "Recurring"}</Badge>
            )}
          </div>

          {event.description ? (
            <p className="text-sm text-muted-foreground mt-3 whitespace-pre-line">{event.description}</p>
          ) : null}

          {counts ? (
            <p className="mt-3 text-[11px] text-muted-foreground">
              {counts.confirmed} confirmed · {counts.invited} awaiting reply · {counts.declined} declined
            </p>
          ) : null}
        </Card>

        <CreateClubEvent editEvent={event} />

        <PlayerEventInvitations memberId={invitationMemberId} eventId={id} instanceId={addressedInstanceId} />

        <EventVisitingPlayers eventId={id} />
        <EventGuestRecordBook eventId={id} />

        {!memberPage && <Button variant="outline" onClick={() => navigate("/events")}>
          Back to events
        </Button>}
      </div>
    </div>
  );
}
