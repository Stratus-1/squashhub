/**
 * Resolve the display label for a tournament league/group.
 *
 * Admins can rename leagues via `club_champs.group_labels` (a JSON map keyed
 * by group number, e.g. `{ "1": "6", "2": "Ladies" }`). Whatever the admin
 * typed is shown verbatim — only bare numbers get the `League ` prefix so
 * `"6"` reads as `League 6` while `"Ladies"` stays `Ladies`. Falls back to
 * `League {groupNumber}` when no label is configured.
 */
export type CategoryRenames = { keys: string[]; labels: Record<string, string> };

/** The setup answers that hold category renames: the full lifecycle when loaded, else the slim attached copy. */
export function renameSource(champ: any): any | null {
  if (champ?.beta_lifecycle?.answers) return champ.beta_lifecycle;
  const r: CategoryRenames | undefined = champ?.category_renames;
  return r ? { answers: { categoryLabels: r.labels ?? {}, originalStructure: { _unit_keys: r.keys ?? [] } } } : null;
}

/** A stored category label as it must be shown: the organiser's current name, never a superseded one. */
export function shownGroupLabel(champ: any, groupNumber: number | null | undefined): string | null {
  const raw = groupNumber == null ? null : (champ?.group_labels?.[String(groupNumber)] ?? null);
  return displayRawGroupLabel(renameSource(champ), raw, groupNumber);
}

export function getGroupLabel(
  champ: { group_labels?: Record<string, string> | any | null; beta_lifecycle?: any; category_renames?: CategoryRenames | null } | null | undefined,
  groupNumber: number | null | undefined,
): string {
  if (groupNumber == null) return "";
  // Structured tournaments keep the discipline in the stored division label for
  // identity, but the Structure screen's category name is the display authority.
  // Use it for every category, including one that has not been renamed.
  const source = renameSource(champ);
  const answers = source?.answers;
  const keys: string[] = answers?.originalStructure?._unit_keys ?? [];
  const key = keys[groupNumber - 1];
  if (key) {
    const labels = answers?.categoryLabels ?? {};
    const own = typeof labels[key] === "string" ? labels[key].trim() : "";
    if (own) return own;
    const [parent, child] = key.split("::");
    if (child) {
      const parentName = typeof labels[parent] === "string" && labels[parent].trim() ? labels[parent].trim() : parent;
      return `${parentName} › ${child}`;
    }
    return parent;
  }
  const raw =
    champ && (champ as any).group_labels
      ? ((champ as any).group_labels as Record<string, string>)[String(groupNumber)]
      : undefined;
  const v = (raw || "").trim();
  if (!v) return `League ${groupNumber}`;
  // Bare numbers ("6") read better as "League 6"; anything the admin named
  // (e.g. "Ladies", "Div A", "League 6") is shown exactly as entered.
  if (/^\d+$/.test(v)) return `League ${v}`;
  return v;
}


/**
 * Raw stored category label with the organiser's rename applied to its unit-key
 * prefix, keeping any suffix ("Mixed 2 · Doubles" → "Mixed · Doubles").
 * Mirrors SQL `tournament_group_display_label` so app, emails and notices agree.
 */
export function displayRawGroupLabel(beta: any, raw: string | null | undefined, groupNumber: number | null | undefined): string | null {
  if (raw == null || groupNumber == null || !beta) return raw ?? null;
  const key: string | undefined = beta?.answers?.originalStructure?._unit_keys?.[groupNumber - 1];
  const labels = beta?.answers?.categoryLabels;
  if (!key || !labels || typeof labels !== "object") return raw;
  let disp: string;
  if (key.includes("::")) {
    const [parent, child] = key.split("::");
    const own = String(labels[key] ?? "").trim();
    disp = own || `${String(labels[parent] ?? "").trim() || parent} › ${child}`;
  } else {
    disp = String(labels[key] ?? "").trim() || key;
  }
  const keyDisp = key.split("::").join(" › ");
  if (disp === keyDisp) return raw;
  return raw.startsWith(keyDisp) ? disp + raw.slice(keyDisp.length) : raw;
}
