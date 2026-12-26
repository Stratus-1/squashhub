export type NotificationAction = { kind: string; label: string; url: string };

/** Per-recipient buttons attached by the messaging service (Pay now, Join WhatsApp group). */
export function notificationActions(n: { data?: Record<string, any> | null } | null | undefined): NotificationAction[] {
  const raw = n?.data?.actions;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (a: any) =>
      a && typeof a.url === "string" && typeof a.label === "string" &&
      (a.url.startsWith("/") || /^https:\/\/chat\.whatsapp\.com\//i.test(a.url)),
  );
}

/** Drop message lines that only repeat a button's raw link, so links are never shown as plain text. */
export function messageWithoutActionLinks(message: string, actions: NotificationAction[]): string {
  if (!actions.length) return message;
  return String(message ?? "")
    .split("\n")
    .filter((line) => !actions.some((a) => line.includes(a.url)))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** An organiser's invitation carries the member's personal entry link as a plain text line. */
const ENTRY_LINK_LINE = /^\s*enter here:?\s*(https?:\/\/\S+)\s*$/i;

/** The entry link an invitation message carries, or null when it has none. */
export function notificationEntryLink(message?: string | null): string | null {
  for (const line of String(message ?? "").split("\n")) {
    const match = ENTRY_LINK_LINE.exec(line);
    if (match) return match[1];
  }
  return null;
}

/** True when the message asks the member to enter a tournament. */
export function isTournamentEntryNotification(
  notification: { message?: string | null } | null | undefined,
): boolean {
  return notificationEntryLink(notification?.message) !== null;
}

/**
 * Drop the plain "Enter here: <link>" line. The notification's own button now
 * opens the entry, so the dead text would only offer a link the member cannot tap.
 */
export function messageWithoutEntryLink(message?: string | null): string {
  return String(message ?? "")
    .split("\n")
    .filter((line) => !ENTRY_LINK_LINE.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
