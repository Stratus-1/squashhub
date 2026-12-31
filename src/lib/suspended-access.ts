/**
 * Pages a member suspended by their club may still open: their own account,
 * paying it, their profile/settings, support and the public/legal pages.
 * Everything else shows the "Membership suspended" screen.
 */
const ALLOWED_WHILE_SUSPENDED = [
  "/my-account",
  "/share-lights",
  "/pay",
  "/pay-invoice",
  "/setup-recurring",
  "/mobile-checkout",
  "/profile",
  "/settings",
  "/support",
  "/help",
  "/notifications",
  "/terms",
  "/privacy",
  "/sla",
  "/auth",
  "/reset-password",
  "/find-club",
  "/clubs",
];

export function isAllowedWhileSuspended(pathname: string): boolean {
  const p = (pathname || "/").replace(/\/+$/, "") || "/";
  return ALLOWED_WHILE_SUSPENDED.some((a) => p === a || p.startsWith(`${a}/`));
}
