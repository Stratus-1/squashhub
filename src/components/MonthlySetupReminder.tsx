import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { openStitchMandateWindow } from "@/lib/stitch-checkout";
import { functionErrorMessage } from "@/lib/function-error";

export type MonthlyReminder = { id: string; mandate_id: string; member_name?: string };

/** Uses the saved setup, never creates another mandate or changes an invoice. */
export function MonthlySetupActions({ reminder, onDone, showLater = true }: {
  reminder: MonthlyReminder; onDone?: () => void; showLater?: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const refresh = () => {
    for (const key of ["notifications", "notifications-unread-count", "unread-notifications-modal", "stitch-mandates"])
      void qc.invalidateQueries({ queryKey: [key] });
  };
  async function act(cancel: boolean) {
    if (!user || busy) return;
    setBusy(true);
    try {
      const { data: mandate, error } = await supabase.from("stitch_mandates")
        .select("id,status,gateway,auth_url,user_id").eq("id", reminder.mandate_id).eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      if (!mandate) throw new Error("Please log in as the person who started this monthly payment setup.");
      if (mandate.status !== "pending") {
        toast.info("This monthly payment setup is no longer awaiting authorisation.");
        refresh(); onDone?.(); return;
      }
      if (cancel) {
        const fn = mandate.gateway === "payfast" ? "payfast-cancel-mandate" : "stitch-cancel-mandate";
        const { data, error: cancelError } = await supabase.functions.invoke(fn, { body: { mandate_id: mandate.id } });
        if (cancelError) throw new Error(await functionErrorMessage(cancelError, "Could not cancel the monthly payment setup."));
        if (data?.error) throw new Error(data.error);
        toast.success("Monthly payment setup cancelled. Your membership and invoices are unchanged.");
        refresh(); onDone?.();
      } else {
        if (!mandate.auth_url) throw new Error("This setup no longer has an authorisation link. Open Monthly payments in My Account to cancel it and start again.");
        const url = new URL(mandate.auth_url);
        if (url.protocol !== "https:") throw new Error("This authorisation link is unavailable. Please open My Account.");
        if (mandate.gateway === "payfast") window.location.assign(url.toString());
        else await openStitchMandateWindow(url.toString());
        onDone?.();
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3" onClick={e => e.stopPropagation()}>
    {confirmCancel ? <div className="space-y-2">
      <p className="text-sm">Cancel this unfinished monthly payment setup? Your membership and invoices will not change.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="destructive" disabled={busy} onClick={() => void act(true)}>Confirm cancellation</Button>
        <Button variant="outline" disabled={busy} onClick={() => setConfirmCancel(false)}>Keep setup</Button>
      </div>
    </div> : <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void act(false)}>{busy ? "Please wait…" : "Complete Now"}</Button>
      {showLater && <Button variant="outline" disabled={busy} onClick={() => onDone?.()}>Complete Later</Button>}
      <Button variant="outline" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel</Button>
    </div>}
  </div>;
}

export function MonthlySetupReminder({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const { user } = useAuth();
  const { activeMember } = useMemberContext();
  const qc = useQueryClient();
  const [queue, setQueue] = useState<MonthlyReminder[]>([]);
  const owned = !!user && activeMember?.user_id === user.id;
  const { data } = useQuery({
    queryKey: ["monthly-setup-login-reminder", user?.id, activeMember?.id],
    enabled: owned,
    staleTime: Infinity, refetchOnWindowFocus: false, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("monthly_setup_reminder_sync", { p_member_id: activeMember!.id });
      if (error) throw error;
      for (const key of ["notifications", "notifications-unread-count"]) void qc.invalidateQueries({ queryKey: [key] });
      return data as unknown as MonthlyReminder[];
    },
  });
  useEffect(() => { setQueue(data || []); }, [data, user?.id, activeMember?.id]);
  const open = owned && queue.length > 0;
  useEffect(() => { onOpenChange?.(open); return () => onOpenChange?.(false); }, [open, onOpenChange]);
  const later = () => {
    const remaining = queue.slice(1);
    setQueue(remaining);
    qc.setQueryData(["monthly-setup-login-reminder", user?.id, activeMember?.id], remaining);
  };
  return <Dialog open={open} onOpenChange={v => { if (!v) later(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Complete monthly payments</DialogTitle>
        <DialogDescription>{queue[0]?.member_name ? `For ${queue[0].member_name}: ` : ""}Your monthly payment setup is awaiting authorisation. Complete it now, or return to the reminder in your notification bell when ready.</DialogDescription>
      </DialogHeader>
      {queue[0] && <MonthlySetupActions reminder={queue[0]} onDone={later} />}
    </DialogContent>
  </Dialog>;
}
