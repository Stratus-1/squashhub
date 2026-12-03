import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Check, Circle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LadderApproval, LadderConfig } from "@/lib/ladder/eligibility";
import {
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
  const choices: { value: GameEffect; label: string }[] = [
    { value: "rating", label: "Ranking follows rating" },
    { value: "position", label: "Rating follows ranking" },
    { value: "none", label: "No effect" },
  ];

  return (
    <section aria-label="Rating and ranking rules" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-primary">Rating &amp; ranking — choose per game</h3>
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

      <div className="hidden md:grid md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] gap-2 border-b pb-2 text-xs font-semibold">
        <span>Kind of game</span>
        {choices.map((choice) => <span key={choice.value} className="text-center">{choice.label}</span>)}
      </div>
      {GAME_EFFECT_ROWS.map((row) => {
        const value = effects[row.key];
        const locked = row.options.length === 1;
        const doubles = row.key.endsWith("doubles");
        return (
          <div key={row.key} className={`border-b pb-3 space-y-2 ${locked ? "opacity-60" : ""}`}>
            <div className="grid gap-2 md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] md:items-center">
              <div className="min-w-0">
                <p className="text-xs font-semibold">{row.title}</p>
                <p className="text-[10px] text-muted-foreground">{row.lockedNote ?? row.hint}</p>
              </div>
              <div role="radiogroup" aria-label={`${row.title}: effect`} className="grid grid-cols-3 gap-2 md:contents">
                {choices.map((choice) => {
                  const supported = row.options.includes(choice.value);
                  const selected = value === choice.value;
                  const caption = doubles && choice.value === "rating" ? "Rating only" : choice.label;
                  return (
                    <Button key={choice.value} type="button" role="radio" aria-checked={selected}
                      aria-label={`${row.title}: ${caption}`}
                      title={supported ? caption : row.lockedNote ?? "Not available for this kind of game"}
                      variant={selected ? "default" : "outline"}
                      disabled={locked || !supported || (choice.value === "rating" && !ratingOn)}
                      className="h-14 min-w-0 gap-1 px-1 text-[11px] md:h-10"
                      onClick={() => {
                        const next = { ...effects, [row.key]: choice.value };
                        patch({ game_effects: next, ...legacyMirror(next) });
                      }}>
                      {selected ? <Check className="h-4 w-4 shrink-0" /> : <Circle className="h-3.5 w-3.5 shrink-0" />}
                      <span className="whitespace-normal leading-tight md:sr-only">{caption}</span>
                      {doubles && choice.value === "rating" && <span className="hidden md:inline">Rating only</span>}
                    </Button>
                  );
                })}
              </div>
            </div>
            {!locked && (
              <p className="text-[11px] text-muted-foreground" data-testid={`effect-help-${row.key}`}>
                {gameEffectExplanation(value, { ratingOn, doubles })}
              </p>
            )}
            {value === "position" && row.approval && (
              <div className="max-w-xs space-y-1">
                <Label className="text-xs">Approval</Label>
                <Select value={draft[row.approval]} onValueChange={(v) => { if (row.approval) patch({ [row.approval]: v as LadderApproval }); }}>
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
    </section>
  );
}
