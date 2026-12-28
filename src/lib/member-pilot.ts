import { addDays, format, parseISO } from "date-fns";
import { isGame } from "@/lib/bookings/court-day";
import { eventAttendanceText, type EventAttendance } from "@/lib/events/attendance-counts";

export const RIVERSIDE_MEMBER_PILOT_CLUB_ID = "11111111-1111-1111-1111-111111111111";

/**
 * Shared member presentation, approved for every club on 26 December 2026.
 * Keep the existing name for callers; never use it for permissions, writes or competition rules.
 * A missing club stays on the unscoped/landing presentation until club resolution finishes.
 * Associations, zones and other non-club tenants keep their own screens: pass the club record, not just its id.
 */
export function isRiversideMemberPilot(club?: string | { id?: string | null; tenant_type?: string | null } | null): boolean {
  const clubId = typeof club === "string" ? club : club?.id;
  if (typeof club === "object" && club?.tenant_type === "association") return false;
  return typeof clubId === "string" && clubId.trim().length > 0;
}

/** One line of a list on the member Home: a day, a name, one line of detail, and where a tap goes. */
export type MemberAgendaItem = {
  id: string;
  date: string;
  time?: string | null;
  title: string;
  subtitle: string;
  to: string;
  /** What the member answered, or that they still have to. Stands out from the rest of the line. */
  answer?: string;
  /** A league game the captain picked this member for. */
  picked?: boolean;
};

/**
 * PLACEHOLDERS: words shown while SquashHub has nothing saved for a line, so a member never sees a gap.
 * Fill the column named beside each one and the real detail takes its place by itself.
 */
export const HOME_PLACEHOLDERS = {
  gameTime: "Time to be confirmed", // platform_league_fixtures.start_time
  gameVenue: "Venue to be confirmed", // platform_league_fixtures.venue_name
  closingDate: "Entries are open", // club_champs.registration_closes_at
};

export const NOT_ANSWERED = "Not answered yet";

const clock = (time?: string | null) => (time ? String(time).slice(0, 5) : null);
const sentence = (...parts: (string | null | undefined | false)[]) => parts.map((part) => String(part || "").trim().replace(/\.$/, "")).filter(Boolean).join(". ");
export const inDateOrder = <T extends { id: string; date: string; time?: string | null }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => a.date.localeCompare(b.date) || String(a.time || "99:99").localeCompare(String(b.time || "99:99")) || a.id.localeCompare(b.id));

/** The last day Coming up for you looks at. Only a court the member booked and a tournament's one line may be later. */
export const homeHorizon = (today: string) => format(addDays(parseISO(today), 14), "yyyy-MM-dd");

/** Bookings and league games in one list, from the dashboard's existing real data. An event is listed by its own invitation, never by its courts. */
export function memberAgenda(bookings: any[] = [], fixtures: any[] = []): MemberAgendaItem[] {
  const bookingRows: MemberAgendaItem[] = bookings.filter(isGame).map((booking) => ({
    id: `booking-${booking.id}`,
    date: String(booking.date || ""),
    time: clock(booking.start_time),
    title: [booking.court_name || "Court booking", clock(booking.start_time)].filter(Boolean).join(", "),
    subtitle: booking.booked_by_partner ? `${booking.opponent_name || "Your partner"} booked it` : booking.opponent_name ? `With ${booking.opponent_name}` : "No partner yet",
    to: `/bookings?date=${booking.date}`,
  }));
  const fixtureRows: MemberAgendaItem[] = fixtures.map((fixture) => {
    const time = clock(fixture.fixture_time || fixture.start_time);
    return {
      id: `fixture-${fixture.id}`,
      date: String(fixture.fixture_date || ""),
      time,
      title: `${fixture.home_team_code || "Your team"} vs ${fixture.away_team_code || "Opponent"}`,
      subtitle: sentence(time || HOME_PLACEHOLDERS.gameTime, fixture.division || "League", fixture.venue_name || HOME_PLACEHOLDERS.gameVenue),
      to: `/league-games/${fixture.id}`,
      picked: !!fixture.inLineup,
    };
  });
  return inDateOrder([...bookingRows, ...fixtureRows].filter((row) => row.date));
}

export type HomeInvitation = {
  event_id: string; instance_id: string | null; club_id: string; club_name: string; title: string; description: string | null;
  event_date: string; start_time: string; status: string; invitation_member_id: string; guest_id: string | null; can_reply: boolean;
  attendance?: EventAttendance;
};

/** An event the member is invited to, with their own answer. The answer itself is given in the pop-up or on the event's page. */
export function eventRow(event: HomeInvitation, clubId: string, memberId: string | null): MemberAgendaItem {
  const answer = event.status === "confirmed" ? "You’re going" : event.status === "declined" ? "You can’t go"
    : event.can_reply && event.status !== "left" ? NOT_ANSWERED : undefined;
  return {
    id: `event-${event.event_id}:${event.instance_id}:${event.invitation_member_id}:${event.guest_id || "member"}`,
    date: event.event_date,
    time: clock(event.start_time),
    title: event.title,
    subtitle: sentence(clock(event.start_time), event.club_id !== clubId && event.club_name, !["confirmed", "declined"].includes(event.status) && event.description?.split("\n")[0], event.guest_id ? null : eventAttendanceText(event.attendance)),
    answer,
    to: `/events/${event.event_id}?member=${memberId}${event.instance_id ? `&instance=${event.instance_id}` : ""}`,
  };
}

export type OpenHomeEvent = { id: string; title: string; description: string | null; date: string; start_time: string; instance_id?: string | null; attendance?: EventAttendance };

/** An event anyone at the club may join without an invitation: on the list of events, its own page has no Join button. */
export const openEventRow = (event: OpenHomeEvent): MemberAgendaItem => ({
  id: `open-${event.id}:${event.date}`, date: event.date, time: clock(event.start_time), title: event.title,
  subtitle: sentence(clock(event.start_time), event.description?.split("\n")[0], "Open to everyone", eventAttendanceText(event.attendance)), to: "/events",
});

export type OpenHomeTournament = {
  id: string; name: string; status: string | null; start_date: string | null; end_date: string | null; entries_locked: boolean | null;
  registration_mode: string | null; registration_opens_at: string | null; registration_closes_at: string | null;
};

/** Same rule as "open for registration" in MyChampionships. */
export function tournamentTakesEntries(champ: OpenHomeTournament, now = new Date()): boolean {
  if (champ.entries_locked || champ.registration_mode !== "open") return false;
  if (champ.registration_opens_at && now < new Date(champ.registration_opens_at)) return false;
  return !(champ.registration_closes_at && now > new Date(champ.registration_closes_at));
}

export const shortDay = (date: string) => new Date(date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).replace(",", "");

export const tournamentRow = (champ: OpenHomeTournament, today: string): MemberAgendaItem => ({
  // One that has already begun counts as today's.
  id: `tournament-${champ.id}`, date: champ.start_date && champ.start_date > today ? champ.start_date : today, title: champ.name,
  subtitle: sentence("Tournament", champ.registration_closes_at ? `Enter by ${shortDay(champ.registration_closes_at)}` : HOME_PLACEHOLDERS.closingDate),
  to: `/club-champs/${champ.id}`,
});

/** Today at the club, whatever the phone's own time zone. */
export const southernAfricaToday = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });

/** Southern African club time, independent of the browser's own time zone. */
export function southernAfricaMinutes(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
  return hour * 60 + minute;
}
