import { useReducer } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useEventReply } from "@/hooks/use-event-invitations";
import { useTournamentInvites } from "@/hooks/use-tournament-invites";
import { useAppOpening } from "@/lib/app-opening";
import { fromExt } from "@/lib/supabase-ext";
import { eventInvite, tournamentInvite, type MemberInvite } from "@/lib/member-invites";
import type { HomeInvitation } from "@/lib/member-pilot";
import { inviteePath } from "@/lib/tournaments/invite-link";

/** Closed without an answer, and in which opening of the app. Only an answer ends the question, so this is not saved. */
const postponed = new Map<string, number>();

/** The member's unanswered invitations, for the pop-up on Home. Answers go through the same server functions as the event and tournament pages. */
export function useMemberInvites({ clubId, memberId, events, tournaments }: {
  clubId: string; memberId: string | null;
  /** From useMemberHome. Empty when this member may not answer. */
  events: HomeInvitation[]; tournaments: boolean;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const reply = useEventReply(memberId, { quiet: true });
  const opening = useAppOpening();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const later = (invites: MemberInvite[]) => {
    for (const invite of invites) postponed.set(invite.id, opening);
    redraw();
  };
  const eventIds = [...new Set(events.map((event) => event.event_id))].sort();
  const { data: repeating } = useQuery({
    queryKey: ["repeating-events", eventIds.join(",")],
    queryFn: async () => {
      const { data, error } = await fromExt("club_events").select("id").in("id", eventIds).neq("recurrence", "once");
      if (error) throw error;
      return (data as { id: string }[]).map((event) => event.id);
    },
    enabled: eventIds.length > 0,
  });
  const { data: entries = [] } = useTournamentInvites(tournaments && memberId ? [memberId] : []);

  const invites = [
    ...(repeating ? events.map((event) => eventInvite(event, repeating.includes(event.event_id), clubId)) : []),
    ...entries.map((entry) => tournamentInvite(entry)),
  ].filter((invite): invite is MemberInvite => !!invite);

  /** Resolves once the answer is saved; `later` then keeps it closed while the list reloads. Entering a tournament happens on its own page: categories, partner and fee. */
  const answer = async (invite: MemberInvite, yes: boolean) => {
    if (invite.event) {
      await reply.mutateAsync({ event_id: invite.event.event_id, instance_id: invite.event.instance_id, status: yes ? "confirmed" : "declined" });
      later([invite]);
      return;
    }
    const entry = invite.tournament!;
    if (yes) {
      later([invite]);
      navigate(entry.invite_token ? inviteePath(entry.invite_token) : `/club-champs/${entry.champ_id}`);
      return;
    }
    const { data, error } = await fromExt("club_champs_registrations").update({ status: "cancelled" }).eq("id", entry.id).select("id");
    if (error || !data?.length) {
      toast.error(error?.message || "Could not save your answer. Please try again.");
      throw error || new Error("Nothing was saved");
    }
    later([invite]);
    await supabase.from("notifications").update({ read: true }).eq("read", false).eq("club_member_id", memberId!).filter("data->>registration_id", "eq", entry.id);
    for (const key of ["dashboard-tournament-invites", "tournament-invite-registration", "member-home-open-tournaments", "notifications", "notifications-unread-count", "unread-notifications-modal"]) qc.invalidateQueries({ queryKey: [key] });
  };

  return {
    due: invites.filter((invite) => postponed.get(invite.id) !== opening),
    answer,
    /** Until the app is opened again. */
    later,
  };
}
