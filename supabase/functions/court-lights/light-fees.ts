export type LightSessionChargeInput = {
  durationMinutes: number;
  bookerFeePerHour: number;
  opponentFeePerHour?: number | null;
  feeSplit?: string | null;
  hasOpponent: boolean;
};

const money = (value: number) => Math.round(value * 100) / 100;

/**
 * The saved fee choice as settlement reads it. "shared" is the stored value; "split"
 * is what older Player app and court-QR bookings saved for the same 50/50 choice.
 */
export function canonicalLightFeeSplit(stored?: string | null): string {
  if (stored === "shared" || stored === "split") return "shared";
  return stored || "booker";
}

/**
 * Actual account charges for a finished session. In a shared game each player
 * pays for half the time at his own category's rate, rounded independently.
 */
export function lightSessionCharges(input: LightSessionChargeInput) {
  const hours = Math.max(1, input.durationMinutes) / 60;
  const booker = money(hours * Math.max(0, Number(input.bookerFeePerHour) || 0));
  if (canonicalLightFeeSplit(input.feeSplit) !== "shared" || !input.hasOpponent) {
    return { booker, opponent: 0, total: booker };
  }
  const sharedHours = hours / 2;
  const sharedBooker = money(sharedHours * Math.max(0, Number(input.bookerFeePerHour) || 0));
  const opponentRate = input.opponentFeePerHour === null || input.opponentFeePerHour === undefined
    ? input.bookerFeePerHour
    : input.opponentFeePerHour;
  const opponent = money(sharedHours * Math.max(0, Number(opponentRate) || 0));
  return { booker: sharedBooker, opponent, total: money(sharedBooker + opponent) };
}

/** Resolve one payer's saved category rate through the database authority. */
export async function bookingLightFeePerHour(
  supabase: any,
  bookingId: string,
  payerMemberId: string | null,
  clubStandardFee: number,
): Promise<number> {
  const { data, error } = await supabase.rpc("booking_light_fee_per_hour", {
    _booking_id: bookingId,
    _payer_member_id: payerMemberId,
  });
  if (error) throw new Error("Could not determine the membership type's light fee. Please try again.");
  if (data === null || data === undefined) return Math.max(0, Number(clubStandardFee) || 0);
  return Math.max(0, Number(data) || 0);
}

export async function bookingLightRates(
  supabase: any,
  booking: { id: string; club_member_id?: string | null; opponent_member_id?: string | null },
  clubStandardFee: number,
  payerMemberId?: string | null,
) {
  const manual = payerMemberId !== undefined && payerMemberId !== null;
  const bookerMemberId = manual ? payerMemberId : booking.club_member_id || null;
  const opponentMemberId = manual ? null : booking.opponent_member_id || null;
  const [booker, opponent] = await Promise.all([
    bookingLightFeePerHour(supabase, booking.id, bookerMemberId, clubStandardFee),
    opponentMemberId
      ? bookingLightFeePerHour(supabase, booking.id, opponentMemberId, clubStandardFee)
      : Promise.resolve(null),
  ]);
  return { booker, opponent };
}
