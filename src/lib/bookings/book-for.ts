/**
 * Booking a court for another member (committee, club admins or the
 * "Book a court for another member" permission; the server decides who may).
 * The member booked for is the one on the booking: his account pays and his
 * own limits apply. The person booking is only recorded as "booked by".
 */
export interface BookForPlayer {
  id: string;
  memberId: string;
  userId: string | null;
  name: string;
}

export interface BookingParty {
  memberId: string | null;
  userId: string | null;
  /** Set only when booking for somebody else. */
  bookedByMemberId: string | null;
  onBehalf: boolean;
}

export function resolveBookingParty(args: {
  bookFor: BookForPlayer | null | undefined;
  activeMemberId: string | null | undefined;
  userId: string | null | undefined;
}): BookingParty {
  const { bookFor, activeMemberId, userId } = args;
  if (bookFor && activeMemberId && bookFor.memberId !== activeMemberId) {
    return { memberId: bookFor.memberId, userId: bookFor.userId ?? null, bookedByMemberId: activeMemberId, onBehalf: true };
  }
  return { memberId: activeMemberId ?? null, userId: userId ?? null, bookedByMemberId: null, onBehalf: false };
}

/** The booker's own "unlimited bookings" rights never carry over to the member booked for. */
export function bookingLimitsApply(args: { onBehalf: boolean; limitsBypassed: boolean; offPeakBypass: boolean; isPeak: boolean }): boolean {
  if (args.onBehalf) return true;
  return !args.limitsBypassed && !(args.offPeakBypass && !args.isPeak);
}

/** Members who can be booked for: everyone in the list except the person booking. */
export function bookForCandidates<T extends { memberId: string }>(players: T[] | null | undefined, activeMemberId: string | null | undefined): T[] {
  return (players || []).filter((p) => p.memberId !== activeMemberId);
}
