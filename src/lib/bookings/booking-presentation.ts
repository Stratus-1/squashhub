export type BookingActivityKind = "event" | "tournament" | "league" | "friendly" | "ladder" | "other";

/** New ordinary bookings only; never hydrate existing bookings from these defaults. */
export function newBookingPartnerDefaults(lightsIntegrationEnabled: boolean) {
  return {
    playerMode: lightsIntegrationEnabled ? "member" as const : "none" as const,
    lightFeeSplit: lightsIntegrationEnabled ? "shared" as const : "booker" as const,
  };
}

/** A visitor or solo booking has no second member account to share the charge. */
export function bookingLightSplitForPartner(
  playerMode: string,
  opponentId: string,
  chosenSplit: "booker" | "shared",
): "booker" | "shared" {
  return playerMode === "member" && !!opponentId ? chosenSplit : "booker";
}

export type BookingEventSettings = {
  id: string;
  title?: string | null;
  light_fee_split?: string | null;
  creator_shares_light_fees?: boolean | null;
};

export type BookingPresentationRow = {
  event_id?: string | null;
  source?: string | null;
  external_id?: string | null;
  guest_name?: string | null;
  is_champ?: boolean | null;
  is_friendly?: boolean | null;
  light_fee_split?: string | null;
};

export type BookingLightFeePayer =
  | "event_attendees"
  | "event_attendees_without_creator"
  | "event_creator"
  | "event_unknown"
  | "shared"
  | "club"
  | "booker";

/** Display classification only; competition and charging authority stay unchanged. */
export function bookingActivityKind(booking: BookingPresentationRow): BookingActivityKind {
  const externalId = String(booking.external_id || "");
  const guestName = String(booking.guest_name || "");
  if (booking.is_champ || externalId.startsWith("champ:")) return "tournament";
  if (/\bleague\b|\bround\s*\d/i.test(guestName)) return "league";
  if (booking.source === "club_event" && (booking.event_id || guestName)) return "event";
  if (booking.is_friendly === false) return "ladder";
  if (booking.is_friendly === true) return "friendly";
  return "other";
}

export function eventSettingsForBooking<T extends BookingEventSettings>(
  booking: BookingPresentationRow,
  events: T[],
): T | null {
  if (!booking.event_id) return null;
  return events.find((event) => event.id === booking.event_id) ?? null;
}

/** Resolves the payer description from the event, not the booking's ordinary-booking default. */
export function bookingLightFeePayer(
  booking: BookingPresentationRow,
  event: BookingEventSettings | null,
): BookingLightFeePayer {
  if (bookingActivityKind(booking) === "event") {
    if (!event) return "event_unknown";
    if (event.light_fee_split === "attendees") {
      return event.creator_shares_light_fees === false
        ? "event_attendees_without_creator"
        : "event_attendees";
    }
    if (event.light_fee_split === "none") return "club";
    return "event_creator";
  }

  if (booking.light_fee_split === "shared") return "shared";
  if (booking.light_fee_split === "none" || booking.light_fee_split === "club") return "club";
  return "booker";
}

/**
 * Court-grid label for a club event booking: "Thursday Socials – Event".
 * Display only: the saved booking name (which may carry a "Club — " prefix) is unchanged.
 */
export function eventBookingLabel(savedName: string | null | undefined): string {
  const raw = String(savedName || "").trim();
  const cut = raw.indexOf(" — ");
  const title = (cut >= 0 ? raw.slice(cut + 3) : raw).trim() || raw;
  if (!title) return "Event";
  return /\bevent$/i.test(title) ? title : `${title} – Event`;
}
