/** "Tell me when this slot opens": a member waits for a booked court slot and is emailed when it frees up. */
export type SlotWatch = { court_id: number; start_time: string; end_time: string; waiting: number; mine: boolean };

const mins = (t: unknown) => {
  const [h, m] = String(t || "").slice(0, 5).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Waiting players on the slot a booking occupies (numbers only; names are never shared). */
export function watchForBooking(watches: SlotWatch[] | null | undefined, booking: any): { waiting: number; mine: boolean } | null {
  if (!booking || !watches?.length) return null;
  const s = mins(booking.start_time), e = mins(booking.end_time);
  const hits = watches.filter((w) => Number(w.court_id) === Number(booking.court_id) && mins(w.start_time) < e && mins(w.end_time) > s);
  if (!hits.length) return null;
  return { waiting: hits.reduce((n, w) => n + (Number(w.waiting) || 0), 0), mine: hits.some((w) => !!w.mine) };
}

/** A member may wait for someone else's real, future booking; never his own, a blocked slot or a planned tournament game. */
export function canWatchSlot(args: { booking: any; dateStr: string; userId?: string | null; memberId?: string | null; now?: Date }): boolean {
  const { booking, dateStr, userId, memberId } = args;
  if (!booking || !memberId) return false;
  if (booking.is_blocked) return false;
  if (String(booking.id || "").startsWith("champ-")) return false;
  if (userId && (booking.user_id === userId || booking.opponent_id === userId)) return false;
  if (booking.club_member_id === memberId || booking.opponent_member_id === memberId) return false;
  const start = new Date(`${dateStr}T${String(booking.start_time || "").slice(0, 5)}:00`);
  if (Number.isNaN(start.getTime())) return false;
  return start.getTime() > (args.now ?? new Date()).getTime();
}

/** The day a link asks the booking screen to open: `?day=2026-12-12` in emails, `?date=` on Home and in reminders; past or invalid days fall back to today. */
export function dayFromSearch(search: string, today: Date = new Date()): Date {
  const params = new URLSearchParams(search);
  const raw = params.get("day") || params.get("date") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return today;
  const d = new Date(`${raw}T00:00:00`);
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  if (Number.isNaN(d.getTime()) || d < t) return today;
  return d;
}
