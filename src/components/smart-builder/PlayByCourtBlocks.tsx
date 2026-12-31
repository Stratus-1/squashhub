import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { courtSlots } from "@/lib/bookings/court-slots";
import { useState } from "react";
export type PlayByBlock = { date: string; from: string; to: string; courtIds: string[] };
export function PlayByCourtBlocks({ blocks, onChange, deadline, courts, minutes, normalMinutes = 60, normalSlots = courtSlots({ booking_slot_minutes: normalMinutes }), onMinutesChange, disabled, onBook, onRemove, bookingDisabled = false, bookingDisabledReason, status }: {
  blocks?: PlayByBlock[]; onChange: (blocks: PlayByBlock[] | undefined) => void; deadline: string;
  courts: { id: string; name: string }[]; minutes: number; normalMinutes?: number; normalSlots?: ReturnType<typeof courtSlots>; onMinutesChange?: (minutes: number) => void; disabled?: boolean;
  onBook?: (index: number) => Promise<string>; onRemove?: (index: number) => Promise<void>; bookingDisabled?: boolean;
  /** Why Book now is unavailable, shown beside every block instead of a silent grey button. */
  bookingDisabledReason?: string;
  /** Per block, from Court Bookings: how many of its slots are reserved right now. */
  status?: Array<{ booked: number; total: number } | null>;
}) {
  const [busy, setBusy] = useState<{ index: number; kind: "book" | "remove" } | null>(null);
  const [note, setNote] = useState<{ index: number; text: string } | null>(null);
  const act = async (i: number, kind: "book" | "remove", action: () => Promise<string | void>) => {
    if (busy !== null) return;
    setBusy({ index: i, kind }); setNote(null);
    try { const result = await action(); if (result) setNote({ index: i, text: result }); }
    catch (e) { setNote({ index: i, text: (e as Error).message || "Could not update this block. Please try again." }); }
    finally { setBusy(null); }
  };
  return <div className="space-y-2 rounded border border-border p-3" data-testid="play-by-court-blocks">
    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={blocks !== undefined} disabled={disabled} onChange={(e) => onChange(e.target.checked ? [{ date: "", from: "", to: "", courtIds: [] }] : undefined)} />Reserve courts for players</label>
    <p className="text-xs text-muted-foreground">Shared by all play-by categories in this tournament. Create and book each court block once only. Players choose their own match time before their category’s deadline; the draw is not given a court or time.</p>
    {blocks !== undefined && <>
      <Label>Booking interval in this block<select className="block h-9 rounded border border-input bg-background px-2 text-sm" aria-label="Court block booking interval" value={minutes} onChange={(e) => onMinutesChange?.(Number(e.target.value))}>
        <option value={normalMinutes}>Normal court slot — {normalMinutes} minutes</option>
        {[15,20,30,35,40,45,60,90].filter((n) => n !== normalMinutes).map((n) => <option key={n} value={n}>{n} minutes</option>)}
      </select><span className="text-xs text-muted-foreground">Minutes per booking inside these blocks only; ordinary court slots stay unchanged.</span></Label>
      <p className="text-xs text-muted-foreground">Save setup, then press Book now beside each block. Players from every play-by category use the same free slots; when one player books a slot, it is no longer available to anyone else. Available bookings use this block’s {minutes} minute interval, and the other slots stay available. Remove releases unused reservations, not players’ booked matches.</p>
      {blocks.map((block, i) => {
        const update = (patch: Partial<PlayByBlock>) => onChange(blocks.map((b, j) => i === j ? { ...b, ...patch } : b));
        const st = status?.[i] ?? null;
        const allBooked = !!st && st.total > 0 && st.booked === st.total;
        return <div key={i} className="space-y-2 rounded border border-border p-2" data-testid={`court-block-${i + 1}`}>
          <div className="flex flex-wrap gap-2 items-end">
            <Label>Evening<Input type="date" aria-label={`Court block ${i + 1} date`} max={deadline || undefined} value={block.date} onChange={(e) => update({ date: e.target.value })} /></Label>
            <Label>First slot<select className="block h-9 rounded border border-input bg-background px-2 text-sm" aria-label={`Court block ${i + 1} first slot`} value={block.from} disabled={disabled} onChange={(e) => update({ from: e.target.value })}>
              <option value="">Choose slot…</option>
              {block.from && !normalSlots.some((s) => s.start === block.from) && <option value={block.from}>Saved start — {block.from}</option>}
              {normalSlots.map((s) => <option key={s.start} value={s.start}>{s.start}–{s.end}</option>)}
            </select></Label>
            <Label>Last slot (included)<select className="block h-9 rounded border border-input bg-background px-2 text-sm" aria-label={`Court block ${i + 1} last slot`} value={block.to} disabled={disabled} onChange={(e) => update({ to: e.target.value })}>
              <option value="">Choose slot…</option>
              {block.to && !normalSlots.some((s) => s.end === block.to && (!block.from || s.start >= block.from)) && <option value={block.to}>Saved end — {block.to}</option>}
              {normalSlots.filter((s) => !block.from || s.start >= block.from).map((s) => <option key={s.end} value={s.end}>{s.start}–{s.end}</option>)}
            </select></Label>
            {onBook && <Button size="sm" aria-label={`Book now block ${i + 1}`} disabled={disabled || bookingDisabled || busy !== null || !block.date || !block.from || !block.to || block.from >= block.to || !block.courtIds.length || !deadline || block.date > deadline || allBooked} onClick={() => void act(i, "book", () => onBook(i))}>{busy?.index === i && busy.kind === "book" ? "Booking…" : allBooked ? "Booked" : "Book now"}</Button>}
            <Button size="sm" variant="outline" disabled={disabled || busy !== null} onClick={() => { if (window.confirm(`Remove court block${block.date ? ` on ${block.date}` : ""} and release its unused reservations? Players’ booked matches will stay.`)) { if (onRemove) void act(i, "remove", () => onRemove(i)); else onChange(blocks.filter((_, j) => j !== i)); } }}>{busy?.index === i && busy.kind === "remove" ? "Removing…" : `Remove block ${i + 1}`}</Button>
          </div>
          {onBook && <p className="text-xs" data-testid={`court-block-${i + 1}-state`}>
            {st && st.total > 0
              ? <span className={allBooked ? "rounded bg-primary px-1.5 py-0.5 font-semibold text-primary-foreground" : "rounded border border-dashed border-border px-1.5 py-0.5"}>{allBooked ? `Booked — all ${st.total} court slots reserved` : st.booked ? `Partly booked — ${st.booked} of ${st.total} court slots reserved` : "Not booked yet"}</span>
              : <span className="rounded border border-dashed border-border px-1.5 py-0.5">Not booked yet</span>}
            {bookingDisabledReason && !allBooked && <span className="ml-2 text-destructive">{bookingDisabledReason}</span>}
          </p>}
          {busy?.index === i && <p className="text-xs" role="status">{busy.kind === "book" ? "Booking this block only…" : "Releasing this block’s unused reservations…"}</p>}
          {note?.index === i && <p className="text-xs" role="status">{note.text}</p>}
          <p className="text-xs text-muted-foreground">Choose the first and last normal court slots. The whole last slot is included; match bookings inside use the interval chosen above.</p>
          <div className="flex flex-wrap gap-1">{courts.map((court) => <Button key={court.id} type="button" size="sm" variant={block.courtIds.includes(court.id) ? "default" : "outline"} aria-pressed={block.courtIds.includes(court.id)} onClick={() => update({ courtIds: block.courtIds.includes(court.id) ? block.courtIds.filter((id) => id !== court.id) : [...block.courtIds, court.id] })}>{court.name}</Button>)}</div>
          {(!block.date || !block.from || !block.to || block.from >= block.to || !block.courtIds.length || (deadline && block.date > deadline)) && <p className="text-xs text-destructive">Choose a date on or before the deadline, a valid time window and at least one court.</p>}
        </div>;
      })}
      <Button size="sm" variant="outline" onClick={() => onChange([...blocks, { date: "", from: "", to: "", courtIds: [] }])}>Add court block</Button>
    </>}
  </div>;
}