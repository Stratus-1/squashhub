export const RIVERSIDE_MEMBER_PILOT_CLUB_ID = "11111111-1111-1111-1111-111111111111";

/** Visual pilot only: never use this flag for permissions, writes or competition rules. */
export function isRiversideMemberPilot(clubId?: string | null): boolean {
  return clubId === RIVERSIDE_MEMBER_PILOT_CLUB_ID;
}

export type MemberAgendaItem = {
  id: string;
  date: string;
  time?: string | null;
  title: string;
  subtitle: string;
  to: string;
  action: string;
};

/** One chronological Coming up list from the dashboard's existing real data. */
export function memberAgenda(bookings: any[] = [], fixtures: any[] = [], limit = 4): MemberAgendaItem[] {
  const bookingRows: MemberAgendaItem[] = bookings.map((booking) => ({
    id: `booking-${booking.id}`,
    date: String(booking.date || ""),
    time: booking.start_time ? String(booking.start_time).slice(0, 5) : null,
    title: [booking.court_name || "Court booking", booking.opponent_name ? `vs ${booking.opponent_name}` : ""].filter(Boolean).join(" · "),
    subtitle: [booking.start_time?.slice(0, 5), booking.end_time?.slice(0, 5)].filter(Boolean).join("–") || "Court booking",
    to: "/bookings",
    action: "View",
  }));
  const fixtureRows: MemberAgendaItem[] = fixtures.map((fixture) => ({
    id: `fixture-${fixture.id}`,
    date: String(fixture.fixture_date || ""),
    time: fixture.fixture_time ? String(fixture.fixture_time).slice(0, 5) : null,
    title: `${fixture.home_team_code || "Your team"} vs ${fixture.away_team_code || "Opponent"}`,
    subtitle: [fixture.division || (fixture.isTournament ? "Tournament" : "League"), fixture.fixture_time?.slice(0, 5), fixture.venue_name].filter(Boolean).join(" · "),
    to: fixture.isTournament ? `/club-champs/${fixture.champId}` : `/league-games/${fixture.id}`,
    action: "Open",
  }));
  return [...bookingRows, ...fixtureRows]
    .filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || "99:99").localeCompare(String(b.time || "99:99")) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** Southern African club time, independent of the browser's own time zone. */
export function southernAfricaMinutes(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
  return hour * 60 + minute;
}
