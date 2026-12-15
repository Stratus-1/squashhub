/**
 * Arrival check for court bookings (pure, testable).
 *
 * A club can tick courts where players must be seen at the club after the
 * booking starts. The server decides everything that matters (who may check
 * in, the distance, the release); these helpers only drive what the member's
 * phone tries and what the screens say.
 */

export interface ArrivalBooking {
  booking_id: string;
  club_id: string;
  court_name: string;
  date: string; // yyyy-MM-dd
  start_time: string; // HH:mm[:ss]
  end_time: string;
  grace_minutes: number;
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  arrived: boolean;
  attendance_only?: boolean;
}

/** The phone starts looking this long before the booking starts. */
export const ARRIVAL_LEAD_MINUTES = 30;
export const ARRIVAL_GRACE_MIN = 5;
export const ARRIVAL_GRACE_MAX = 30;
export const ARRIVAL_GRACE_DEFAULT = 10;
export const CLUB_RADIUS_MIN = 20;
export const CLUB_RADIUS_MAX = 500;
export const CLUB_RADIUS_DEFAULT = 50;

const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00`).getTime();

export function clampGraceMinutes(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return ARRIVAL_GRACE_DEFAULT;
  return Math.min(ARRIVAL_GRACE_MAX, Math.max(ARRIVAL_GRACE_MIN, n));
}

/** Metres between two coordinates (haversine). */
export function distanceMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Same rule the server applies: a fix counts as "at the club" when it is
 * accurate enough and inside the club distance (with a little allowance for
 * the fix's own uncertainty).
 */
export function isAtClub(distanceM: number, accuracyM: number, radiusM: number): boolean {
  if (!(accuracyM > 0) || accuracyM > Math.max(100, radiusM)) return false;
  return distanceM <= radiusM + Math.min(accuracyM, radiusM * 0.5);
}

export type ArrivalPhase = "early" | "open" | "ended";

/** Check-in is possible from 30 minutes before the start until the booking ends. */
export function arrivalPhase(b: Pick<ArrivalBooking, "date" | "start_time" | "end_time" | "attendance_only">, now: number): ArrivalPhase {
  if (now >= at(b.date, b.end_time)) return "ended";
  if (now < at(b.date, b.start_time) + (b.attendance_only ? 10 : -ARRIVAL_LEAD_MINUTES) * 60_000) return "early";
  return "open";
}

/** When the booking is released if nobody has arrived (start time + the club's minutes). */
export function releaseAt(b: Pick<ArrivalBooking, "date" | "start_time" | "grace_minutes">): number {
  return at(b.date, b.start_time) + clampGraceMinutes(b.grace_minutes) * 60_000;
}

/** The booking the phone should be checking in for right now, if any. */
export function bookingNeedingArrival(bookings: ArrivalBooking[], now: number): ArrivalBooking | null {
  return (
    bookings
      .filter((b) => !b.arrived && b.latitude != null && b.longitude != null && arrivalPhase(b, now) === "open")
      .sort((a, b) => at(a.date, a.start_time) - at(b.date, b.start_time))[0] ?? null
  );
}

export function arrivalFailureText(reason: string | undefined, distanceM?: number | null): string {
  switch (reason) {
    case "too_far":
      return distanceM != null
        ? `You are about ${Math.round(distanceM)} m from the club. Try again when you are at the courts.`
        : "You are not at the club yet. Try again when you are at the courts.";
    case "inaccurate":
      return "Your phone's location is not accurate enough yet. Wait a few seconds and try again.";
    case "outside_time":
      return "You can only check in from 30 minutes before your booking until it ends.";
    case "no_position":
      return "Your phone did not give a location. Allow location for SquashHub and try again.";
    case "not_required":
      return "This booking does not need a check-in.";
    default:
      return "Could not check you in. Please try again.";
  }
}

/** When the arrival check's no-show penalty applies: never, peak-time bookings only, or any time. */
export type ArrivalPenaltyScope = "none" | "peak" | "any";
export const arrivalPenaltyScope = (v: unknown): ArrivalPenaltyScope => (v === "none" || v === "any" ? v : "peak");

/**
 * Mirror of the server rule `_arrival_penalty_applies` (the server decides; this only drives the wording):
 * penalties must be switched on with an amount under Late cancellations & penalties, and the club's
 * choice decides whether only peak-time bookings or every booking carries it.
 */
export function arrivalPenaltyApplies(scope: unknown, penaltiesOn: boolean, peak: boolean, fee: number): boolean {
  const s = arrivalPenaltyScope(scope);
  return s !== "none" && penaltiesOn && Number(fee) > 0 && (s === "any" || peak);
}
