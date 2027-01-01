import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { useEventInvitations } from "@/hooks/use-event-invitations";
import { useLeagueWeekAvailability, type LeagueWeek } from "@/hooks/use-league-week-availability";
import { useTournamentInvites } from "@/hooks/use-tournament-invites";
import { southernAfricaMinutes, southernAfricaToday, tournamentTakesEntries, type HomeInvitation, type OpenHomeEvent, type OpenHomeTournament } from "@/lib/member-pilot";
import { ownEventInvitations } from "@/lib/events/dashboard-visibility";
import { eventAttendanceKey, summariseEventAttendance, type EventAttendanceTarget } from "@/lib/events/attendance-counts";
import { isCurrentTournament, isPastTournament } from "@/lib/tournaments/lifecycle";
import type { ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { finishedOn, resultsSince, type FinishedTournament, type PlayingInData } from "@/lib/playing-in";
import { tournamentEntry, unfinishedEntries, type EnteredTournament } from "@/lib/tournaments/member-agenda";

export type Row = Record<string, any>;
const orThrow = <T,>({ data, error }: { data: T | null; error: unknown }) => {
  if (error) throw error;
  return (data || []) as T;
};
const ids = (values: unknown[]) => [...new Set(values.filter(Boolean))] as string[];
const named = async (table: string, wanted: string[]) =>
  new Map((wanted.length ? orThrow<Row[]>(await fromExt(table).select("id, name").in("id", wanted)) : []).map((row) => [row.id, row.name as string]));
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * What the member Home's two lists need beyond what the dashboard already loads. It reads the same tables as the
 * Courts, Events and Tournaments pages. Answers are saved by useMemberInvites.
 */
export function useMemberHome({ clubId, memberId, matches, events, tournaments, leagues }: {
  clubId: string; memberId: string | null; matches: ReminderMatch[]; events: boolean; tournaments: boolean; leagues: boolean;
}) {
  const today = southernAfricaToday();

  // useMyBookings has only the member's own bookings, not the ones where they are the partner.
  const { data: partnerBookings, isLoading: bookingsLoading } = useQuery({
    queryKey: ["my-bookings", "as-partner", memberId, clubId, today],
    queryFn: async () => {
      const rows = orThrow<Row[]>(await supabase.from("bookings").select("id, date, start_time, end_time, court_id, club_member_id")
        .eq("club_id", clubId).eq("status", "active").eq("opponent_member_id", memberId!).gte("date", today).order("date").order("start_time"));
      const [names, courts] = await Promise.all([
        named("club_members", ids(rows.map((row) => row.club_member_id))),
        named("courts", ids(rows.map((row) => row.court_id))),
      ]);
      return rows.filter((row) => row.club_member_id !== memberId)
        .map((row) => ({ ...row, booked_by_partner: true, opponent_name: names.get(row.club_member_id), court_name: courts.get(row.court_id) }) as Row);
    },
    enabled: !!memberId,
  });

  // Who a tournament game is against, in which tournament and on which court.
  const matchKey = matches.map((match) => [match.id, (match as Row).court_id, match.player_a_member_id, match.player_b_member_id, match.partner_a_member_id, match.partner_b_member_id].join(":")).join(",");
  const { data: matchInfo } = useQuery({
    queryKey: ["member-home-match-info", memberId, matchKey],
    queryFn: async () => {
      const against = (match: Row) => [match.player_a_member_id, match.partner_a_member_id].includes(memberId)
        ? [match.player_b_member_id, match.partner_b_member_id] : [match.player_a_member_id, match.partner_a_member_id];
      const rows = matches as Row[];
      const [players, champs, courts] = await Promise.all([
        named("club_members", ids(rows.flatMap(against))),
        named("club_champs", ids(rows.map((row) => row.champ_id))),
        named("courts", ids(rows.map((row) => row.court_id))),
      ]);
      return new Map(rows.map((row) => [row.id as string, {
        opponent: against(row).map((id) => players.get(id)).filter(Boolean).join(" & "), tournament: champs.get(row.champ_id), court: courts.get(row.court_id),
      }]));
    },
    enabled: !!memberId && matches.length > 0,
    // After a booking the names stay while the court is looked up.
    placeholderData: (before) => before,
  });

  const invitations = useEventInvitations({ memberId, refresh: true, enabled: events });

  // Events anyone may join. Someone who was invited, joined or left has a row of their own and isn't asked again.
  const openEvents = useQuery({
    queryKey: ["club-event-my-rsvps", "open-events", memberId, clubId, today],
    queryFn: async () => {
      const open = orThrow<Row[]>(await fromExt("club_events").select("id, title, description, start_time, start_date, recurrence")
        .eq("club_id", clubId).eq("status", "active").eq("allow_self_join", true));
      if (!open.length) return [];
      const eventIds = open.map((event) => event.id);
      const [days, mine] = await Promise.all([
        fromExt("club_event_instances").select("id, event_id, instance_date, status").in("event_id", eventIds).gte("instance_date", today).order("instance_date").then(orThrow<Row[]>),
        fromExt("club_event_rsvps").select("event_id").eq("club_member_id", memberId!).in("event_id", eventIds).then(orThrow<Row[]>),
      ]);
      const answered = new Set(mine.map((row) => row.event_id));
      const toCome = (date: string, start: string) => date > today || (date === today && minutes(start) > southernAfricaMinutes());
      return open.filter((event) => !answered.has(event.id)).flatMap((event): OpenHomeEvent[] => {
        const own = days.filter((day) => day.event_id === event.id);
        const nextDay = own.find((day) => day.status === "scheduled" && toCome(day.instance_date, event.start_time));
        const date = nextDay?.instance_date
          ?? (event.recurrence === "once" && !own.length && toCome(event.start_date, event.start_time) ? event.start_date : null);
        return date ? [{ id: event.id, title: event.title, description: event.description, date, start_time: event.start_time, instance_id: nextDay?.id || null }] : [];
      });
    },
    enabled: events && !!memberId,
  });

  const homeInvitations = ownEventInvitations((invitations.data || []) as HomeInvitation[], memberId);
  const homeOpenEvents = (openEvents.data || []) as OpenHomeEvent[];
  const attendanceTargets: EventAttendanceTarget[] = [
    ...homeInvitations.map((event) => ({ eventId: event.event_id, instanceId: event.instance_id })),
    ...homeOpenEvents.map((event) => ({ eventId: event.id, instanceId: event.instance_id || null })),
  ];
  const attendanceTargetKey = attendanceTargets.map((target) => eventAttendanceKey(target.eventId, target.instanceId)).sort().join(",");
  const attendance = useQuery({
    queryKey: ["club-event-rsvp-counts", "member-home", memberId, attendanceTargetKey],
    queryFn: async () => {
      const eventIds = ids(attendanceTargets.map((target) => target.eventId));
      const instanceIds = ids(attendanceTargets.map((target) => target.instanceId));
      const [seriesRows, instanceRows] = await Promise.all([
        fromExt("club_event_rsvps").select("event_id, club_member_id, status").in("event_id", eventIds).then(orThrow<Row[]>),
        instanceIds.length
          ? fromExt("club_event_instance_rsvps").select("instance_id, club_member_id, status").in("instance_id", instanceIds).then(orThrow<Row[]>)
          : Promise.resolve([] as Row[]),
      ]);
      return summariseEventAttendance(attendanceTargets, seriesRows, instanceRows);
    },
    enabled: events && !!memberId && attendanceTargets.length > 0 && !invitations.isLoading && !openEvents.isLoading,
  });
  const attendanceFor = (eventId: string, instanceId?: string | null) => attendance.data?.[eventAttendanceKey(eventId, instanceId)];

  // Every current tournament of the club, and whether the member is in it.
  const clubTournaments = useQuery({
    queryKey: ["member-home-tournaments", clubId, memberId],
    queryFn: async () => {
      const champs = orThrow<OpenHomeTournament[]>(await fromExt("club_champs")
        .select("id, name, status, start_date, end_date, scoring_mode, entries_locked, registration_mode, registration_opens_at, registration_closes_at").eq("club_id", clubId))
        .filter((champ) => isCurrentTournament(champ));
      if (!champs.length) return [];
      const mine = `club_member_id.eq.${memberId},partner_member_id.eq.${memberId}`;
      const champIds = champs.map((champ) => champ.id);
      const [registrations, entries] = await Promise.all([
        fromExt("club_champs_registrations").select("champ_id, club_member_id, partner_confirmed, status, registration_status, fee_status, confirmed_at, paid_at, fee_paid_cents").in("champ_id", champIds).or(mine).then(orThrow<Row[]>),
        fromExt("club_champs_entries").select("champ_id, group_number").in("champ_id", champIds).or(mine).then(orThrow<Row[]>),
      ]);
      const inIt = new Set([...registrations.filter((row) => row.status !== "cancelled"), ...entries].map((row) => row.champ_id));
      return champs.map((champ) => ({
        ...champ, asked: inIt.has(champ.id),
        entry: tournamentEntry(registrations.filter((row) => row.champ_id === champ.id), entries.some((row) => row.champ_id === champ.id), memberId!),
        divisions: entries.filter((row) => row.champ_id === champ.id).map((row) => row.group_number as number),
      }));
    },
    enabled: tournaments && !!memberId,
  });

  // Tournaments the member was in that ended a few days ago, to see the results.
  const finishedTournaments = useQuery({
    queryKey: ["member-home-finished-tournaments", clubId, memberId, today],
    queryFn: async (): Promise<FinishedTournament[]> => {
      const since = resultsSince(today);
      const past = orThrow<OpenHomeTournament[]>(await fromExt("club_champs").select("id, name, status, start_date, end_date")
        .eq("club_id", clubId).or(`end_date.gte.${since},end_date.is.null`)).filter((champ) => isPastTournament(champ, today));
      if (!past.length) return [];
      const champIds = past.map((champ) => champ.id), mine = `club_member_id.eq.${memberId},partner_member_id.eq.${memberId}`;
      const [registrations, entries, own, last] = await Promise.all([
        fromExt("club_champs_registrations").select("champ_id, club_member_id, partner_confirmed, status, registration_status, fee_status, confirmed_at, paid_at, fee_paid_cents").in("champ_id", champIds).or(mine).then(orThrow<Row[]>),
        fromExt("club_champs_entries").select("champ_id").in("champ_id", champIds).or(mine).then(orThrow<Row[]>),
        fromExt("club_champs_matches").select("champ_id").in("champ_id", champIds)
          .or(["player_a", "player_b", "partner_a", "partner_b"].map((side) => `${side}_member_id.eq.${memberId}`).join(",")).then(orThrow<Row[]>),
        fromExt("club_champs_matches").select("champ_id, scheduled_date").in("champ_id", champIds).eq("status", "completed")
          .gte("scheduled_date", since).lte("scheduled_date", today).order("scheduled_date", { ascending: false }).then(orThrow<Row[]>),
      ]);
      const here = (champ: { id: string }) => (row: Row) => row.champ_id === champ.id;
      return past.flatMap((champ) => {
        const date = finishedOn(champ, last.find(here(champ))?.scheduled_date, today);
        const wasIn = own.some(here(champ)) || tournamentEntry(registrations.filter(here(champ)), entries.some(here(champ)), memberId!) === "in";
        return date && wasIn ? [{ id: champ.id, name: champ.name, date }] : [];
      });
    },
    enabled: tournaments && !!memberId,
  });

  const tournamentInvites = useTournamentInvites(tournaments && memberId ? [memberId] : []);
  const league = useLeagueWeekAvailability(leagues);

  const invitedTournaments = (tournamentInvites.data || []).filter((entry) => !entry.confirmed_at);
  return {
    clubId, memberId,
    partnerBookings: partnerBookings || [],
    matchInfo,
    invitations: homeInvitations.map((event) => {
      const eventAttendance = event.guest_id ? undefined : attendanceFor(event.event_id, event.instance_id);
      return eventAttendance ? { ...event, attendance: eventAttendance } : event;
    }),
    openEvents: homeOpenEvents.map((event) => {
      const eventAttendance = attendanceFor(event.id, event.instance_id);
      return eventAttendance ? { ...event, attendance: eventAttendance } : event;
    }),
    openTournaments: (clubTournaments.data || []).filter((champ) => !champ.asked && tournamentTakesEntries(champ)) as OpenHomeTournament[],
    // Someone put straight into the draw has games, but no registration.
    enteredTournaments: (clubTournaments.data || []).filter((champ) => !invitedTournaments.some((entry) => entry.champ_id === champ.id)
      && (champ.entry === "in" || champ.entry === "pending" || (!champ.entry && matches.some((match) => match.champ_id === champ.id)))) as EnteredTournament[],
    finishedTournaments: finishedTournaments.data || [],
    invitedTournaments,
    unfinishedEntries: unfinishedEntries(tournamentInvites.data || []),
    /** Every current tournament of the club, also those the member is not in. */
    clubTournaments: clubTournaments.data || [],
    /** Nothing may be called empty before it has loaded. */
    loading: bookingsLoading || [invitations, openEvents, clubTournaments, finishedTournaments, tournamentInvites].some((query) => query.isLoading),
    failed: [invitations, openEvents, clubTournaments, tournamentInvites].some((query) => query.isError),
    league,
  };
}

export type MemberHomeData = Omit<ReturnType<typeof useMemberHome>, "league" | "clubTournaments"> & {
  /** From usePlayingIn. Left out where the club has no tournaments and no league. */
  playing?: PlayingInData;
  league: { weeks: LeagueWeek[] };
  /** Opens the question about this league week again. Left out for who may not answer. */
  askLeague?: (from: string) => void;
  /** An administrator looks at someone's Home: nothing to pay or withdraw for them. */
  lookOnly?: boolean;
};
