import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
export type PlayByBlock = { date: string; from: string; to: string; courtIds: string[] };
export function PlayByCourtBlocks({ blocks, onChange, deadline, courts, minutes, normalMinutes = 60, onMinutesChange, disabled }: {
  blocks?: PlayByBlock[]; onChange: (blocks: PlayByBlock[] | undefined) => void; deadline: string;
  courts: { id: string; name: string }[]; minutes: number; normalMinutes?: number; onMinutesChange?: (minutes: number) => void; disabled?: boolean;
}) {
  return <div className="space-y-2 rounded border border-border p-3" data-testid="play-by-court-blocks">
    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={blocks !== undefined} disabled={disabled} onChange={(e) => onChange(e.target.checked ? [{ date: "", from: "", to: "", courtIds: [] }] : undefined)} />Reserve courts for players</label>
    <p className="text-xs text-muted-foreground">Optional tournament-only court blocks. Players choose their own match time before the deadline; the draw is not given a court or time.</p>
    {blocks !== undefined && <>
      <Label>Booking interval in this block<select className="block h-9 rounded border border-input bg-background px-2 text-sm" aria-label="Court block booking interval" value={minutes} onChange={(e) => onMinutesChange?.(Number(e.target.value))}>
        <option value={normalMinutes}>Normal court slot — {normalMinutes} minutes</option>
        {[15,20,30,35,40,45,60,90].filter((n) => n !== normalMinutes).map((n) => <option key={n} value={n}>{n} minutes</option>)}
      </select><span className="text-xs text-muted-foreground">Minutes per booking inside these blocks only; ordinary court slots stay unchanged.</span></Label>
      <p className="text-xs text-muted-foreground">Save setup, then press Book courts now below. Available bookings use this block’s {minutes} minute interval; booking one match leaves the other slots available. A shorter remainder at the end stays reserved, but cannot be booked as a full game.</p>
      {blocks.map((block, i) => {
        const update = (patch: Partial<PlayByBlock>) => onChange(blocks.map((b, j) => i === j ? { ...b, ...patch } : b));
        return <div key={i} className="space-y-2 rounded border border-border p-2">
          <div className="flex flex-wrap gap-2 items-end">
            <Label>Evening<Input type="date" aria-label={`Court block ${i + 1} date`} max={deadline || undefined} value={block.date} onChange={(e) => update({ date: e.target.value })} /></Label>
            <Label>From<Input type="time" aria-label={`Court block ${i + 1} from`} value={block.from} onChange={(e) => update({ from: e.target.value })} /></Label>
            <Label>To<Input type="time" aria-label={`Court block ${i + 1} to`} value={block.to} onChange={(e) => update({ to: e.target.value })} /></Label>
            <Button size="sm" variant="outline" onClick={() => { if (window.confirm(`Remove court block${block.date ? ` on ${block.date}` : ""}?`)) onChange(blocks.filter((_, j) => j !== i)); }}>Remove block {i + 1}</Button>
          </div>
          <div className="flex flex-wrap gap-1">{courts.map((court) => <Button key={court.id} type="button" size="sm" variant={block.courtIds.includes(court.id) ? "default" : "outline"} aria-pressed={block.courtIds.includes(court.id)} onClick={() => update({ courtIds: block.courtIds.includes(court.id) ? block.courtIds.filter((id) => id !== court.id) : [...block.courtIds, court.id] })}>{court.name}</Button>)}</div>
          {(!block.date || !block.from || !block.to || block.from >= block.to || !block.courtIds.length || (deadline && block.date > deadline)) && <p className="text-xs text-destructive">Choose a date on or before the deadline, a valid time window and at least one court.</p>}
        </div>;
      })}
      <Button size="sm" variant="outline" onClick={() => onChange([...blocks, { date: "", from: "", to: "", courtIds: [] }])}>Add court block</Button>
    </>}
  </div>;
}