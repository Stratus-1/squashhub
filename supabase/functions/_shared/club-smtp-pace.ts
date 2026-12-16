/**
 * Hourly send allowance for a club's own mailbox.
 *
 * `saved` is club_secrets.smtp_hourly_limit: null/blank = automatic,
 * 0 = no limit, N = at most N per hour. Returns null when there is no limit.
 *
 * Automatic: consumer Gmail and Google Workspace start returning
 * "421 4.3.0 Temporary System Problem" long before their daily cap when
 * messages are sent in a burst, so those mailboxes get a small allowance.
 * Overflow is sent through the platform sender, never dropped.
 */
export function automaticClubSmtpHourlyLimit(host: string): number {
  const h = String(host || "").toLowerCase();
  if (h.includes("gmail") || h.includes("google")) return 20;
  if (h.includes("outlook") || h.includes("office365") || h.includes("hotmail")) return 30;
  return 100;
}

export function clubSmtpHourlyLimit(host: string, saved: unknown): number | null {
  if (saved === null || saved === undefined || saved === "") return automaticClubSmtpHourlyLimit(host);
  const n = Number(saved);
  if (!Number.isFinite(n) || n < 0) return automaticClubSmtpHourlyLimit(host);
  if (n === 0) return null;
  return Math.floor(n);
}
