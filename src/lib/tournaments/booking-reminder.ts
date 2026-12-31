/**
 * "Please make your court booking" reminder.
 *
 * A player selected for a tournament/championship round must book a court and
 * later enter the result. This module holds the pure rule for deciding which
 * of a member's matches still need a court booking, so the dashboard nudge can
 * be tested without the database.
 */
import { addDays, format, parseISO } from "date-fns";
import { isMatchTerminal, isParticipant, isUnscheduled, type SelfScheduleMatchLike } from "./self-schedule";

export interface ReminderMatch extends SelfScheduleMatchLike {
  champ_id?: string | null;
  stage?: string | null;
  group_number?: number | null;
  /** The organiser sets the court and time of this round, so its players book nothing. */
  organiser_plans?: boolean;
  /** Minutes, when the tournament has its own length for a game. */
  duration?: number | null;
}

/** Matches where this member still has to arrange a court/date/time: both sides are known, it is not being played, and the organiser doesn't do it. */
export function matchesNeedingBooking(
  matches: ReminderMatch[],
  memberId?: string | null,
): ReminderMatch[] {
  if (!memberId) return [];
  return matches.filter(
    (m) => isParticipant(m, memberId) && !isMatchTerminal(m) && isUnscheduled(m) && !!m.player_a_member_id && !!m.player_b_member_id && !m.organiser_plans && m.status !== "in_progress",
  );
}

/** The one to book first in each tournament: a round robin can have many games open, and Home shows only the next. */
export function nextToBook(matches: ReminderMatch[], memberId?: string | null): ReminderMatch[] {
  const next = new Map<string, ReminderMatch>();
  // The same date: the earlier round, and otherwise always the same one, or a hidden bar would come back for another game.
  const by = (match: ReminderMatch) => `${match.play_by || "9999"} ${String(match.round_number ?? 999).padStart(3, "0")} ${match.id ?? ""}`;
  for (const match of matchesNeedingBooking(matches, memberId)) {
    const key = match.champ_id || match.id || "", other = next.get(key);
    if (!other || by(match) < by(other)) next.set(key, match);
  }
  return [...next.values()].sort((a, b) => by(a).localeCompare(by(b)));
}

/**
 * The bars on Home. After a booking the next one doesn't ask at once: while a booked game in the same tournament is
 * still to come it waits, until three days before it must be played. You're playing in always has it.
 */
export function remindToBook(matches: ReminderMatch[], memberId: string | null | undefined, today: string): ReminderMatch[] {
  const soon = format(addDays(parseISO(today), 3), "yyyy-MM-dd");
  const booked = new Set(matches.filter((m) => isParticipant(m, memberId) && !isMatchTerminal(m) && !isUnscheduled(m) && m.scheduled_date! >= today).map((m) => m.champ_id));
  return nextToBook(matches, memberId).filter((m) => !booked.has(m.champ_id) || (!!m.play_by && m.play_by.slice(0, 10) <= soon));
}

/** Player-facing nudge text, or null when nothing is outstanding. */
export function bookingReminderMessage(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? "Please make your court booking for your next upcoming game."
    : `Please make your court bookings — you have ${count} games without a court yet.`;
}
