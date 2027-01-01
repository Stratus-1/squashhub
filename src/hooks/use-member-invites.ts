import { useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useEventReply } from "@/hooks/use-event-invitations";
import { useLeagueStatus } from "@/components/LeagueStatusLine";
import { useTournamentInvites } from "@/hooks/use-tournament-invites";
import { useAnswerLightShare, useLightShares } from "@/hooks/use-light-share";
import { useClubCurrency } from "@/hooks/use-currency";
import { useMemberContext } from "@/contexts/MemberContext";
import { useAppOpening } from "@/lib/app-opening";
import { notSaved } from "@/lib/friendly-error";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import type { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";
import { annualLeagueInvite, eventInvite, leagueInvite, lightShareInvite, tournamentEntryPath, tournamentInvite, type MemberInvite } from "@/lib/member-invites";
import type { HomeInvitation, MemberAgendaItem } from "@/lib/member-pilot";

/** Closed without an answer, and in which opening of the app. Only an answer ends the question, so this is not saved. */
const postponed = new Map<string, number>();
/** The league week a member wants to answer again. */
let again: string | null = null;
// Home and the bell ask the same questions: postponed or answered in one is so in the other.
let changes = 0;
const listeners = new Set<() => void>();
const changed = () => { changes += 1; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Two people on one login are asked about the same league week, so the member is part of its number. */
const idOf = (memberId: string | null, id: string) => `${memberId}:${id}`;
const leagueId = (memberId: string | null, from: unknown) => idOf(memberId, `league:${from}`);

/** Asks about this league week again, to change the answer. */
export const askLeague = (memberId: string | null, from: string) => { again = leagueId(memberId, from); changed(); };

/** Tapping the club's message about a league week asks again, also after Answer later: it opens the League page, where LeagueQuestion asks. */
export const askFromMessage = (message: { type?: string | null; club_member_id?: string | null; data?: unknown }) => {
  if (message.type === "league_availability" && postponed.delete(leagueId(message.club_member_id ?? null, (message.data as { week_start_date?: string } | null)?.week_start_date))) changed();
};

/** What one person still has to answer. Answers go through the same server functions as the event, tournament and league pages. */
export function useMemberInvites({ clubId, memberId, who, events, tournaments, league, games = [], annualLeague = false, lights = false }: {
  clubId: string; memberId: string | null; /** Their name, to show whose question it is. */ who?: string;
  /** Empty when this member may not answer. */
  events: HomeInvitation[]; tournaments: boolean;
  /** Left out when this member may not answer. */
  league?: Pick<ReturnType<typeof useLeagueWeekAvailability>, "weeks" | "respond">;
  /** The member's own league games, to name them in the question. */
  games?: MemberAgendaItem[];
  /** The once-a-year interest question. False while an administrator is looking on. */
  annualLeague?: boolean;
  /** Whether to share the lights of a game someone booked with them. */
  lights?: boolean;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { switchMember } = useMemberContext();
  const reply = useEventReply(memberId, { quiet: true });
  const opening = useAppOpening();
  useSyncExternalStore(subscribe, () => changes);
  const later = (invites: MemberInvite[]) => {
    again = null;
    for (const invite of invites) postponed.set(invite.id, opening);
    changed();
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
  const annual = useLeagueStatus(annualLeague ? memberId : null);
  const { format: money } = useClubCurrency();
  const shares = useLightShares(lights ? memberId : null);
  const answerLights = useAnswerLightShare();

  const invites = [
    // First: the captain needs it soonest.
    ...(league?.weeks || []).filter((week) => week.asked && (!week.answer || leagueId(memberId, week.from) === again)).map((week) => ({ ...leagueInvite(week, games), again: leagueId(memberId, week.from) === again })),
    ...(annual.data ? [annualLeagueInvite(annual.data)] : []),
    ...(repeating ? events.map((event) => eventInvite(event, repeating.includes(event.event_id), clubId)) : []),
    ...entries.map((entry) => tournamentInvite(entry)),
    ...(shares?.asks || []).map((ask) => lightShareInvite(ask, money)),
  ].filter((invite): invite is MemberInvite => !!invite).map((invite) => ({ ...invite, id: idOf(memberId, invite.id), memberId: memberId ?? undefined, who }));

  /** Resolves once the answer is saved; `later` then keeps it closed while the list reloads. Entering a tournament happens on its own page: categories, partner and fee. */
  const answer = async (invite: MemberInvite, yes: boolean): Promise<void | false> => {
    if (invite.lights?.short && yes) { // topping up comes first
      later([invite]);
      if (memberId) switchMember(memberId);
      navigate("/my-account");
      return false;
    }
    if (invite.lights) {
      await answerLights.mutateAsync({ bookingId: invite.lights.booking_id, game: invite.lights.game, yes, always: invite.always });
      later([invite]);
      return;
    }
    if (invite.annualLeague) {
      const { error } = await rpcExt("set_league_interest", { _club_member_id: memberId!, _interested: yes });
      if (error) {
        toast.error(notSaved(error, "Could not save your answer. Please try again."));
        throw error;
      }
      await qc.invalidateQueries({ queryKey: ["member-league-status", memberId] });
      await qc.invalidateQueries({ queryKey: ["club-member-league-interest", clubId] });
      later([invite]);
      return;
    }
    if (invite.event) {
      await reply.mutateAsync({ event_id: invite.event.event_id, instance_id: invite.event.instance_id, status: yes ? "confirmed" : "declined" });
      later([invite]);
      return;
    }
    if (invite.league) {
      await league!.respond.mutateAsync({ response: yes ? "available" : "unavailable", week: invite.league.from, quiet: true });
      later([invite]);
      return;
    }
    const entry = invite.tournament!;
    if (yes) {
      later([invite]);
      if (memberId && !entry.invite_token) switchMember(memberId); // without a link of its own the page enters the selected person
      navigate(tournamentEntryPath(entry));
      return;
    }
    const { data, error } = await fromExt("club_champs_registrations").update({ status: "cancelled" }).eq("id", entry.id).select("id");
    if (error || !data?.length) {
      toast.error(notSaved(error, "Could not save your answer. Please try again."));
      throw error || new Error("Nothing was saved");
    }
    later([invite]);
    await supabase.from("notifications").update({ read: true }).eq("read", false).eq("club_member_id", memberId!).filter("data->>registration_id", "eq", entry.id);
    for (const key of ["dashboard-tournament-invites", "tournament-invite-registration", "member-home-tournaments", "notifications", "notifications-unread-count", "unread-notifications-modal"]) qc.invalidateQueries({ queryKey: [key] });
  };

  return {
    /** Every open question, also the postponed ones: for the bell. */
    all: invites,
    /** What may pop up now. */
    due: invites.filter((invite) => invite.again || postponed.get(invite.id) !== opening),
    answer,
    /** Until the app is opened again. */
    later,
  };
}
