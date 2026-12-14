/**
 * Court bookings a barman makes for a member from Counter mode (pure helpers).
 * The server (`bar_counter_*` booking RPCs) is the authority; these only shape
 * what the dialog offers.
 */
export interface CounterDay {
  courts?: Array<{ courtId: number | string; slots?: Array<{ startTime: string; available: boolean; reason?: string | null }> }>;
  courtNames?: Record<string, string>;
}

/** Today plus the club's booking window, as ISO dates (members never book further ahead). */
export function counterBookingDates(today: string, daysAhead: number): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today || "");
  if (!m) return [];
  const span = Math.max(0, Math.min(60, Math.floor(Number(daysAhead) || 0)));
  const start = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Array.from({ length: span + 1 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** Only the slots the member may actually book, per court, in court order. */
export function openCourtSlots(day: CounterDay | null | undefined): Array<{ courtId: number; name: string; times: string[] }> {
  return (day?.courts ?? [])
    .map((c) => ({
      courtId: Number(c.courtId),
      name: day?.courtNames?.[String(c.courtId)] || `Court ${c.courtId}`,
      times: (c.slots ?? []).filter((s) => s.available === true).map((s) => s.startTime),
    }))
    .filter((c) => c.times.length > 0);
}

/** The reason shown when a day has nothing to book (e.g. the member's daily limit). */
export function closedDayReason(day: CounterDay | null | undefined): string | null {
  const reasons = (day?.courts ?? []).flatMap((c) => (c.slots ?? []).filter((s) => !s.available && s.reason).map((s) => String(s.reason)));
  const memberRule = reasons.find((r) => !/already booked|outside booking hours/i.test(r));
  return memberRule ?? null;
}
