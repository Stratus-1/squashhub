import { bookingsForGridRow } from "@/lib/booking-grid";
import { eventBookingLabel } from "@/lib/bookings/booking-presentation";
import { toMin } from "@/lib/peak-hours";

/** Presentation only: how one day of court bookings is drawn. Nothing here decides who may book. */
export type DayBooking = { id: string; court_id: number; start_time: string; end_time: string; [key: string]: any };
export type FreeSlot = { time: string; start: number; end: number };
/** `lane` of `lanes`: bookings of one court that overlap stand beside each other, so none is hidden. */
export type TakenBlock = { booking: DayBooking; start: number; end: number; lane: number; lanes: number };
export type CourtDay = { courtId: number; free: FreeSlot[]; taken: TakenBlock[] };

export const isClosed = (booking: Partial<DayBooking>) => !!booking.is_blocked || booking.booking_type === "ops";
/** Two people playing. An event's courts and a closing are saved in the name of whoever made them, but are no game of theirs. */
export const isGame = (booking: Partial<DayBooking>) => !isClosed(booking) && booking.source !== "club_event" && !booking.event_id;

/** The organiser's block for a championship evening, as opposed to a game in it. */
export const isChampionshipHold = (booking: any) =>
  !booking.is_champ && /^\s*club\s+championship/i.test(String(booking.external_booker_name || booking.guest_name || ""));

export function courtDay(
  layout: { rows: string[]; cell: (courtId: number, time: string) => number | null },
  courtIds: number[], bookings: DayBooking[],
): CourtDay[] {
  return courtIds.map((courtId) => {
    const free: FreeSlot[] = [];
    const holds: Omit<TakenBlock, "lane" | "lanes">[] = [];
    let opens = Infinity, closes = 0;
    for (const time of layout.rows) {
      const minutes = layout.cell(courtId, time);
      if (minutes == null) continue;
      const start = toMin(time), end = start + minutes;
      opens = Math.min(opens, start);
      closes = Math.max(closes, end);
      const here = bookingsForGridRow(bookings, courtId, time, minutes);
      if (!here.length) free.push({ time, start, end });
      // A hold shows only where no game has taken its place.
      else if (here.every(isChampionshipHold)) {
        const last = holds[holds.length - 1];
        if (last?.booking === here[0] && last.end === start) last.end = end;
        else holds.push({ booking: here[0], start, end });
      }
    }
    const games = bookings.filter((booking) => booking.court_id === courtId && !isChampionshipHold(booking))
      .map((booking) => ({ booking, start: Math.max(opens, toMin(booking.start_time)), end: Math.min(closes, toMin(booking.end_time)) }))
      .filter((block) => block.end > block.start);
    const blocks = [...games, ...holds].sort((a, b) => a.start - b.start);
    // Give each overlapping group consistent lanes. A overlaps B and B overlaps
    // C, while A and C may share a lane because they do not overlap each other.
    const taken: TakenBlock[] = [];
    let group: typeof blocks = [], groupEnd = 0;
    const flush = () => {
      const laneEnds: number[] = [];
      const placed = group.map((block) => {
        let lane = laneEnds.findIndex((end) => end <= block.start);
        if (lane < 0) { lane = laneEnds.length; laneEnds.push(block.end); }
        else laneEnds[lane] = block.end;
        return { ...block, lane };
      });
      taken.push(...placed.map((block) => ({ ...block, lanes: laneEnds.length })));
      group = [];
    };
    for (const block of blocks) {
      if (group.length && block.start >= groupEnd) flush();
      group.push(block);
      groupEnd = Math.max(groupEnd, block.end);
    }
    if (group.length) flush();
    return { courtId, free, taken };
  });
}

/** How many times are free between two times of the day, over all courts. */
export function countFree(bookings: DayBooking[], courtIds: number[], times: string[], slotMinutes: number): number {
  return times.reduce((sum, time) => sum + courtIds.filter((court) => !bookingsForGridRow(bookings, court, time, slotMinutes).length).length, 0);
}

/** "<League ordinal> R<round> · Team A vs Team B", from titles such as "2nd League round 1 - A vs B". */
function formatLeagueLabel(raw: string): string {
  const dashIdx = raw.indexOf(" - ");
  const head = (dashIdx >= 0 ? raw.slice(0, dashIdx) : raw).trim();
  const matchup = dashIdx >= 0 ? raw.slice(dashIdx + 3).trim() : "";
  // League ordinal (1st/2nd/3rd/Nth or a number); 1st without one.
  const ordMatch = head.match(/(\d+)(?:st|nd|rd|th)?/i);
  const leagueNum = ordMatch ? parseInt(ordMatch[1], 10) : 1;
  const ord = (n: number) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  const roundMatch = head.match(/round\s*(\d+)/i);
  const roundPart = roundMatch ? ` R${roundMatch[1]}` : "";
  const prefix = `${ord(leagueNum)} League${roundPart}`;
  return matchup ? `${prefix} · ${matchup}` : prefix;
}

/** What a booking is called on the court grid: an event, league or tournament by its name, a game by its two players. */
export function bookingGridLabel(booking: any): { isEvent: boolean; event: string | null; player: string | null; opponent: string | null } {
  const title = booking?.guest_name ? String(booking.guest_name) : "";
  const isLeague = /\bleague\b|\bround\s*\d/i.test(title);
  // Events made in the app are called "Club — Title"; `is_club_booking` is not a real column, so the dash is the marker.
  const looksLikeEvent = title.includes(" — ");
  const isTournament = !!booking?.is_champ || String(booking?.external_id || "").startsWith("champ:");
  const isClubEvent = booking?.source === "club_event" && (!!title || isTournament);
  const isEvent = isClubEvent || isTournament || (!!booking?.is_club_booking && !!title) || isLeague || looksLikeEvent;
  const event = !isEvent ? null
    : booking?.champ_compact_title
      || (isLeague ? formatLeagueLabel(title)
        // Club events read "Event name – Event", without the club name in front.
        : !isTournament && title && (isClubEvent || looksLikeEvent) ? eventBookingLabel(title)
        : title || booking?.player_name || "Tournament");
  const name = (value: unknown) => (value ? String(value).trim() : null);
  return { isEvent, event, player: name(booking?.player_name), opponent: isEvent ? null : name(booking?.opponent_name) };
}
