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
type Occurrence = { id: string; instance_date: string; bookings: Booking[] };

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
  const dates = (data || []).filter(d => d.bookings.length > 0);
  const occurrence = dates.find(d => d.id === dateId) || dates[0];
  const courts = [...new Map((occurrence?.bookings || []).map(b => [b.court_id, b.court_name])).entries()];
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
      for (const key of ["bookings", "club-events", "club-event-booking-coverage", "club-event-instances", "event-court-release-options"]) {
        client.invalidateQueries({ queryKey: [key] });
      }
      toast.success("Selected courts released for this date only");
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not release the courts");
      client.invalidateQueries({ queryKey: ["event-court-release-options", event.club_id, event.id] });
      setSelected([]);
    },
  });
  return <Dialog open onOpenChange={open => { if (!open && !release.isPending) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Change courts — {event.title}</DialogTitle>
        <DialogDescription>Release courts for one event date. Later dates, invitations and attendance stay unchanged. You can release a court until just before its booking starts, provided its lights are not running.</DialogDescription>
      </DialogHeader>
      {isLoading ? <p role="status">Loading court bookings…</p> : error ? <p role="alert" className="text-destructive">Could not load court bookings. Close this window and try again.</p> : !occurrence ? <p>No upcoming court bookings can be released.</p> : <>
        <Select value={occurrence.id} onValueChange={id => { setDateId(id); setSelected([]); }}>
          <SelectTrigger aria-label="Event date"><SelectValue /></SelectTrigger>
          <SelectContent>{dates.map(d => <SelectItem key={d.id} value={d.id}>{format(new Date(`${d.instance_date}T00:00:00`), "EEE d MMM yyyy")}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-sm font-medium">Choose courts to release</p>
        <div className="space-y-2">{courts.map(([id, name]) => <label key={id} className="flex cursor-pointer items-center gap-3 rounded-md border border-border p-3">
          <Checkbox checked={selected.includes(id)} disabled={release.isPending} onCheckedChange={checked => setSelected(ids => checked ? [...ids, id] : ids.filter(i => i !== id))} aria-label={`Release ${name}`} />
          <span className="text-sm"><span className="font-medium">{name}</span><span className="block text-xs text-muted-foreground">{occurrence.bookings.filter(b => b.court_id === id).map(b => `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)}`).join(", ")}</span></span>
        </label>)}</div>
        <p className="text-xs text-muted-foreground">Selected courts become available for other bookings. This does not add or move courts.</p>
      </>}
      <DialogFooter>
        <Button variant="outline" disabled={release.isPending} onClick={onClose}>Keep courts</Button>
        <Button variant="destructive" disabled={!selected.length || release.isPending || isLoading} onClick={() => release.mutate()}>{release.isPending ? "Releasing…" : "Release selected courts"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}