/**
 * An entered player gives the ONE day and time they cannot play (only when the organiser switched it on).
 * Renders nothing when the tournament does not take unavailable times.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarX, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { unavailabilityLabel, unavailabilityProblem, type Unavailability } from "@/lib/tournaments/unavailability";

const db = supabase as any;
type View = { allowed: boolean; closed?: boolean; min_date?: string | null; max_date?: string | null; date?: string | null; from?: string | null; to?: string | null };

export function PlayerUnavailabilityCard({ champId, token, verify, readOnly }: { champId: string; token?: string | null; verify?: string | null; readOnly?: boolean }) {
  const qc = useQueryClient();
  const key = ["champ-unavailability", champId, token || "auth", verify || ""];
  const view = useQuery({
    queryKey: key, enabled: !!champId,
    queryFn: async () => {
      const { data, error } = await db.rpc("champ_unavailability_get", { p_champ_id: champId, p_token: token || null, p_verify: verify || null });
      if (error) throw error;
      return (data ?? { allowed: false }) as View;
    },
  });
  const v = view.data;
  const [u, setU] = useState<Unavailability>({ date: "", from: "", to: "" });
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (v?.date) setU({ date: v.date, from: v.from ?? "", to: v.to ?? "" }); }, [v?.date, v?.from, v?.to]);

  const save = useMutation({
    mutationFn: async (next: Unavailability | null) => {
      const { error } = await db.rpc("champ_unavailability_set", {
        p_champ_id: champId, p_date: next?.date ?? null, p_from: next?.from ?? null, p_to: next?.to ?? null, p_token: token || null, p_verify: verify || null,
      });
      if (error) throw error;
    },
    onSuccess: (_d, next) => { if (!next) setU({ date: "", from: "", to: "" }); setEditing(false); qc.invalidateQueries({ queryKey: key }); },
  });

  if (!v?.allowed) return null;
  const saved = v.date && v.from && v.to ? { date: v.date, from: v.from, to: v.to } : null;
  const locked = !!v.closed || !!readOnly;
  const problem = unavailabilityProblem(u, { min: v.min_date, max: v.max_date });
  return (
    <div className="space-y-2 rounded-md border border-border p-2.5 text-left text-xs">
      <p className="flex items-center gap-1.5 font-semibold"><CalendarX className="h-3.5 w-3.5" />A time you can't play</p>
      {saved && !editing ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>You can't play on <span className="font-medium">{unavailabilityLabel(saved)}</span>.</span>
          {!locked && <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Change</Button>
            <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove</Button>
          </span>}
        </div>
      ) : locked ? (
        <p className="text-muted-foreground">{v.closed ? "Entries have closed. Please contact the organiser about times you can't play." : "Players can give one day and time here."}</p>
      ) : (
        <>
          <p className="text-muted-foreground">You may give one day and time when you can't play; the organiser keeps your games out of it where possible. If there are more times you can't play, please withdraw instead.</p>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor={`ua-d-${champId}`} className="text-xs">Day</Label>
              <Input id={`ua-d-${champId}`} type="date" value={u.date} min={v.min_date ?? undefined} max={v.max_date ?? undefined} onChange={(e) => setU({ ...u, date: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`ua-f-${champId}`} className="text-xs">From</Label>
              <Input id={`ua-f-${champId}`} type="time" step={900} value={u.from} onChange={(e) => setU({ ...u, from: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`ua-t-${champId}`} className="text-xs">Until</Label>
              <Input id={`ua-t-${champId}`} type="time" step={900} value={u.to} onChange={(e) => setU({ ...u, to: e.target.value })} />
            </div>
          </div>
          {(u.date || u.from || u.to) && problem && <p className="text-muted-foreground">{problem}</p>}
          <div className="flex justify-end gap-2">
            {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
            <Button size="sm" disabled={!!problem || save.isPending} onClick={() => save.mutate(u)}>
              {save.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save
            </Button>
          </div>
        </>
      )}
      {save.error && <p className="rounded border border-destructive/50 bg-destructive/10 p-1.5">{(save.error as any).message || "Could not save. Please try again."}</p>}
    </div>
  );
}

/** Organiser's list of the players who gave a time they can't play. */
export function UnavailabilityList({ champId }: { champId: string }) {
  const list = useQuery({
    queryKey: ["champ-unavailability-list", champId], enabled: !!champId,
    queryFn: async () => {
      const { data, error } = await db.rpc("champ_unavailability_list", { p_champ_id: champId });
      if (error) throw error;
      return (data ?? []) as Array<{ club_member_id: string; name: string; unavailable_date: string; time_from: string; time_to: string }>;
    },
  });
  if (!list.data) return <span className="text-muted-foreground">Loading…</span>;
  if (!list.data.length) return <span className="text-muted-foreground">No player has given a time yet.</span>;
  return (
    <ul className="divide-y divide-border rounded border border-border">
      {list.data.map((r) => (
        <li key={r.club_member_id} className="flex flex-wrap justify-between gap-2 px-2 py-1">
          <span>{r.name}</span>
          <span className="text-muted-foreground">{unavailabilityLabel({ date: r.unavailable_date, from: r.time_from, to: r.time_to })}</span>
        </li>
      ))}
    </ul>
  );
}
