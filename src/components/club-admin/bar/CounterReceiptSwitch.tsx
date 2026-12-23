import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

const db = supabase as any;

/** Bar / POS: ask the barman to print a small invoice when a tab is paid at the counter (off by default). */
export function CounterReceiptSwitch({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["bar-costing-settings", clubId],
    queryFn: async () => {
      const { data } = await db.from("club_bar_settings").select("*").eq("club_id", clubId).maybeSingle();
      return data;
    },
  });
  const label = "Offer a printed invoice when a tab is paid";
  return (
    <div className="mt-2 flex items-center justify-between gap-3 rounded-md border p-2">
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="text-[11px] text-muted-foreground leading-tight">
          When the barman confirms the payment in Counter mode, he is asked "Do you want to print an invoice?".
          The small invoice lists the items and shows that it was paid and how (cash, card or member account).
        </p>
      </div>
      <Switch
        checked={settings?.counter_receipt_prompt ?? false}
        aria-label={label}
        onCheckedChange={async (on) => {
          const { error } = await db.from("club_bar_settings").upsert({ club_id: clubId, counter_receipt_prompt: on }, { onConflict: "club_id" });
          if (error) return toast.error(error.message);
          toast.success(on ? "The counter now offers a printed invoice when a tab is paid" : "Printed invoices at the counter switched off");
          qc.invalidateQueries({ queryKey: ["bar-costing-settings", clubId] });
        }}
      />
    </div>
  );
}
