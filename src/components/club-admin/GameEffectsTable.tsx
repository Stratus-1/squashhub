import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LadderApproval, LadderConfig } from "@/lib/ladder/eligibility";
import {
  GAME_EFFECT_LABEL,
  GAME_EFFECT_ROWS,
  effectsFromConfig,
  gameEffectExplanation,
  legacyMirror,
  type GameEffect,
} from "@/lib/ratings/game-effects";

interface Props {
  draft: LadderConfig;
  patch: (changes: Partial<LadderConfig>) => void;
  /** False until the saved settings hold these rules. */
  saved: boolean;
}

/** One rule per kind of game: what a result does to the ladder position and the rating. */
export function GameEffectsTable({ draft, patch, saved }: Props) {
  const effects = effectsFromConfig(draft);
  const ratingOn = draft.rating_enabled;

  return (
    <div className="rounded-md border p-3 space-y-3">
      <div>
        <p className="text-sm font-medium">What each kind of game does</p>
        <p className="text-[11px] text-muted-foreground">
          Choose one rule for each kind of game. It decides what a result does to the player's ladder position and rating.
          Each tournament and Club League can still be switched off, or set to update only at the end, in its own settings.
        </p>
        {!ratingOn && (
          <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
            The rating choices become available once ratings are switched on and seeded (Ratings tab).
          </p>
        )}
        {!saved && (
          <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
            These rules match how the club works today but are not saved yet. Check them and press "Save rules" to start using them.
          </p>
        )}
      </div>

      {GAME_EFFECT_ROWS.map((row) => {
        const value = effects[row.key];
        const locked = row.options.length === 1;
        const doubles = row.key.endsWith("doubles");
        return (
          <div key={row.key} className={`rounded-md border p-2.5 space-y-2 ${locked ? "opacity-60" : ""}`}>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center">
              <div className="min-w-0">
                <p className="text-xs font-semibold">{row.title}</p>
                <p className="text-[10px] text-muted-foreground">{row.lockedNote ?? row.hint}</p>
              </div>
              <Select
                value={value}
                disabled={locked}
                onValueChange={(v) => {
                  const next = { ...effects, [row.key]: v as GameEffect };
                  patch({ game_effects: next, ...legacyMirror(next) });
                }}
              >
                <SelectTrigger className="h-9" aria-label={`${row.title}: effect`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {row.options.map((o) => (
                    <SelectItem key={o} value={o} disabled={o === "rating" && !ratingOn}>
                      {doubles && o === "rating" ? "Rating applies" : !ratingOn && o === "position" ? "Winner takes the position" : GAME_EFFECT_LABEL[o]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!locked && (
              <p className="text-[11px] text-muted-foreground" data-testid={`effect-help-${row.key}`}>
                {gameEffectExplanation(value, { ratingOn, doubles })}
              </p>
            )}
            {value === "position" && row.approval && (
              <div className="max-w-xs space-y-1">
                <Label className="text-xs">Approval</Label>
                <Select value={draft[row.approval]} onValueChange={(v) => patch({ [row.approval!]: v as LadderApproval })}>
                  <SelectTrigger className="h-9" aria-label={`${row.title}: approval`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Apply automatically</SelectItem>
                    <SelectItem value="approve">Admin approves first</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        );
      })}
      <p className="text-[10px] text-muted-foreground">
        Rating changes by the formula always apply automatically. Only a lower-placed winner moves up, and only between two ranked members of the same ladder group. Forfeits and walkovers never change a rating.
      </p>
    </div>
  );
}
