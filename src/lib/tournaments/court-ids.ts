/**
 * Court IDs arrive as numbers from copied/legacy plans and strings from court selectors.
 * Treat 20 and "20" as the same court before checking identity or calculating capacity.
 */
export function uniqueCourtIds(values: unknown): number[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const value of values) {
    const id = Number(value);
    if (!Number.isInteger(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function uniqueCourtIdStrings(values: unknown): string[] {
  return uniqueCourtIds(values).map(String);
}

export function hasCourtId(values: unknown, id: string | number): boolean {
  const wanted = Number(id);
  return Number.isInteger(wanted) && uniqueCourtIds(values).includes(wanted);
}
