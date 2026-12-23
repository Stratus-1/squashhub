import type { BookingChannel } from "@/lib/booking-notify";
export type MessageChoices = { confirmation: BookingChannel[]; reminder: BookingChannel[] };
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
