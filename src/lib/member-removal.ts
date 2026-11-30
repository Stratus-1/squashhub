/**
 * Removing a member or visitor: a record with history (games, bookings, account lines)
 * cannot be erased, so the caller ends the membership instead and keeps the history.
 * 23503 = other records still point at the member; 42501 = a guarded account line would change.
 */
export function memberRemovalNeedsRetire(error: { code?: string | number | null } | null | undefined): boolean {
  const code = String(error?.code ?? "");
  return code === "23503" || code === "42501";
}
