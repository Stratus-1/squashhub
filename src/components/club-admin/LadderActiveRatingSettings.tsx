import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LadderConfig } from "@/lib/ladder/eligibility";
import { useSeedRatings, useRedoStartRatings } from "@/hooks/use-ladder-activity";

interface Props {
  clubId: string;
  draft: LadderConfig;
  set: <K extends keyof LadderConfig>(key: K, value: LadderConfig[K]) => void;
  savedRatingEnabled: boolean;
  /** Ladder page shows only "active"; Player Ratings shows only "rating". */
  section?: "active" | "rating";
}

function Num({ label, value, onChange, min, max, hint }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type="number" min={min} max={max} className="h-9" value={value}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** "Who is on the ladder" (active players / Unranked rule) and the admin-set Rating scale and sources. */
export function LadderActiveRatingSettings({ clubId, draft, set, savedRatingEnabled, section }: Props) {
  const seed = useSeedRatings(clubId);
  const redo = useRedoStartRatings(clubId);
  const scaleInvalid = draft.rating_top <= draft.rating_bottom;

  return (
    <>
      {section !== "rating" && (
      <div className="rounded-md border p-3 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Only active players on the ladder</p>
            <p className="text-[11px] text-muted-foreground">
              Players with no results on SquashHub, SportyHQ or other imports are listed as Unranked below the ladder.
              Nobody is removed and saved positions don't change.
            </p>
          </div>
          <Switch aria-label="Only active players on the ladder" checked={draft.active_only}
            onCheckedChange={(v) => set("active_only", v)} />
        </div>
        {draft.active_only && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Unranked players join the ladder</Label>
              <Select value={draft.unranked_entry_mode} onValueChange={(v) => set("unranked_entry_mode", v as LadderConfig["unranked_entry_mode"])}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manually (admin adds)</SelectItem>
                  <SelectItem value="challenge">After playing a challenge</SelectItem>
                  <SelectItem value="after_results">After a number of results</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.unranked_entry_mode === "after_results" && (
              <Num label="Results needed" value={draft.unranked_entry_results} min={1} max={50}
                onChange={(n) => set("unranked_entry_results", n)} hint="Counts every recorded result." />
            )}
            {draft.unranked_entry_mode !== "manual" && (
              <div className="space-y-1">
                <Label className="text-xs">Joining</Label>
                <Select value={draft.unranked_entry_approval} onValueChange={(v) => set("unranked_entry_approval", v as LadderConfig["unranked_entry_approval"])}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Apply automatically (bottom of ladder)</SelectItem>
                    <SelectItem value="admin">Admin approves first</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">
                  {draft.unranked_entry_approval === "admin" ? "Ready players are marked in the Unranked list for you to add." : "Players are placed at the bottom after their next qualifying result."}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {section !== "active" && (
      <div className="rounded-md border p-3 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Rating active</p>
            <p className="text-[11px] text-muted-foreground">
              A rating between your top and lowest numbers, changed by the results you tick below. Starts from today; past results are not counted.
            </p>
          </div>
          <Switch aria-label="Rating active" checked={draft.rating_enabled} onCheckedChange={(v) => set("rating_enabled", v)} />
        </div>
        {draft.rating_enabled && (
          <>
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
              <Num label="Top rating" value={draft.rating_top} min={1} max={10000} onChange={(n) => set("rating_top", n)} />
              <Num label="Lowest rating" value={draft.rating_bottom} min={0} max={9999} onChange={(n) => set("rating_bottom", n)} />
              <Num label="Provisional until (results)" value={draft.rating_provisional_results} min={0} max={50}
                onChange={(n) => set("rating_provisional_results", n)} hint="New and Unranked players start at the lowest rating." />
            </div>
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold">Ladder ratings count as final</p>
                <p className="text-[11px] text-muted-foreground">Starting ratings set from the ladder show without a question mark. Players not on the ladder stay provisional.</p>
              </div>
              <Switch aria-label="Ladder ratings count as final" checked={draft.rating_seeded_final} onCheckedChange={(v) => set("rating_seeded_final", v)} />
            </div>
            {scaleInvalid && <p className="text-[11px] text-destructive">Top rating must be higher than the lowest rating.</p>}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold">What changes Rating</p>
              {([
                ["rating_from_challenges", "Challenges"],
                ["rating_from_league_singles", "League – Singles"],
                ["rating_from_tournament_singles", "Tournament – Singles"],
                ["rating_from_tournament_doubles", "Tournament – Doubles"],
              ] as const).map(([key, label]) => (
                <div key={key} className="flex items-center gap-3 rounded border px-2.5 py-1.5">
                  <span className="flex-1 text-xs">{label}</span>
                  <Switch aria-label={`Rating: ${label}`} checked={draft[key]} onCheckedChange={(v) => set(key, v)} />
                </div>
              ))}
              <p className="text-[10px] text-muted-foreground">
                League doubles are not recorded per player yet, so they don't change Rating. Doubles never move the ladder.
              </p>
            </div>
            {savedRatingEnabled && (
              <Button type="button" size="sm" variant="outline" disabled={seed.isPending} onClick={() => seed.mutate()}>
                {seed.isPending ? "Setting…" : "Set starting ratings from current ladder"}
              </Button>
            )}
            {savedRatingEnabled && (
              <div className="space-y-1">
                <Button type="button" size="sm" variant="outline" disabled={redo.isPending}
                  onClick={() => { if (confirm("Redo starting ratings from the current ladder? Players who already have rated results keep their rating.")) redo.mutate(); }}>
                  {redo.isPending ? "Redoing…" : "Redo starting ratings (follows Mixed / separate ladder)"}
                </Button>
                <p className="text-[10px] text-muted-foreground">Separate ladders get separate Men's and Ladies' ratings, each from top to bottom of the scale.</p>
              </div>
            )}
          </>
        )}
      </div>
      )}
    </>
  );
}
