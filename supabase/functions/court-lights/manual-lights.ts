// Manual court lights: an admin opens a booking and switches the lights on or off by hand.
// The admin who switched them on pays, on their own member account, from switch-on to switch-off.

/** Resolve only the caller's own club member; a failed read is not a missing account. */
export async function manualLightPayer(client: any, userId: string, clubId: string | undefined, memberId?: unknown) {
  if (!clubId) return { payer: null, error: null };
  let query = client.from("club_members").select("id, status").eq("user_id", userId).eq("club_id", clubId);
  if (typeof memberId === "string" && memberId) query = query.eq("id", memberId);
  const { data, error } = await query.order("joined_at").order("id").limit(1);
  return { payer: error ? null : data?.[0] ?? null, error };
}

export type ManualOnCheck = {
  isAdmin: boolean;
  payerMemberId: string | null;
  payerActive: boolean;
  bookingInProgress: boolean;
  courtAlreadyLit: boolean;
};

/** Why a manual switch-on is refused, or null when it may go ahead. */
export function manualSwitchOnRefusal(c: ManualOnCheck): { status: number; error: string } | null {
  if (!c.isAdmin) return { status: 403, error: "Only a club administrator may switch the lights on by hand." };
  if (!c.payerMemberId || !c.payerActive) {
    return { status: 403, error: "You need an active member account at this club, because the lights are charged to your own account." };
  }
  if (!c.bookingInProgress) return { status: 409, error: "Lights can be switched on by hand only while this booking is in progress." };
  if (c.courtAlreadyLit) return { status: 409, error: "The lights are already on for this court." };
  return null;
}

/** The session owner may always end it; an admin of that club may end anyone's. Moving courts stays owner-only. */
export function mayEndSession(sessionUserId: string, callerId: string, isAdmin: boolean, action: string): boolean {
  if (sessionUserId === callerId) return true;
  return action === "terminate" && isAdmin;
}

/** True when `now` (local date and HH:MM) falls inside the booking. */
export function bookingInProgress(b: { date: string; start_time: string; end_time: string }, today: string, timeNow: string): boolean {
  return String(b.date) === today && timeNow >= b.start_time.slice(0, 5) && timeNow < b.end_time.slice(0, 5);
}

/** The single charge for a manual session: the whole fee to the admin who switched on, never split. */
export function manualLightCharge(
  session: { user_id: string; club_id: string; booking_id: string; manual_by_member_id: string },
  feeCharged: number, durationMinutes: number, courtName: string, confirmedAt: string,
) {
  return {
    user_id: session.user_id,
    club_id: session.club_id,
    club_member_id: session.manual_by_member_id,
    amount: feeCharged,
    type: "credit",
    method: "system",
    status: "confirmed",
    confirmed_at: confirmedAt,
    description: `Court lights switched on manually – ${durationMinutes}min on ${courtName}`,
    reference: session.booking_id,
  };
}

/**
 * Why a Bluetooth switch-on may not be recorded, or null when it may. The phone
 * switched the relay itself, so only the club's setting and the booking time are checked.
 */
export function bluetoothSwitchOnRefusal(c: { fallbackEnabled: boolean; bookingInProgress: boolean }): { status: number; error: string } | null {
  if (!c.fallbackEnabled) return { status: 403, error: "Bluetooth backup is not switched on for this club." };
  if (!c.bookingInProgress) return { status: 409, error: "Lights can be recorded over Bluetooth only while this booking is in progress." };
  return null;
}
