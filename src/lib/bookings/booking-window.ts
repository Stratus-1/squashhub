import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";

/** How many days (today included) members can see and book on the court booking screen. */
export const DEFAULT_BOOKING_DAYS_AHEAD = 7;
export const MIN_BOOKING_DAYS_AHEAD = 1;
export const MAX_BOOKING_DAYS_AHEAD = 60;

export function bookingDaysAhead(club: { booking_days_ahead?: number | null } | null | undefined): number {
  const raw = Number(club?.booking_days_ahead);
  if (!Number.isFinite(raw)) return DEFAULT_BOOKING_DAYS_AHEAD;
  return Math.min(MAX_BOOKING_DAYS_AHEAD, Math.max(MIN_BOOKING_DAYS_AHEAD, Math.round(raw)));
}

/** True when a member (not an admin) may open this day: today up to the last day of the club's window. */
export function isWithinBookingWindow(day: Date, today: Date, daysAhead: number): boolean {
  const d = new Date(day); d.setHours(0, 0, 0, 0);
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  return diff >= 0 && diff <= daysAhead - 1;
}

/** The date from which a member may book this day, or null when it is open already. */
export function bookingOpensOn(day: Date, today: Date, daysAhead: number): Date | null {
  const opens = addDays(startOfDay(day), 1 - daysAhead);
  return differenceInCalendarDays(opens, today) > 0 ? opens : null;
}
