import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { useClubRatings } from "@/hooks/use-ladder-activity";
import { STANDARD_RATING_SEED } from "@/lib/ratings/seed-preview";

/** The three steps from a hand-arranged ladder to ratings that run themselves. */
export function RankingStepsCard({ clubId, onOpen }: { clubId: string; onOpen: (view: "ladder" | "settings" | "activate") => void }) {
  const { data: config } = useLadderConfig(clubId);
  const { data: ratings } = useClubRatings(clubId);
  const seeded = !!config?.rating_enabled && (ratings?.size ?? 0) > 0;
  const rulesSaved = seeded && !!config?.game_effects;

  const steps = [
    {
      title: "Rank your players",
      text: "Arrange the club ladder by hand until the order is correct.",
      action: "Open Ladder", view: "ladder" as const, done: seeded,
    },
    {
      title: "Seed the ratings",
      text: `Switch on "Rating active" and set the starting ratings from the ladder: ${STANDARD_RATING_SEED.top} at the top down to ${STANDARD_RATING_SEED.bottom} at the bottom.`,
      action: "Open Seed & activate", view: "activate" as const, done: seeded,
    },
    {
      title: "Apply the rules",
      text: "Choose what each kind of game does and save. From then on results update ratings and ladder positions by themselves.",
      action: "Open Settings", view: "settings" as const, done: rulesSaved,
    },
  ];

  return (
    <Card className="mb-3 p-3" data-testid="ranking-steps">
      <p className="mb-2 text-sm font-semibold">How club rankings work</p>
      <ol className="grid gap-2 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-2 rounded-md border p-2.5">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
              {s.done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold">Step {i + 1}: {s.title}</p>
              <p className="text-[11px] text-muted-foreground">{s.text}</p>
              <Button type="button" variant="link" size="sm" className="h-auto p-0 text-[11px]" onClick={() => onOpen(s.view)}>{s.action}</Button>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[11px] text-muted-foreground" data-testid="rating-note">
        Ratings use the standard SquashHub rating, the same for every club and not adjustable: a result moves a player's rating by at most 10 points,
        depending on the score (3–0, 3–1 or 3–2) and the difference between the two ratings. Forfeits and walkovers don't count.
      </p>
    </Card>
  );
}
