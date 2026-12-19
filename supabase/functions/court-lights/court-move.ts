type Session = { booking_id: string | null; court_id: number };
type Booking = { id: string; court_id: number | string };

/** Old courts first, even when a member moves from Court 4 to Court 1. */
export function courtMoveOrder<T extends { id: number }>(courts: T[], sessions: Session[], bookings: Booking[]): T[] {
  const sources = new Set(sessions.filter((s) => bookings.some((b) => b.id === s.booking_id && Number(b.court_id) !== s.court_id)).map((s) => s.court_id));
  return [...courts].sort((a, b) => Number(sources.has(b.id)) - Number(sources.has(a.id)));
}

/** Never start another billed session before the old court has safely closed. */
export function courtMovePending(bookingId: string, courtId: number, sessions: Iterable<Session>): boolean {
  return Array.from(sessions).some((s) => s.booking_id === bookingId && s.court_id !== courtId);
}

/** An acknowledged off command alone is not proof that the old lights are off. */
export function courtMoveOffConfirmed(state: { online: boolean | null; output: boolean | null }): boolean {
  return state.online === true && state.output === false;
}