/**
 * Who may move or cancel a booking that lives in GoBook, from the booking screen.
 * The server (gobook-api `cancel`) repeats the authority check; this only decides
 * what the screen offers and which member the request names.
 */
export interface GobookChangeInput {
  /** Club uses the official GoBook connection (club-level account). */
  apiMode: boolean;
  /** Legacy mode only: the signed-in member saved a personal GoBook login. */
  hasPersonalLogin: boolean;
  /** Member linked to the booking, when the booker could be matched. */
  rowMemberId: string | null;
  /** Signed-in member (legacy mode: the member owning the saved GoBook login). */
  myMemberId: string | null;
  /** Club admin, Super Admin, or holder of "Change or cancel other members' bookings". */
  canManageOthers: boolean;
  /** GoBook's own booking number, when known. */
  externalBookingId: string;
  /** Booking start in epoch ms (NaN when unknown). */
  startMs: number;
  /** Booking end in epoch ms (NaN when unknown). */
  endMs?: number;
  nowMs: number;
}

export interface GobookChangeDecision {
  memberId: string;
  allowed: boolean;
  reason: string | null;
  /**
   * GoBook refuses the change (inside the last hour) but the booking has not
   * ended: an authorised person may clear the slot in SquashHub only.
   */
  canClearLocally: boolean;
}

const HOUR_MS = 60 * 60 * 1000;

export function gobookChangeDecision(i: GobookChangeInput): GobookChangeDecision {
  const rowMemberId = i.rowMemberId || "";
  const mine = i.myMemberId || "";
  // In API mode a manager acts on the booking's own member; legacy mode always
  // uses the saved personal GoBook login.
  const memberId = i.apiMode ? (i.canManageOthers && rowMemberId ? rowMemberId : mine) : mine;
  const ownsBooking = !!mine && !!rowMemberId && rowMemberId === mine;
  const withinHour = !Number.isNaN(i.startMs) && i.startMs - i.nowMs < HOUR_MS;

  const reason = !i.apiMode && !i.hasPersonalLogin
    ? "Save your GoBook login under Profile first."
    : !ownsBooking && !i.canManageOthers
      ? rowMemberId
        ? "Only the member who made this booking, a club admin or someone with permission to change other members' bookings can change it."
        : "This booking was made outside SquashHub. Only a club admin or someone with permission to change other members' bookings can change it here."
      : i.apiMode && !i.externalBookingId
        ? "This booking has no GoBook reference yet. Refresh from GoBook and try again."
        : withinHour
          ? "GoBook does not allow changes within 1 hour of the booking start time."
          : null;

  const ended = i.endMs !== undefined && !Number.isNaN(i.endMs) && i.endMs <= i.nowMs;
  const canClearLocally = i.canManageOthers && withinHour && !ended
    && reason === "GoBook does not allow changes within 1 hour of the booking start time.";

  return { memberId, allowed: !reason, reason, canClearLocally };
}

/**
 * A booking still lives in GoBook only while its club books through GoBook.
 * Once a club has left GoBook, rows that were imported earlier are ordinary
 * SquashHub bookings: GoBook is never asked, and the usual cancel rules apply.
 */
export function clubBooksThroughGobook(club: {
  external_booking_provider?: string | null;
  uses_gobook?: boolean | null;
} | null | undefined): boolean {
  const provider = club?.external_booking_provider || (club?.uses_gobook ? "gobook" : null);
  return provider === "gobook";
}
