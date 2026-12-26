/**
 * Permissions that remain valid in their own member/booking/association flows
 * but do not open any Club Administration area on their own.
 */
const NON_CLUB_ADMIN_PERMISSION_ROOTS = new Set([
  "affiliation",
  "federation",
  "events",
  "bookings_unlimited",
  "bookings_unlimited_non_peak",
  "ops_booking",
  "bookings_others",
  "bookings_for_members",
  "free_lights",
]);

/** True when at least one granted permission opens a real Club Admin area. */
export function hasClubAdminPermission(held: Iterable<string> | null | undefined): boolean {
  for (const permission of held ?? []) {
    if (!NON_CLUB_ADMIN_PERMISSION_ROOTS.has(permission.split(".", 1)[0])) return true;
  }
  return false;
}
