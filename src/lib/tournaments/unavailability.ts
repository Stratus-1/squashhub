/**
 * Player unavailability for a tournament: ONE day and time per entry (more than one means the player should
 * withdraw). Switched on per tournament by the organiser (`beta_lifecycle.invite.allowUnavailability`);
 * database RPCs `champ_unavailability_get` / `_set` / `_list` are the authority.
 */
import { format } from "date-fns";

export type Unavailability = { date: string; from: string; to: string };
export type UnavailabilityRow = { club_member_id: string; name?: string | null; unavailable_date: string | null; time_from: string | null; time_to: string | null };

const toMin = (t: string) => { const [h, m] = String(t).slice(0, 5).split(":").map(Number); return h * 60 + (m || 0); };

/** First thing wrong with what the player entered, or null when it can be saved. */
export function unavailabilityProblem(u: Unavailability, range?: { min?: string | null; max?: string | null }): string | null {
  if (!u.date) return "Choose the day.";
  if (range?.min && u.date < range.min) return "Choose a day during the tournament.";
  if (range?.max && u.date > range.max) return "Choose a day during the tournament.";
  if (!u.from || !u.to) return "Choose from and until times.";
  if (toMin(u.from) >= toMin(u.to)) return "The until time must be later than the from time.";
  return null;
}

export function unavailabilityLabel(u: Unavailability): string {
  return `${format(new Date(`${u.date}T12:00:00`), "EEE d MMM")} ${u.from.slice(0, 5)}–${u.to.slice(0, 5)}`;
}

/** Scheduler blocks: each player is "busy" (on no court) for the time they said they cannot play. */
export function unavailabilityBusy(rows: UnavailabilityRow[]): Array<{ date: string; courtId: number; start: number; end: number; people: string[] }> {
  return rows.flatMap((r) => (r.unavailable_date && r.time_from && r.time_to && toMin(r.time_from) < toMin(r.time_to)
    ? [{ date: String(r.unavailable_date).slice(0, 10), courtId: -1, start: toMin(r.time_from), end: toMin(r.time_to), people: [r.club_member_id] }]
    : []));
}

/** The same times for the day allocator (`fillDay` / `placeByDayCategories`). */
export function awayTimes(rows: UnavailabilityRow[] | null | undefined): Array<{ memberId: string; date: string; start: number; end: number }> {
  return unavailabilityBusy(rows ?? []).map((b) => ({ memberId: b.people[0], date: b.date, start: b.start, end: b.end }));
}
