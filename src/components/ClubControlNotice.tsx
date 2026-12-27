import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { activeControlNotice, controlNoticeMessage, type ControlNotice } from "@/lib/club-control-notice";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { HomeNotice } from "@/components/MemberHomeNotices";

/**
 * `notice` shows the club's note as one of the member design's short notices, without the editing. Hidden on Home it is hidden on
 * Courts too, until the club saves a new one; but on Courts (`notice="courts"`) a stop on new bookings stays: it is why booking fails.
 */
export function ClubControlNotice({ clubId, editable: canEdit = true, notice: asNotice = false }: { clubId: string; editable?: boolean; notice?: boolean | "courts" }) {
  const editable = canEdit && !asNotice;
  const { user } = useAuth();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [hours, setHours] = useState("24");
  const [stopBookings, setStopBookings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const key = ["club-control-notice", clubId, user?.id];
  const notice = useQuery({
    queryKey: key,
    enabled: !!user && !!clubId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("club_control_notices").select("club_id,message,expires_at,stop_bookings").eq("club_id", clubId).maybeSingle();
      if (error) throw error;
      return data as ControlNotice | null;
    },
  });
  const permission = useQuery({
    queryKey: ["club-control-notice-admin", clubId, user?.id],
    enabled: editable && !!user && !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_club_admin", { _user_id: user!.id, _club_id: clubId });
      if (error) throw error;
      return data === true;
    },
  });
  useEffect(() => { setOpen(false); setNow(Date.now()); }, [clubId]);
  useEffect(() => {
    const expires = Date.parse(notice.data?.expires_at || "");
    if (!(expires > Date.now())) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(expires - Date.now() + 1, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [notice.data, now]);
  const active = activeControlNotice(notice.data, clubId, now);
  const edit = () => { setMessage(active?.message || ""); setStopBookings(active?.stop_bookings === true); setHours("24"); setOpen(true); };
  const save = async (remove = false) => {
    const parsed = controlNoticeMessage.safeParse(message);
    if (!remove && !parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    setBusy(true);
    try {
      const result = remove
        ? await supabase.from("club_control_notices").delete().eq("club_id", clubId).select("club_id")
        : await supabase.from("club_control_notices").upsert({ club_id: clubId, message: parsed.success ? parsed.data : "", stop_bookings: stopBookings, expires_at: new Date(Date.now() + Number(hours) * 3_600_000).toISOString() }).select("club_id");
      if (result.error) throw result.error;
      if (!result.data?.length) throw new Error("The note could not be changed. Please check your club administrator access.");
      await client.invalidateQueries({ queryKey: ["club-control-notice", clubId] });
      setOpen(false);
      toast.success(remove ? "Club note removed" : "Club note saved");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save the club note. Please try again."); }
    finally { setBusy(false); }
  };
  const until = active && new Date(active.expires_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  if (asNotice) return active && <HomeNotice id={`club-note:${active.expires_at}`} priority={active.stop_bookings ? 1.5 : 3}
    fixed={asNotice === "courts" && !!active.stop_bookings}
    title={active.stop_bookings ? "No new court bookings for now" : "Club notice"}
    detail={`${active.message} ${active.stop_bookings ? "Existing bookings are unchanged. " : ""}(Until ${until})`} />;
  return <>
    {active && <div role="status" data-testid="club-control-note" className="rounded-md border border-primary/40 bg-primary/10 p-2 text-[12px] leading-snug">
      <p className="font-semibold">Club notice</p>
      <p className="whitespace-pre-wrap break-words">{active.message}</p>
      {active.stop_bookings && <p className="mt-1 font-semibold">New court bookings are temporarily unavailable. Existing bookings are unchanged.</p>}
      <p className="mt-1 text-[11px] text-muted-foreground">Until {until}</p>
    </div>}
    {editable && permission.data && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={edit}>{active ? "Edit club note" : "Add temporary note"}</Button>}
    {editable && permission.data && <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Temporary Club Controls note</DialogTitle><DialogDescription>Explain maintenance or repairs to your club's members.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1"><Label htmlFor="club-control-message">Note for members</Label><Textarea id="club-control-message" value={message} maxLength={500} onChange={e => setMessage(e.target.value)} placeholder="Explain maintenance, repairs or connection problems." /></div>
        <div className="space-y-1"><Label htmlFor="club-control-duration">Show for</Label><select id="club-control-duration" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={hours} onChange={e => setHours(e.target.value)}>
          <option value="1">1 hour</option><option value="4">4 hours</option><option value="24">1 day</option><option value="72">3 days</option><option value="168">1 week</option><option value="720">30 days</option>
        </select></div>
        <div className="flex items-center gap-2"><Checkbox id="club-control-stop" checked={stopBookings} onCheckedChange={v => setStopBookings(v === true)} /><Label htmlFor="club-control-stop">Stop new court bookings while this note is active</Label></div>
        <p className="text-xs text-muted-foreground">The note and optional booking stop end automatically when its time is up, or when you remove it. Existing bookings, lights and fees are unchanged. GoBook bookings are managed separately. Connection warnings stay visible.</p>
        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => save()}>Save note</Button>{active && <Button variant="destructive" disabled={busy} onClick={() => save(true)}>Remove note</Button>}<Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button></div>
      </div>
    </DialogContent></Dialog>}
  </>;
}