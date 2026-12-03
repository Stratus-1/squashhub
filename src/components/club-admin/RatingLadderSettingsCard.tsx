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
import { RatingListCard } from "@/components/club-admin/RatingListCard";
import { RatingScopeHint } from "@/components/RatingScopeHint";
import { useClubBetaFeature } from "@/hooks/use-club-beta-feature";
import { GAME_EFFECTS_FEATURE } from "@/lib/ratings/game-effects";

/** Rating switches and the rating list, shown on Player Ratings (not on the Ladder page). */
export function RatingLadderSettingsCard({ clubId }: { clubId: string }) {
  const { data: config, isLoading } = useLadderConfig(clubId);
  const update = useUpdateLadderConfig(clubId);
  const [draft, setDraft] = useState<LadderConfig | null>(null);
  const { data: effectsOn = false } = useClubBetaFeature(clubId, GAME_EFFECTS_FEATURE);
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
    <div className="space-y-4">
    <Card className="p-4 space-y-4">
      <div className="flex items-center gap-1.5">
        <h3 className="text-sm font-semibold">Rating</h3>
        <RatingScopeHint />
      </div>
      <LadderActiveRatingSettings clubId={clubId} draft={draft} set={set} savedRatingEnabled={!!config?.rating_enabled} section="rating" rulesOnLadderTab={effectsOn} />

      <div className="flex justify-end gap-2">
        {dirty && <Button variant="ghost" size="sm" onClick={() => config && setDraft(config)}>Cancel</Button>}
        <Button size="sm" disabled={!dirty || update.isPending || draft.rating_top <= draft.rating_bottom}
          onClick={() => { const { id, club_id, ...patch } = draft; update.mutate(patch); }}>
          {update.isPending ? "Saving…" : "Save rating"}
        </Button>
      </div>
    </Card>

    <RatingListCard clubId={clubId} />
    </div>
  );
}
