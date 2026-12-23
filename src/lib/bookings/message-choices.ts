import type { BookingChannel } from "@/lib/booking-notify";
export type MessageChoices = { confirmation: BookingChannel[]; reminder: BookingChannel[] };
/** Court clocks use southern Africa time, including Zimbabwe (UTC+2, no DST). */
export function isQuickBooking(date: string, time: string, slotMinutes: number, now = new Date()): boolean {
  const start = Date.parse(`${date}T${time.slice(0, 5)}:00+02:00`);
  const slot = slotMinutes * 60_000;
  return Number.isFinite(start) && slot > 0 && start >= now.getTime() - slot && start <= now.getTime() + 3 * slot;
}
export function quickBookingChoices(): MessageChoices {
  return { confirmation: [], reminder: [] };
}
/** Include unavailable slots: a busy court must not lengthen the quick-booking window. */
export function courtSlotMinutes(times: string[]): number {
  const minutes = [...new Set(times.map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))))].filter(Number.isFinite).sort((a, b) => a - b);
  const gaps = minutes.slice(1).map((m, i) => m - minutes[i]).filter(gap => gap > 0);
  return gaps.length ? Math.min(...gaps) : 30;
}
export type MessageOptions = MessageChoices & {
  confirmationEnabled: boolean; reminderEnabled: boolean; hours: number;
  smsEnabled: boolean; whatsappEnabled: boolean; smsPayer: "club" | "member";
  whatsappPayer: "club" | "member"; smsRate: number; whatsappRate: number; currency: string;
};
export function initialMessageChoices(o: MessageOptions): MessageChoices {
  const free = (channels: BookingChannel[], enabled: boolean) => enabled ? channels.filter(ch => ch === "email" || ch === "inapp" || o[`${ch}Payer`] === "club") : [];
  return { confirmation: free(o.confirmation, o.confirmationEnabled), reminder: free(o.reminder, o.reminderEnabled) };
}
export function bookingMessageCost(o: MessageOptions, choices: MessageChoices, players: number): number {
  return Math.round(([...choices.confirmation, ...choices.reminder].reduce((total, ch) => total + (ch === "sms" && o.smsPayer === "member" ? Number(o.smsRate) : ch === "whatsapp" && o.whatsappPayer === "member" ? Number(o.whatsappRate) : 0), 0) * players + Number.EPSILON) * 100) / 100;
}
