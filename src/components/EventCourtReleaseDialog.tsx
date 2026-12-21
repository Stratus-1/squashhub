import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Booking = { id: string; court_id: number; court_name: string; start_time: string; end_time: string };
type Occurrence = { id: string; instance_date: string; bookings: Booking[]; released_courts?: { court_id: number; court_name: string }[] };

export function EventCourtReleaseDialog({ event, onClose }: { event: { id: string; title: string; club_id: string }; onClose: () => void }) {
  const client = useQueryClient();
  const [dateId, setDateId] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["event-court-release-options", event.club_id, event.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("event_court_release_options", { _event_id: event.id });
      if (error) throw error;
      return data as unknown as Occurrence[];
    },
  });
  const dates = (data || []).filter(d => d.bookings.length > 0 || d.released_courts?.length);
  const occurrence = dates.find(d => d.id === dateId) || dates[0];
  const courts = [...new Map((occurrence?.bookings || []).map(b => [b.court_id, b.court_name])).entries()];
  const refreshCourts = () => {
    for (const key of ["bookings", "club-events", "club-event-booking-coverage", "club-event-instances", "event-court-release-options"]) {
      client.invalidateQueries({ queryKey: [key] });
    }
  };
  const restore = useMutation({
    mutationFn: async (courtId: number) => {
      if (!occurrence) throw new Error("Choose an event date");
      const { error } = await supabase.rpc("event_restore_court", { _instance_id: occurrence.id, _court_id: courtId });
      if (error) throw error;
    },
    onSuccess: () => {
      refreshCourts();
      setSelected([]);
      toast.success("Court added back for this date only");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not add the court back");
      refreshCourts();
    },
  });
  const busy = restore.isPending;
  const release = useMutation({
    mutationFn: async () => {
      if (!occurrence || !selected.length) throw new Error("Choose a court to release");
      const { data, error } = await supabase.rpc("event_release_courts", {
        _instance_id: occurrence.id,
        _booking_ids: occurrence.bookings.filter(b => selected.includes(b.court_id)).map(b => b.id),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      refreshCourts();
      toast.success("Selected courts released for this date only");
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not release the courts");
      client.invalidateQueries({ queryKey: ["event-court-release-options", event.club_id, event.id] });
      setSelected([]);
    },
  });
  return <Dialog open onOpenChange={open => { if (!open && !release.isPending && !busy) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Change courts — {event.title}</DialogTitle>
        <DialogDescription>Release or add back courts for one event date. Later dates, invitations and attendance stay unchanged. Changes must be before the booking starts, with no lights running; adding a court back also checks that it is still free.</DialogDescription>
      </DialogHeader>
      {isLoading ? <p role="status">Loading court bookings…</p> : error ? <p role="alert" className="text-destructive">Could not load court bookings. Close this window and try again.</p> : !occurrence ? <p>No upcoming court bookings can be changed.</p> : <>
        <Select disabled={busy || release.isPending} value={occurrence.id} onValueChange={id => { setDateId(id); setSelected([]); }}>
          <SelectTrigger aria-label="Event date"><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map(d => <SelectItem key={d.id} value={d.id}>{format(new Date(`${d.instance_date}T00:00:00`), "EEE d MMM yyyy")}</SelectItem>)}</SelectContent>
        </Select>
        {courts.length > 0 && <p className="text-sm font-medium">Choose courts to release</p>}
        <div className="space-y-2">{courts.map(([id, name]) => <label key={id} className="flex cursor-pointer items-center gap-3 rounded-md border border-border p-3">
          <Checkbox checked={selected.includes(id)} disabled={busy || release.isPending} onCheckedChange={checked => setSelected(ids => checked ? [...ids, id] : ids.filter(i => i !== id))} aria-label={`Release ${name}`} />
          <span className="text-sm"><span className="font-medium">{name}</span><span className="block text-xs text-muted-foreground">{occurrence.bookings.filter(b => b.court_id === id).map(b => `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)}`).join(", ")}</span></span>
        </label>)}</div>
        {!!occurrence.released_courts?.length && <div className="space-y-2">
          <p className="text-sm font-medium">Released courts — add back for this date</p>
          {occurrence.released_courts.map(court => <div key={court.court_id} className="flex items-center justify-between gap-2 rounded-md border border-border p-3">
            <span className="text-sm">{court.court_name}<span className="block text-xs text-muted-foreground">Released for this date</span></span>
            <Button variant="outline" className="border-success/50 bg-success/10 text-success-foreground hover:bg-success/20" disabled={busy || release.isPending} onClick={() => restore.mutate(court.court_id)}>{restore.isPending && restore.variables === court.court_id ? "Adding…" : `Add ${court.court_name}`}</Button>
          </div>)}
        </div>}
        <p className="text-xs text-muted-foreground">Releasing frees the court for other bookings. Add brings a released court back at its original time, if still available.</p>
      </>}
      <DialogFooter>
        <Button variant="outline" disabled={busy || release.isPending} onClick={onClose}>Close</Button>
        <Button variant="destructive" disabled={!selected.length || busy || release.isPending || isLoading} onClick={() => release.mutate()}>{release.isPending ? "Releasing…" : "Release selected courts"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}