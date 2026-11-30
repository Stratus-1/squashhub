/**
 * Stale-copy guard for saving a created tournament's setup (`beta_lifecycle.answers`).
 * A screen opened earlier holds the setup as it was then; saving it whole would silently
 * undo changes made since (on another device, tab or by an organiser's helper).
 */
export const STALE_SETUP_MESSAGE =
  "This setup was changed somewhere else after you opened it, so nothing was saved. Reload the page to see the latest setup, then make your change again.";

/** JSON with object keys sorted, so the same data always compares equal (the database reorders keys). */
export function canonicalJson(value: unknown): string {
  const norm = (v: any): any => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object") {
      const out: Record<string, any> = {};
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = norm(v[k]);
      return out;
    }
    return v;
  };
  return JSON.stringify(norm(value === undefined ? null : JSON.parse(JSON.stringify(value ?? null))));
}

/** True when the saved setup no longer matches the copy this screen loaded (baseline null = nothing loaded yet, never blocks). */
export function setupChangedElsewhere(serverAnswers: unknown, baseline: string | null): boolean {
  if (baseline === null) return false;
  return canonicalJson(serverAnswers ?? null) !== baseline;
}
