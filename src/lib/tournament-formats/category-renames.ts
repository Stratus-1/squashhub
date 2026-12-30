/**
 * Category renames live in the tournament's setup answers (`categoryLabels`, keyed by the stable unit key);
 * the stored `group_labels` keep the original key ("Mens A 2 · Singles"). The `club_champs` view has no setup
 * answers, so every screen that loads tournaments from it attaches this slim copy and `getGroupLabel` /
 * `shownGroupLabel` then show the organiser's current name. Read-only; fails soft (rows returned unchanged).
 */
import { fromExt } from "@/lib/supabase-ext";
import type { CategoryRenames } from "./group-labels";

export async function attachCategoryRenames<T extends { id?: string | null }>(rows: T[] | null | undefined): Promise<T[]> {
  const list = (rows ?? []).filter(Boolean) as T[];
  const ids = [...new Set(list.map((r) => r.id).filter((x): x is string => !!x))];
  if (!ids.length) return list;
  try {
    const { data, error } = await fromExt("tournaments")
      .select("id, labels:beta_lifecycle->answers->categoryLabels, keys:beta_lifecycle->answers->originalStructure->_unit_keys")
      .in("id", ids);
    if (error || !data) return list;
    const by = new Map<string, CategoryRenames>();
    for (const t of data as any[]) {
      if (t.labels && typeof t.labels === "object" && Array.isArray(t.keys) && Object.keys(t.labels).length) by.set(t.id, { keys: t.keys, labels: t.labels });
    }
    return list.map((r) => (r.id && by.has(r.id) ? { ...r, category_renames: by.get(r.id) } : r));
  } catch { return list; }
}
