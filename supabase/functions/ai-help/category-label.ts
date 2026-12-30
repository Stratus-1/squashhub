// A stored category label as the organiser currently names it. The stored `group_labels` keep the name a
// category was first saved under ("Mens A 2 · Singles"); renames live in the setup answers (`categoryLabels`,
// keyed by the stable unit key). Mirrors `displayRawGroupLabel` in src/lib/tournament-formats/group-labels.ts
// and SQL `tournament_group_display_label`, so the assistant names a category the way every screen does.
export function categoryDisplayLabel(
  keys: unknown, labels: unknown, raw: string | null | undefined, groupNumber: number | null | undefined,
): string | null {
  if (groupNumber == null) return raw ?? null;
  const key = Array.isArray(keys) ? keys[groupNumber - 1] : undefined;
  if (typeof key !== "string" || !key) return raw ?? null;
  const map = labels && typeof labels === "object" && !Array.isArray(labels) ? labels as Record<string, unknown> : {};
  const named = (k: string) => String(map[k] ?? "").trim();
  if (key.includes("::")) {
    const [parent, child] = key.split("::");
    return named(key) || `${named(parent) || parent} › ${child}`;
  }
  return named(key) || key;
}
