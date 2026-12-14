import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

const db = supabase as any;

/** Bar / POS: let a barman book or cancel a court for a member from Counter mode (off by default). */
export function CounterBookingsSwitch({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["bar-costing-settings", clubId],
    queryFn: async () => {
      const { data } = await db.from("club_bar_settings").select("*").eq("club_id", clubId).maybeSingle();
      return data;
    },
  });
  const label = "Court bookings at the counter";
  return (
    <div className="mt-2 flex items-center justify-between gap-3 rounded-md border p-2">
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="text-[11px] text-muted-foreground leading-tight">
          A barman signed in to Counter mode with his personal PIN can book a court for a member or cancel the member's booking.
          The booking is in the member's name, with the member's own limits and account; the barman's name is recorded.
        </p>
      </div>
      <Switch
        checked={settings?.counter_bookings_enabled ?? false}
        aria-label={label}
        onCheckedChange={async (on) => {
          const { error } = await db.from("club_bar_settings").upsert({ club_id: clubId, counter_bookings_enabled: on }, { onConflict: "club_id" });
          if (error) return toast.error(error.message);
          toast.success(on ? "Barmen can now help members with court bookings at the counter" : "Court bookings at the counter switched off");
          qc.invalidateQueries({ queryKey: ["bar-costing-settings", clubId] });
        }}
      />
    </div>
  );
}
