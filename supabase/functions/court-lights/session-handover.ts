// A new booking must not inherit the previous booking's still-open light session.
// Shelly's own timer normally ended the old output at the old booking's end.

export type HandoverBooking = {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
};

function inProgress(booking: HandoverBooking, today: string, timeNow: string): boolean {
  return booking.date === today && timeNow >= booking.start_time.slice(0, 5) && timeNow < booking.end_time.slice(0, 5);
}

/** The scheduled end of a booking that has passed, otherwise null. */
export function endedBookingCloseAt(booking: HandoverBooking | null, today: string, timeNow: string, now: Date): Date | null {
  if (!booking || booking.date !== today || timeNow < booking.end_time.slice(0, 5)) return null;
  const endMinutes = Number(booking.end_time.slice(0, 2)) * 60 + Number(booking.end_time.slice(3, 5));
  const nowMinutes = Number(timeNow.slice(0, 2)) * 60 + Number(timeNow.slice(3, 5));
  return new Date(now.getTime() - Math.max(0, nowMinutes - endMinutes) * 60_000);
}

/**
 * Return the instant at which the old session must close when a different
 * booking now owns the court, or null when the existing session may continue.
 * An ended old booking closes at its scheduled end, not when a later sweep
 * eventually notices it; this prevents charging the old player for the gap.
 */
export function lightSessionHandover(args: {
  existingBookingId: string;
  activeBooking: HandoverBooking | null;
  existingBooking: HandoverBooking | null;
  today: string;
  timeNow: string;
  now: Date;
}): { closeAt: Date } | null {
  const { existingBookingId, activeBooking, existingBooking, today, timeNow, now } = args;
  if (!activeBooking || activeBooking.id === existingBookingId) return null;
  if (existingBooking && inProgress(existingBooking, today, timeNow)) return null;
  if (!existingBooking || existingBooking.date !== today) return { closeAt: now };
  return { closeAt: endedBookingCloseAt(existingBooking, today, timeNow, now) ?? now };
}
