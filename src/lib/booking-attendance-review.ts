/** Attendance evidence is positive-only: missing GPS never establishes absence. */
export function needsAttendanceReview(
  booking: { date: string; start_time: string; source?: string; booking_type?: string; event_id?: string | null }, arrived: boolean, now: number,
  trialStarted?: string | null, trialUntil?: string | null,
): boolean {
  if (arrived) return false;
  const start = new Date(`${booking.date}T${booking.start_time}+02:00`).getTime();
  if (trialStarted) {
    if ((booking.source && booking.source !== "squashhub") || (booking.booking_type && booking.booking_type !== "match") || booking.event_id) return false;
    if (start < Date.parse(trialStarted) || (trialUntil && start >= Date.parse(trialUntil))) return false;
    return now >= start + 15 * 60_000;
  }
  return now >= start;
}
