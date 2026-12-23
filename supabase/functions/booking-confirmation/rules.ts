// Court booking confirmations by SMS / WhatsApp, sent by the server for bookings that
// are not made on the web booking screen (Player app, court QR page, bar counter).
// Only the club row decides: the confirmation switch, the chosen channels and whether
// the club has that channel switched on. In-app and email are written by the database.

export type ConfirmClub = {
  booking_confirm_enabled?: boolean | null;
  booking_confirm_channels?: string[] | null;
  sms_enabled?: boolean | null;
  whatsapp_enabled?: boolean | null;
};

export type ConfirmBooking = {
  status?: string | null;
  source?: string | null;
  event_id?: string | null;
  ops_purpose?: string | null;
  challenge_id?: string | null;
  confirm_sent_at?: string | null;
  club_member_id?: string | null;
  opponent_member_id?: string | null;
  message_choices?: { confirmation?: string[] } | null;
};

/** Phone channels the club's Booking rules ask for and the club actually has on. */
export function confirmationPhoneChannels(club: ConfirmClub | null | undefined, choices?: { confirmation?: string[] } | null): Array<"sms" | "whatsapp"> {
  if (!club?.booking_confirm_enabled) return [];
  const chosen = choices ? (choices.confirmation ?? []) : Array.isArray(club.booking_confirm_channels) ? club.booking_confirm_channels : [];
  const out: Array<"sms" | "whatsapp"> = [];
  if (chosen.includes("sms") && club.sms_enabled) out.push("sms");
  if (chosen.includes("whatsapp") && club.whatsapp_enabled) out.push("whatsapp");
  return out;
}

/** Only an ordinary, active SquashHub booking that has not been confirmed yet. */
export function bookingNeedsConfirmation(b: ConfirmBooking | null | undefined): boolean {
  if (!b) return false;
  if ((b.status ?? "active") !== "active") return false;
  if ((b.source ?? "squashhub") !== "squashhub" && !(b.source === "gobook" && b.message_choices)) return false;
  if (b.event_id || b.ops_purpose || b.challenge_id) return false;
  return !b.confirm_sent_at;
}

/** Both players, each once. */
export function confirmationMemberIds(b: ConfirmBooking): string[] {
  return [...new Set([b.club_member_id, b.opponent_member_id].filter(Boolean) as string[])];
}

/** Same wording as the web booking screen. */
export function confirmationText(o: { clubName?: string | null; courtName?: string | null; date: string; start: string; end: string }): string {
  const t = (v: string) => String(v || "").slice(0, 5);
  return `Your court booking at ${o.clubName || "your club"} is confirmed: ${o.courtName || "your court"} on ${o.date} at ${t(o.start)}–${t(o.end)}.`;
}
