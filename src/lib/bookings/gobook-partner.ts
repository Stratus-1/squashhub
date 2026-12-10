/**
 * Who may add, change or remove the partner on a GoBook booking in SquashHub.
 * The server (`set_gobook_booking_partner`) repeats every check; this only
 * decides what the booking screen offers.
 */
export interface GobookPartnerInput {
  isGobook: boolean;
  /** The signed-in member is the member the booking belongs to. */
  isBooker: boolean;
  /** Club admin, Super Admin, or holder of "Change or cancel other members' bookings". */
  canManageOthers: boolean;
  /** Blocked slot, tournament game or club-event slot. */
  isProtected: boolean;
  /** Booking end in epoch ms (NaN when unknown). */
  endMs: number;
  nowMs: number;
}

export function canSetGobookPartner(i: GobookPartnerInput): boolean {
  if (!i.isGobook || i.isProtected) return false;
  if (!i.isBooker && !i.canManageOthers) return false;
  return Number.isNaN(i.endMs) || i.endMs > i.nowMs;
}

/** Members offered as partner: everyone except the booker himself. */
export function gobookPartnerCandidates<T extends { memberId: string }>(players: T[], bookerMemberId: string | null): T[] {
  return players.filter((p) => !!p.memberId && p.memberId !== bookerMemberId);
}
