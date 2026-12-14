/**
 * Who may add, change or remove the opponent on a court booking made in
 * SquashHub itself. The server (`set_booking_opponent`) repeats every check;
 * this only decides what the booking screen offers.
 */
export interface BookingOpponentInput {
  /** Booking made in SquashHub (not GoBook or another outside system). */
  isSquashHub: boolean;
  /** The signed-in member is the player on the booking, or booked it for him. */
  isBooker: boolean;
  /** Club admin, Super Admin, or holder of "Change or cancel other members' bookings". */
  canManageOthers: boolean;
  /** Blocked slot, tournament game, club event or league fixture. */
  isProtected: boolean;
  /** Ladder challenge: the opponent is the challenge itself. */
  isChallenge: boolean;
  /** Booked with a visitor or guest (visitor fees follow that player). */
  hasGuest: boolean;
  /** Booking end in epoch ms (NaN when unknown). */
  endMs: number;
  nowMs: number;
}

export function canChangeBookingOpponent(i: BookingOpponentInput): boolean {
  if (!i.isSquashHub || i.isProtected || i.isChallenge || i.hasGuest) return false;
  if (!i.isBooker && !i.canManageOthers) return false;
  return Number.isNaN(i.endMs) || i.endMs > i.nowMs;
}
