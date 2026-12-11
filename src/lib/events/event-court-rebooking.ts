export type EventSlot = { court_id: number; date: string; start_time: string; end_time: string };
export type HeldBooking = EventSlot & { event_id: string | null; status: string };

const hhmm = (t: string) => String(t).slice(0, 5);

/**
 * True when the slot is already held by this same event's own active booking.
 * Saving an event again must then keep that booking instead of reporting the
 * event as clashing with itself.
 */
export function eventAlreadyHoldsSlot(existing: HeldBooking[], row: EventSlot, eventId: string) {
  return existing.some((b) =>
    b.event_id === eventId &&
    b.status === "active" &&
    b.court_id === row.court_id &&
    b.date === row.date &&
    hhmm(b.start_time) === hhmm(row.start_time) &&
    hhmm(b.end_time) === hhmm(row.end_time));
}
