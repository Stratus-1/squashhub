import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Club, useUpdateClub } from "@/hooks/use-club";
import { EditLock, useEditLock } from "./setup/EditLock";
import {
  BOOKING_CHANNEL_LABELS,
  availableChannels,
  normaliseChannels,
  type BookingChannel,
} from "@/lib/booking-notify";

/**
 * Club defaults for court-booking confirmations and reminders. Members may
 * override the channels and timing for their own booking when they book.
 */
type BookingMessageClub = Club & {
  sms_enabled?: boolean; whatsapp_enabled?: boolean;
  booking_confirm_enabled?: boolean; booking_confirm_channels?: string[];
  booking_reminder_enabled?: boolean; booking_reminder_channels?: string[]; booking_reminder_hours?: number;
  booking_sms_payer?: "club" | "member"; booking_whatsapp_payer?: "club" | "member";
};
export function BookingMessagesCard({ club }: { club: BookingMessageClub }) {
  const updateClub = useUpdateClub();
  const allowed = useMemo(() => availableChannels({
    smsEnabled: club.sms_enabled,
    whatsappEnabled: club.whatsapp_enabled,
  }), [club.sms_enabled, club.whatsapp_enabled]);

  const initial = useMemo(() => ({
    confirmOn: !!club.booking_confirm_enabled,
    confirmChannels: normaliseChannels(club.booking_confirm_channels, allowed),
    remindOn: club.booking_reminder_enabled ?? true,
    remindChannels: normaliseChannels(club.booking_reminder_channels, allowed),
    hours: Number(club.booking_reminder_hours ?? 24),
    smsPayer: club.booking_sms_payer ?? "club",
    whatsappPayer: club.booking_whatsapp_payer ?? "club",
  }), [club.id, club.booking_confirm_enabled, club.booking_confirm_channels, club.booking_reminder_enabled,
    club.booking_reminder_channels, club.booking_reminder_hours, club.booking_sms_payer, club.booking_whatsapp_payer, allowed]);
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial), [initial]);
  const lock = useEditLock(() => setForm(initial));

  const toggle = (key: "confirmChannels" | "remindChannels", ch: BookingChannel) =>
    setForm((p) => {
      const list = p[key];
      const next = list.includes(ch) ? list.filter((c) => c !== ch) : [...list, ch];
      return { ...p, [key]: next.length ? next : list };
    });

  const save = async (onDone?: () => void) => {
    const hours = Math.max(1, Math.min(168, Math.round(form.hours || 24)));
    try {
      const changes = {
        id: club.id,
        booking_confirm_enabled: form.confirmOn,
        booking_confirm_channels: form.confirmChannels,
        booking_reminder_enabled: form.remindOn,
        booking_reminder_channels: form.remindChannels,
        booking_reminder_hours: hours,
        booking_sms_payer: form.smsPayer,
        booking_whatsapp_payer: form.whatsappPayer,
      };
      await updateClub.mutateAsync(changes);
      toast.success("Booking messages saved");
      onDone?.();
    } catch (e: unknown) {
      toast.error(e && typeof e === "object" && "message" in e ? String(e.message) : "Failed to save");
    }
  };

  const ChannelRow = ({ value, onPick }: { value: BookingChannel[]; onPick: (c: BookingChannel) => void }) => (
    <div className="flex flex-wrap gap-1.5">
      {allowed.map((ch) => (
        <Button
          key={ch}
          type="button"
          size="sm"
          variant={value.includes(ch) ? "default" : "outline"}
          className="h-7 text-[11px] rounded-lg"
          onClick={() => onPick(ch)}
        >
          {BOOKING_CHANNEL_LABELS[ch]}
        </Button>
      ))}
    </div>
  );

  return (
    <Card className="p-4 space-y-4">
      <EditLock
        editing={lock.editing}
        onEdit={lock.edit}
        onCancel={lock.cancel}
        onSave={() => save(lock.done)}
        saving={updateClub.isPending}
        title="booking messages"
      >
        <div>
          <h3 className="font-semibold text-sm">Booking messages</h3>
          <p className="text-xs text-muted-foreground">
            How members are told about their court bookings. These settings apply to every booking and
            go to both players. Members choose confirmation and reminder channels separately when booking.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-semibold">Confirmation when a booking is made</Label>
              <p className="text-[11px] text-muted-foreground">Sent to the booker and the opponent.</p>
            </div>
            <Switch
              checked={form.confirmOn}
              onCheckedChange={(v) => setForm((p) => ({ ...p, confirmOn: v }))}
            />
          </div>
          {form.confirmOn && (
            <ChannelRow value={form.confirmChannels} onPick={(c) => toggle("confirmChannels", c)} />
          )}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-semibold">Reminder before the booking</Label>
              <p className="text-[11px] text-muted-foreground">Sent to the booker and the opponent.</p>
            </div>
            <Switch
              checked={form.remindOn}
              onCheckedChange={(v) => setForm((p) => ({ ...p, remindOn: v }))}
            />
          </div>
          {form.remindOn && (
            <>
              <ChannelRow value={form.remindChannels} onPick={(c) => toggle("remindChannels", c)} />
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={168}
                  className="h-8 text-xs w-24"
                  value={form.hours}
                  onChange={(e) => setForm((p) => ({ ...p, hours: parseInt(e.target.value, 10) || 0 }))}
                />
                <span className="text-[11px] text-muted-foreground">hours before the booking starts</span>
              </div>
            </>
          )}
        </div>

        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-xs font-semibold">Who pays for booking messages?</p>
          <p className="text-xs text-muted-foreground">Email and in-app are free. Member-paid messages use SquashHub’s rate. The booker pays for both players, even if his account becomes negative.</p>
          {(["sms", "whatsapp"] as const).filter(ch => allowed.includes(ch)).map(ch => <div key={ch} className="flex flex-wrap items-center gap-2"><span className="w-20 text-xs">{BOOKING_CHANNEL_LABELS[ch]}</span>{(["club", "member"] as const).map(payer => <Button type="button" key={payer} size="sm" variant={form[`${ch}Payer`] === payer ? "default" : "outline"} aria-pressed={form[`${ch}Payer`] === payer} onClick={() => setForm(p => ({ ...p, [`${ch}Payer`]: payer }))}>{payer === "club" ? "Club pays" : "Member pays"}</Button>)}</div>)}
        </div>

        <p className="text-[10px] text-muted-foreground leading-snug">
          SMS and WhatsApp only appear here once the club has them switched on, and are billed per message.
        </p>
      </EditLock>
    </Card>
  );
}
