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

/** Marks an email_send_log row as sent (or attempted) through the club's own mailbox. */
export const CLUB_SMTP_VIA = "club-smtp";

/** True while the club mailbox may still send this hour; false = send through the platform sender. */
export function clubSmtpHasRoom(host: string, saved: unknown, sentLastHour: number): boolean {
  const limit = clubSmtpHourlyLimit(host, saved);
  return limit === null || sentLastHour < limit;
}

/**
 * Emails the club mailbox may still send this hour, or null when the club has no
 * hourly cap. A campaign stops at zero and reschedules itself for the next hour.
 */
export function clubSmtpRoomLeft(host: string, saved: unknown, sentLastHour: number): number | null {
  const limit = clubSmtpHourlyLimit(host, saved);
  return limit === null ? null : Math.max(0, limit - sentLastHour);
}

/**
 * Emails the club mailbox handled in the last hour, whichever function sent them:
 * notification rows (template "club-smtp") plus template emails such as invoices
 * (metadata.via = "club-smtp"). One shared count keeps one allowance per club.
 */
// deno-lint-ignore no-explicit-any
export async function clubSmtpSentLastHour(db: any, clubId: string, now = Date.now()): Promise<number> {
  const since = new Date(now - 60 * 60 * 1000).toISOString();
  const base = () => db.from("email_send_log").select("id", { count: "exact", head: true }).eq("club_id", clubId).gte("created_at", since);
  const [a, b] = await Promise.all([
    base().eq("template_name", CLUB_SMTP_VIA),
    base().neq("template_name", CLUB_SMTP_VIA).eq("metadata->>via", CLUB_SMTP_VIA),
  ]);
  return (a.count ?? 0) + (b.count ?? 0);
}

/**
 * Emails carrying a PDF go out one at a time with a steady gap between their starts, so a
 * club's mail server never sees a burst of large messages (it answers a burst with 421).
 */
export const ATTACHMENT_EMAIL_GAP_MS = 4000

/** How long to wait before starting the next email with an attachment. */
export function attachmentGapWaitMs(lastStartedAt: number | null, now: number, gapMs = ATTACHMENT_EMAIL_GAP_MS): number {
  if (lastStartedAt == null) return 0
  return Math.max(0, gapMs - (now - lastStartedAt))
}
