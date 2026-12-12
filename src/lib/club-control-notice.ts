import { z } from "zod";

export const controlNoticeMessage = z.string().trim().min(1, "Enter a note.").max(500, "Keep the note to 500 characters.");
export type ControlNotice = { club_id: string; message: string; expires_at: string; stop_bookings?: boolean };

/** Shared display expiry; the optional booking stop is enforced separately by the server. */
export function activeControlNotice(notice: ControlNotice | null | undefined, clubId: string, now = Date.now()): ControlNotice | null {
  return notice?.club_id === clubId && notice.message.trim() && Date.parse(notice.expires_at) > now ? notice : null;
}