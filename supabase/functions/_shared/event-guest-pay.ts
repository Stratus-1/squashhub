// Visiting event players paying online into the organiser's member account (no sign-in).
// The same limits are shown on the player's balance page (src/lib/events/guest-record-book.ts).
export const GUEST_PAY_MIN = 10;
export const GUEST_PAY_MAX = 2000;

/** The amount to charge, rounded to cents, or null when it is outside the allowed range. */
export function guestPayAmount(raw: unknown): number | null {
  const n = typeof raw === "string" ? Number(raw.replace(",", ".")) : Number(raw);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 100) / 100;
  return rounded >= GUEST_PAY_MIN && rounded <= GUEST_PAY_MAX ? rounded : null;
}
