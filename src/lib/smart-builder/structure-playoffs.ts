/**
 * Planned play-offs ticked per category on the Tournament structure page
 * (`league_planned_playoff_rounds`, keyed by structure row id) drive the
 * play-off stages on Stages & scheduling. Only dates/times/courts are edited there.
 */
export type PlayoffStageLike = { id: string; name: string; unit: string; phase?: string; [k: string]: unknown };

const ORDER = [
  { code: "qf", name: "Quarterfinal" },
  { code: "sf", name: "Semifinal" },
  { code: "final", name: "Final" },
] as const;

export const playoffCode = (name: string): "qf" | "sf" | "final" | null => {
  const n = name.toLowerCase().replace(/[^a-z]/g, "");
  if (n.startsWith("quarterfinal")) return "qf";
  if (n.startsWith("semifinal")) return "sf";
  if (n === "final" || n === "finals") return "final";
  return null;
};

/** unit key -> chosen play-off rounds; null only when the structure has no decision. */
export function plannedPlayoffsByUnit(raw: Record<string, any> | undefined): Record<string, string[]> | null {
  const rounds = raw?.league_planned_playoff_rounds as Record<string, string[]> | undefined;
  const keys: string[] = raw?._unit_keys ?? [];
  if (!keys.length || (!rounds && !raw?.league_playoffs)) return null;
  const out: Record<string, string[]> = {};
  let decided = false;
  keys.forEach((key, i) => {
    const id = String(i + 1);
    decided ||= raw?.league_playoffs?.[id] === false || Object.prototype.hasOwnProperty.call(rounds ?? {}, id);
    out[key] = (rounds?.[id] ?? []).filter((c) => ORDER.some((o) => o.code === c));
  });
  if (!decided) return null;
  return out;
}

/**
 * True when the structure page already ticked play-offs, so "Decide later" is not an option:
 * the tick is a decision, and a "later" answer under it would make the draw plan nothing.
 * Pass a unit key to ask about one category, or omit it to ask about the event as a whole.
 */
export function playoffLaterLocked(planned: Record<string, string[]> | null, unit?: string): boolean {
  if (!planned) return false;
  if (unit !== undefined) return (planned[unit]?.length ?? 0) > 0;
  return Object.values(planned).some((r) => r.length > 0);
}

/**
 * Returns the stage list with play-off stages matching the structure: a round all
 * categories play stays shared (unit ""), a round only some play is scoped to each
 * of those categories, unticked rounds are removed. Dates/times/courts are kept.
 */
export function syncPlayoffStages<T extends PlayoffStageLike>(stages: T[], planned: Record<string, string[]>, make: (name: string, unit: string) => T): T[] {
  const units = Object.keys(planned);
  const others = stages.filter((s) => s.phase !== "playoff" || !playoffCode(s.name));
  const result: T[] = [];
  for (const { code, name } of ORDER) {
    const need = units.filter((u) => planned[u].includes(code));
    const existing = stages.filter((s) => s.phase === "playoff" && playoffCode(s.name) === code);
    if (!need.length) continue;
    const shared = existing.find((s) => !s.unit);
    const template = shared ?? existing[0];
    if (need.length === units.length && units.length > 1) {
      const ownPairings = new Set(existing.filter((s) => s.unit).map((s) => String(s.pairing ?? "")));
      if (ownPairings.size > 1) {
        need.forEach((unit) => { const own = existing.find((s) => s.unit === unit); result.push(own ?? (template ? { ...template, id: `${template.id}:${unit}`, unit } : make(name, unit))); });
        continue;
      }
      result.push(shared ? shared : template ? { ...template, unit: "" } : make(name, ""));
      continue;
    }
    let reused = false;
    for (const u of need) {
      const own = existing.find((s) => s.unit === u);
      if (own) { result.push(own); continue; }
      if (!template) { result.push(make(name, u)); continue; }
      const canReuse = !reused && !template.unit;
      reused ||= canReuse;
      result.push({ ...template, unit: u, ...(canReuse ? {} : { id: Math.random().toString(36).slice(2) }) });
    }
  }
  return [...others, ...carryFirstPairing(result)];
}

const POOL_PAIRINGS = new Set(["crossover", "same_position", "seeded"]);
/**
 * A round ticked in front of existing play-offs (e.g. Quarterfinal added after Semifinal) starts as "Decide later".
 * The pool pairing the organiser saved on the stage it now precedes moves to the new first stage, and the later
 * stages follow winners — so adding a round never loses the saved pairing. Nothing is invented when none was saved.
 */
export function carryFirstPairing<T extends PlayoffStageLike>(stages: T[]): T[] {
  const byUnit = new Map<string, T[]>();
  stages.forEach((s) => byUnit.set(s.unit, [...(byUnit.get(s.unit) ?? []), s]));
  const patch = new Map<string, Partial<T>>();
  byUnit.forEach((list) => {
    const sorted = [...list].sort((a, b) => ORDER.findIndex((o) => o.code === playoffCode(a.name)) - ORDER.findIndex((o) => o.code === playoffCode(b.name)));
    if (sorted.length < 2 || POOL_PAIRINGS.has(String(sorted[0].pairing ?? ""))) return;
    const donor = sorted.slice(1).find((s) => POOL_PAIRINGS.has(String(s.pairing ?? "")));
    if (!donor) return;
    patch.set(sorted[0].id, { pairing: donor.pairing } as unknown as Partial<T>);
    sorted.slice(1).forEach((s) => patch.set(s.id, { pairing: "winners" } as unknown as Partial<T>));
  });
  return stages.map((s) => (patch.has(s.id) ? { ...s, ...patch.get(s.id) } : s));
}

export function samePlayoffStages(a: PlayoffStageLike[], b: PlayoffStageLike[]): boolean {
  const k = (l: PlayoffStageLike[]) => l.filter((s) => s.phase === "playoff").map((s) => `${s.id}|${s.unit}|${s.name}|${String(s.pairing ?? "")}`).join(",");
  return k(a) === k(b) && a.length === b.length;
}

/** True only when the structure page made a decision and no category plans any play-off round. */
export const noPlayoffStep = (planned: Record<string, string[]> | null): boolean =>
  !!planned && Object.keys(planned).length > 0 && Object.values(planned).every((rounds) => rounds.length === 0);

/** Next/Back target that passes over greyed-out steps (never leaves the list). */
export function skipStep(steps: readonly string[], from: number, dir: 1 | -1, skipped: readonly string[]): number {
  let i = from + dir;
  while (i > 0 && i < steps.length - 1 && skipped.includes(steps[i])) i += dir;
  return Math.max(0, Math.min(steps.length - 1, i));
}

/**
 * Read-only wording for one category's play-offs as chosen on the structure page
 * (the single source of truth): "No playoffs" or the rounds in playing order.
 */
export function structurePlayoffSummary(rounds: readonly string[] | undefined, bottomHalf = false): string {
  const names = ORDER.filter((o) => (rounds ?? []).includes(o.code)).map((o) => (o.code === "final" ? "Final" : `${o.name}s`));
  if (!names.length) return "No playoffs";
  return `${names.join(" + ")}${bottomHalf ? " · top and bottom half" : ""}`;
}
