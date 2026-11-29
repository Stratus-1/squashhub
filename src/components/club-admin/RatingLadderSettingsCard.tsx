import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useLadderConfig, useUpdateLadderConfig } from "@/hooks/use-ladder-config";
import type { LadderConfig } from "@/lib/ladder/eligibility";
import { LadderActiveRatingSettings } from "@/components/club-admin/LadderActiveRatingSettings";

/** Rating switches stored on the club ladder config, shown on Player Ratings (not on the Ladder page). */
export function RatingLadderSettingsCard({ clubId }: { clubId: string }) {
  const { data: config, isLoading } = useLadderConfig(clubId);
  const update = useUpdateLadderConfig(clubId);
  const [draft, setDraft] = useState<LadderConfig | null>(null);
  useEffect(() => { if (config) setDraft(config); }, [config]);

  if (isLoading || !draft) {
    return <Card className="p-4 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading rating settings…</Card>;
  }
  const set = <K extends keyof LadderConfig>(key: K, value: LadderConfig[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const numberField = (label: string, key: keyof LadderConfig, hint: string, min = 0, max = 365) => (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type="number" min={min} max={max} className="h-9" value={Number(draft[key] as number)}
        onChange={(e) => set(key as any, Math.max(min, Math.min(max, Number(e.target.value) || 0)) as any)} />
      <p className="text-[10px] text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <Card className="p-4 space-y-4">
      <h3 className="text-sm font-semibold">Rating</h3>
      <LadderActiveRatingSettings clubId={clubId} draft={draft} set={set} savedRatingEnabled={!!config?.rating_enabled} section="rating" />
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">More rating options</summary>
        <div className="space-y-4 pt-3">
      <div className="flex items-center gap-3 rounded-md border p-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Challenges affect club ratings</p>
          <p className="text-[11px] text-muted-foreground">
            Off by default — ladder position and player ratings stay independent.
          </p>
        </div>
        <Switch
          checked={draft.affects_club_ranking}
          onCheckedChange={(v) => set("affects_club_ranking", v)}
        />
      </div>

      {draft.affects_club_ranking && (
        <div className="rounded-md border p-3 space-y-3">
          <p className="text-sm font-medium">Rating sync</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">How challenges change ratings</Label>
              <Select
                value={draft.ranking_sync_mode}
                onValueChange={(v) => set("ranking_sync_mode", v as LadderConfig["ranking_sync_mode"])}
              >
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="formula">Club rating formula</SelectItem>
                  <SelectItem value="mirror">Mirror the ladder</SelectItem>
                  <SelectItem value="none">No rating change from challenges</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                {draft.ranking_sync_mode === "mirror"
                  ? "Winner's rating is lifted just above the beaten player, so ratings follow the ladder exactly."
                  : draft.ranking_sync_mode === "none"
                    ? "Challenges move the ladder only."
                    : "Uses the club's base / upset / floor formula from Player Ratings."}
              </p>
            </div>

            {draft.ranking_sync_mode === "mirror" &&
              numberField("Mirror margin (rating)", "ranking_mirror_margin", "Rating added above the beaten player.", 0, 100)}
          </div>
        </div>
      )}


      <div className="flex items-center gap-3 rounded-md border p-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Post rating changes automatically</p>
          <p className="text-[11px] text-muted-foreground">Off = rating changes wait in "Pending rating changes".</p>
        </div>
        <Switch checked={draft.ranking_auto_approve} onCheckedChange={(v) => set("ranking_auto_approve", v)} />
      </div>

        </div>
      </details>

      <div className="flex justify-end gap-2">
        {dirty && <Button variant="ghost" size="sm" onClick={() => config && setDraft(config)}>Cancel</Button>}
        <Button size="sm" disabled={!dirty || update.isPending || draft.rating_top <= draft.rating_bottom}
          onClick={() => { const { id, club_id, ...patch } = draft; update.mutate(patch); }}>
          {update.isPending ? "Saving…" : "Save rating"}
        </Button>
      </div>
    </Card>
  );
}
