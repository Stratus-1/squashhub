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
    <section aria-label="Rating and ranking rules" className="space-y-2 max-w-4xl">
      <div>
        <h3 className="text-sm font-semibold text-primary">Rating &amp; ranking — choose per game</h3>
        {!ratingOn && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Switch on and seed ratings to enable rating choices.
          </p>
        )}
        {!saved && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Current rules · Save rules to confirm.
          </p>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_minmax(0,1fr)] gap-1 border-b pb-2 text-[11px] font-semibold">
        <span>Kind of game</span>
        {choices.map((choice) => <span key={choice.value} className="text-center">{choice.label}</span>)}
        <span className="hidden sm:block">Approval</span>
      </div>
      {GAME_EFFECT_ROWS.map((row) => {
        const value = effects[row.key];
        const locked = row.options.length === 1;
        const doubles = row.key.endsWith("doubles");
        return (
          <div key={row.key} className={`border-b py-1 ${locked ? "opacity-60" : ""}`}>
            <div className="grid gap-1 grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_minmax(0,1fr)] items-center">
              <div className="min-w-0">
                <p className="text-[11px] font-medium" title={row.lockedNote ?? row.hint}>{row.title}</p>
              </div>
              <div role="radiogroup" aria-label={`${row.title}: effect`} className="contents">
                {choices.map((choice) => {
                  const supported = row.options.includes(choice.value);
                  const selected = value === choice.value;
                  const caption = doubles && choice.value === "rating" ? "Rating only" : choice.label;
                  return (
                    <Button key={choice.value} type="button" role="radio" aria-checked={selected}
                      aria-label={`${row.title}: ${caption}`}
                      title={supported ? gameEffectExplanation(choice.value, { ratingOn, doubles }) : row.lockedNote ?? "Not available for this kind of game"}
                      variant={selected ? "default" : "outline"}
                      disabled={locked || !supported || (choice.value === "rating" && !ratingOn)}
                      className="h-8 w-8 justify-self-center min-w-0 p-0"
                      onClick={() => {
                        const next = { ...effects, [row.key]: choice.value };
                        patch({ game_effects: next, ...legacyMirror(next) });
                      }}>
                      {selected ? <Check className="h-4 w-4 shrink-0" /> : <Circle className="h-3.5 w-3.5 shrink-0" />}
                      <span className="sr-only">{caption}</span>
                    </Button>
                  );
                })}
              </div>
            {value === "position" && row.approval && (
              <div className="col-span-4 sm:col-span-1 max-w-40 sm:max-w-none justify-self-end sm:justify-self-stretch w-full">
                <Select value={draft[row.approval]} onValueChange={(v) => { if (row.approval) patch({ [row.approval]: v as LadderApproval }); }}>
                  <SelectTrigger className="h-7 px-2 text-[10px]" aria-label={`${row.title}: approval`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automatic</SelectItem>
                    <SelectItem value="approve">Admin first</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            </div>
          </div>
        );
      })}
      <details className="text-[11px] text-muted-foreground">
        <summary className="cursor-pointer">Rule explanations</summary>
        <div className="space-y-2 pt-2">
          {choices.map((choice) => <p key={choice.value}><strong>{choice.label}: </strong>{gameEffectExplanation(choice.value, { ratingOn })}</p>)}
          <p>Doubles never move the ladder; league doubles ratings are not available yet. Tournament and Club League settings can switch effects off or apply them at the end.</p>
          <p>Formula changes apply automatically. Position moves apply only to a lower-placed winner between ranked members of the same ladder group. Forfeits and walkovers never change a rating.</p>
        </div>
      </details>
    </section>
  );
}
