/**
 * Which games a saved main-round stage owns. A stage belongs to ONE category (`unit` = the stable unit key)
 * and one round of that category; an untagged legacy stage is shared by every category.
 * Scheduling must never give a category's play-by games a time from another category's fixed evening.
 */
export type UnitStage = { name?: string; unit?: string; phase?: string; mode?: string };

const unitKeys = (answers: any): string[] => answers?.originalStructure?._unit_keys ?? answers?.categories ?? [];

/** Game group numbers of the stage's category (its subcategories included); null = every category (legacy). */
export function stageGroups(answers: any, stage: UnitStage): Set<number> | null {
  const unit = String(stage.unit ?? "").trim();
  if (!unit) return null;
  const out = new Set<number>();
  unitKeys(answers).forEach((k, i) => { if (k === unit || k.startsWith(`${unit}::`)) out.add(i + 1); });
  return out;
}

/** Round number inside the stage's own category: the number in "Round N", else its place among that category's stages. */
export function stageRound(mainStages: readonly UnitStage[], stage: UnitStage): number {
  const named = /^Round\s+(\d+)$/i.exec(String(stage.name ?? "").trim());
  if (named) return Number(named[1]);
  const own = mainStages.filter((s) => (s.unit ?? "") === (stage.unit ?? ""));
  return own.indexOf(stage) + 1;
}

/** True when this category's own plan for that round says players book their own time (play by a date). */
export function isPlayByRound(answers: any, group: number, round: number): boolean {
  const main: UnitStage[] = ((answers?.stages ?? []) as UnitStage[]).filter((s) => (s.phase ?? "main") === "main");
  const own = main.filter((s) => { const g = stageGroups(answers, s); return !g || g.has(group); });
  // A category's own stage wins over a shared (untagged) one for the same round.
  const hit = own.filter((s) => stageRound(main, s) === round).sort((a, b) => Number(!!b.unit) - Number(!!a.unit))[0];
  return hit?.mode === "play_by";
}
