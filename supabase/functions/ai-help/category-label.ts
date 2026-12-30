// A stored category label as the organiser currently names it. The stored `group_labels` keep the name a
// category was first saved under ("Mens A 2 · Singles"); renames live in the setup answers (`categoryLabels`,
// keyed by the stable unit key). Mirrors `displayRawGroupLabel` in src/lib/tournament-formats/group-labels.ts
// and SQL `tournament_group_display_label`, so the assistant names a category the way every screen does.
export function categoryDisplayLabel(
  keys: unknown, labels: unknown, raw: string | null | undefined, groupNumber: number | null | undefined,
): string | null {
  if (raw == null || groupNumber == null) return raw ?? null;
  const key = Array.isArray(keys) ? keys[groupNumber - 1] : undefined;
  if (typeof key !== "string" || !key || !labels || typeof labels !== "object" || Array.isArray(labels)) return raw;
  const map = labels as Record<string, unknown>;
  const named = (k: string) => String(map[k] ?? "").trim();
  let disp: string;
  if (key.includes("::")) {
    const [parent, child] = key.split("::");
    disp = named(key) || `${named(parent) || parent} › ${child}`;
  } else {
    disp = named(key) || key;
  }
  const keyDisp = key.split("::").join(" › ");
  if (disp === keyDisp) return raw;
  return raw.startsWith(keyDisp) ? disp + raw.slice(keyDisp.length) : raw;
}
