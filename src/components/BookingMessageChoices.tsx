import { useEffect, useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { BOOKING_CHANNEL_LABELS, type BookingChannel } from "@/lib/booking-notify";
import { bookingMessageCost, initialMessageChoices, type MessageChoices, type MessageOptions } from "@/lib/bookings/message-choices";
import { formatMoney } from "@/lib/currency";
export function BookingMessageChoices({ options, value, onChange, players = 1, disabled = false }: { options: MessageOptions; value: MessageChoices | null; onChange: (v: MessageChoices) => void; players?: number; disabled?: boolean }) {
  const id = useId();
  useEffect(() => { if (!value) onChange(initialMessageChoices(options)); }, [options, value, onChange]);
  const chosen = value ?? initialMessageChoices(options);
  const money = (n: number) => formatMoney(n, { currency_code: options.currency });
  const total = bookingMessageCost(options, chosen, players);
  const channels: BookingChannel[] = ["inapp", "email", ...(options.smsEnabled ? ["sms" as const] : []), ...(options.whatsappEnabled ? ["whatsapp" as const] : [])];
  return <section aria-label="Booking messages" className="space-y-3 rounded-xl border border-border bg-card p-3">
    <h3 className="text-sm font-semibold">Booking messages</h3>
    <p className="text-xs text-muted-foreground">Choose separately for confirmation and reminder. Your choices apply to both players. Email and in-app are free.</p>
    {(["confirmation", "reminder"] as const).map(kind => <fieldset key={kind} disabled={disabled || !options[`${kind}Enabled`]} className="space-y-2">
      <legend className="text-xs font-semibold">{kind === "confirmation" ? "Booking confirmation" : `Reminder — ${options.hours} hours before`}</legend>
      {!options[`${kind}Enabled`] ? <p className="text-xs text-muted-foreground">Not offered by your club.</p> : <div className="flex flex-wrap gap-x-4 gap-y-2">{channels.map(ch => {
        const paid = ch === "sms" || ch === "whatsapp";
        const payer = paid ? options[`${ch}Payer`] : "club";
        const rate = paid ? Number(options[`${ch}Rate`]) : 0;
        const label = `${BOOKING_CHANNEL_LABELS[ch]} — ${!paid ? "Free" : payer === "club" ? "Club pays" : `${money(rate)} per ${ch === "sms" ? "SMS segment" : "message"}`}`;
        return <div key={ch} className="flex items-center gap-2"><Checkbox id={`${id}-${kind}-${ch}`} checked={chosen[kind].includes(ch)} onCheckedChange={v => onChange({ ...chosen, [kind]: v ? [...chosen[kind], ch] : chosen[kind].filter(c => c !== ch) })} /><Label className="text-xs" htmlFor={`${id}-${kind}-${ch}`}>{label}</Label></div>;
      })}</div>}
    </fieldset>)}
    {total > 0 && <p role="status" className="text-xs font-semibold text-accent">You pay {money(total)} for {players === 2 ? "both players" : "your messages"} if all selected messages are sent. SMS longer than one segment costs more. Charges go on your account even if it becomes negative.</p>}
  </section>;
}
