/** Wording for a reminder a staff member sends from their own WhatsApp about an open bar tab. */
export function openTabReminderText(o: { name?: string | null; clubName?: string | null; openedAt: string; amount: string }): string {
  const who = (o.name || "").trim().split(/\s+/)[0] || "there";
  const opened = new Date(o.openedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" });
  return `Hi ${who}, your bar tab at ${o.clubName || "the club"} opened on ${opened} is still open (${o.amount}). Please settle and close your tab as soon as possible. Thank you.`;
}
