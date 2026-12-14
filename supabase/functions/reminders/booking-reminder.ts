/**
 * Court booking reminder rules (pure). The club's Booking rules are the only
 * authority: hours before the start, sent once, to both players.
 */

/** How long after the reminder time a late run may still send it. */
export const REMINDER_GRACE_MS = 3 * 60 * 60 * 1000;

export function bookingReminderWindow(args: {
  nowMs: number;
  startMs: number;
  hours: number;
  /** When the booking was made; a booking made after its reminder time gets none. */
  createdMs?: number;
}): { due: boolean; dueMs: number } {
  const { nowMs, startMs, hours } = args;
  if (!Number.isFinite(startMs) || !(hours > 0)) return { due: false, dueMs: NaN };
  const dueMs = startMs - hours * 60 * 60 * 1000;
  if (nowMs < dueMs || nowMs >= startMs) return { due: false, dueMs };
  if (nowMs >= dueMs + REMINDER_GRACE_MS) return { due: false, dueMs };
  if (Number.isFinite(args.createdMs) && (args.createdMs as number) > dueMs) return { due: false, dueMs };
  return { due: true, dueMs };
}

const UUID = /^[0-9a-fA-F-]{32,36}$/;
const clean = (v: unknown) => (v && UUID.test(String(v)) ? String(v) : null);

/** Both players of a booking, each once (a member playing himself is told once). */
export function bookingReminderPlayers(b: {
  user_id?: string | null;
  club_member_id?: string | null;
  opponent_id?: string | null;
  opponent_member_id?: string | null;
}): Array<{ memberId: string | null; userId: string | null }> {
  const list = [
    { memberId: clean(b.club_member_id), userId: clean(b.user_id) },
    { memberId: clean(b.opponent_member_id), userId: clean(b.opponent_id) },
  ].filter((p) => p.memberId || p.userId);
  const seen = new Set<string>();
  return list.filter((p) => {
    const key = p.memberId ? `m:${p.memberId}` : `u:${p.userId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
