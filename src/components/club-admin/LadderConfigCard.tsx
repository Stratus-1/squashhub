import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trophy, Loader2 } from "lucide-react";
import { useLadderConfig, useUpdateLadderConfig } from "@/hooks/use-ladder-config";
import { describeLadderRule, type LadderConfig } from "@/lib/ladder/eligibility";
import { useCapabilities, useSetCapability } from "@/hooks/use-club-capabilities";
import { toast } from "sonner";
import { LadderActiveRatingSettings } from "@/components/club-admin/LadderActiveRatingSettings";
import { GameEffectsTable } from "@/components/club-admin/GameEffectsTable";
import { effectsFromConfig, legacyMirror } from "@/lib/ratings/game-effects";

interface Props {
  clubId: string;
}

/** Club admin controls for the ladder format and challenge rules. */
export function LadderConfigCard({ clubId }: Props) {
  const { data: config, isLoading } = useLadderConfig(clubId);
  const update = useUpdateLadderConfig(clubId);
  const { enabled: capabilities, isLoading: capabilitiesLoading } = useCapabilities(clubId);
  const setCapability = useSetCapability(clubId);
  const [draft, setDraft] = useState<LadderConfig | null>(null);


  useEffect(() => {
    if (!config) return;
    // Show existing club rules as an editable draft; viewing never saves them.
    if (!config.game_effects) {
      const e = effectsFromConfig(config);
      setDraft({ ...config, game_effects: e, ...legacyMirror(e) });
    } else setDraft(config);
  }, [config]);

  if (isLoading || !draft) {
    return (
      <Card className="p-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading ladder settings…
      </Card>
    );
  }

  const set = <K extends keyof LadderConfig>(key: K, value: LadderConfig[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const patch = (changes: Partial<LadderConfig>) => setDraft((d) => (d ? { ...d, ...changes } : d));
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  const numberField = (
    label: string,
    key: keyof LadderConfig,
    hint: string,
    min = 0,
    max = 365,
  ) => (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        min={min}
        max={max}
        className="h-9"
        value={Number(draft[key] as number)}
        onChange={(e) =>
          set(key as any, Math.max(min, Math.min(max, Number(e.target.value) || 0)) as any)
        }
      />
      <p className="text-[10px] text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <Card className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Trophy className="w-4 h-4 text-primary" />
        <h3 className="font-semibold text-sm">Ladder</h3>
      </div>

      <GameEffectsTable draft={draft} patch={patch} saved={!!config?.game_effects} />
      <div className="flex justify-end">
          <Button size="sm" disabled={!dirty || update.isPending} onClick={() => {
            const { id, club_id, ...changes } = draft;
            update.mutate(changes);
          }}>{update.isPending ? "Saving…" : "Save rules"}</Button>
      </div>

      <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 p-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Show club ladder to members</p>
          <p className="text-[11px] text-muted-foreground">
            Switch off while arranging the ladder. Members will not see it, but club admins keep full access.
          </p>
        </div>
        <Switch
          aria-label="Show club ladder to members"
          checked={capabilities.has("ladder")}
          disabled={capabilitiesLoading || setCapability.isPending}
          onCheckedChange={async (enabled) => {
            try {
              await setCapability.mutateAsync({ slug: "ladder", enabled });
              toast.success(enabled ? "Club ladder is now visible to members" : "Club ladder is now hidden from members");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not update member visibility");
            }
          }}
        />
      </div>

      <div className="flex items-center gap-3 rounded-md border p-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Challenges open</p>
          <p className="text-[11px] text-muted-foreground">
            Turn off to pause new challenges without losing the ladder.
          </p>
        </div>
        <Switch checked={draft.is_active} onCheckedChange={(v) => set("is_active", v)} />
      </div>


      <LadderActiveRatingSettings clubId={clubId} draft={draft} set={set} savedRatingEnabled={!!config?.rating_enabled} section="active" />

      <details className="rounded-md border p-3 group">
        <summary className="cursor-pointer text-sm font-medium">More challenge rules</summary>
        <div className="space-y-4 pt-3">
      <p className="text-xs text-muted-foreground">{describeLadderRule(draft)}</p>

      {draft.format === "pyramid" && (
        <div className="flex items-center gap-3 border rounded-md p-3">
          <Label className="flex-1" htmlFor="same-row-challenges">Allow higher-ranked players in the same row</Label>
          <Switch id="same-row-challenges" checked={draft.pyramid_allow_same_row === true}
            onCheckedChange={(value) => set("pyramid_allow_same_row", value)} />
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Ladder format</Label>
          <Select
            value={draft.format}
            onValueChange={(v) => {
              const format = v as LadderConfig["format"];
              setDraft((d) =>
                d
                  ? {
                      ...d,
                      format,
                      // Pyramid default: winner takes the spot, everyone shifts down one (no swap).
                      ...(format === "pyramid" ? { movement_policy: "insert" as const } : {}),
                    }
                  : d,
              );
            }}
          >
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">Positional (list)</SelectItem>
              <SelectItem value="pyramid">Pyramid</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[10px] text-muted-foreground">
            Pyramid rows are 1, 2, 3, 4 … players wide.
          </p>
        </div>

        {draft.format === "standard" &&
          numberField("Positions up", "challenge_levels_up", "How far up a player may challenge.", 1, 50)}

        {numberField("Accept within (hours)", "accept_deadline_hours", "Time to accept a challenge.", 1, 720)}
        {numberField("Play within (days)", "complete_deadline_days", "Time to play an accepted challenge.", 1, 120)}
        {numberField("Max open (as challenger)", "max_active_outgoing", "0 = unlimited.", 0, 10)}
        {numberField("Max open (as opponent)", "max_active_incoming", "0 = unlimited.", 0, 10)}
        {numberField("Rematch cooldown (days)", "rematch_cooldown_days", "0 = no cooldown.", 0, 365)}
      </div>

        </div>
      </details>

      <div className="flex justify-end gap-2">
        {dirty && (
          <Button variant="ghost" size="sm" onClick={() => { if (!config) return; if (!config.game_effects) { const e = effectsFromConfig(config); setDraft({ ...config, game_effects: e, ...legacyMirror(e) }); } else setDraft(config); }}>
            Cancel
          </Button>
        )}
        <Button
          size="sm"
          disabled={!dirty || update.isPending}
          onClick={() => {
            const { id, club_id, ...patch } = draft;
            update.mutate(patch);
          }}
        >
          {update.isPending ? "Saving…" : "Save rules"}
        </Button>
      </div>
    </Card>
  );
}
