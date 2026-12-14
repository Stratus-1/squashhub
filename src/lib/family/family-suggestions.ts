/**
 * Suggested families for a club administrator to confirm. Read-only: nothing is linked from here.
 * A suggestion needs the same surname plus either a shared phone, email or address, or a membership
 * type that belongs to the main member's package (e.g. Dual Second next to Dual Principle).
 */
export type FamilyRelationship = "spouse" | "child" | "other";

export interface SuggestMember {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  fee_category_id?: string | null;
}

export interface SuggestCategory {
  id: string;
  family_role?: string | null;
  family_additional_category_id?: string | null;
  family_spouse_category_id?: string | null;
  family_child_category_id?: string | null;
  family_next_child_category_id?: string | null;
  family_other_category_id?: string | null;
}

export interface FamilySuggestion {
  primaryId: string;
  members: { id: string; relationship: FamilyRelationship; reason: string }[];
}

const surname = (name: string) => (name || "").trim().split(/\s+/).pop()?.toLowerCase() ?? "";
const phoneKey = (p?: string | null) => { const d = (p || "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };
const textKey = (t?: string | null) => (t || "").trim().toLowerCase().replace(/\s+/g, " ");

/** How someone on a given membership type is related within this package, when the type says so. */
export function relationshipForCategory(pkg: SuggestCategory, categoryId?: string | null): FamilyRelationship | null {
  if (!categoryId) return null;
  if (categoryId === pkg.family_spouse_category_id) return "spouse";
  if (categoryId === pkg.family_child_category_id || categoryId === pkg.family_next_child_category_id) return "child";
  if (categoryId === pkg.family_other_category_id) return "other";
  if (categoryId === pkg.family_additional_category_id) return "other";
  return null;
}

/** Every unlinked package member needs review, even when no safe pairing can be suggested. */
export function unlinkedPackageMembers(members: SuggestMember[], categories: SuggestCategory[], linkedIds: Set<string>): SuggestMember[] {
  const packages = categories.filter((c) => c.family_role === "primary");
  return members.filter((m) => !linkedIds.has(m.id) && packages.some((p) =>
    m.fee_category_id === p.id || relationshipForCategory(p, m.fee_category_id) !== null));
}

export function suggestFamilies(members: SuggestMember[], categories: SuggestCategory[], linkedIds: Set<string>): FamilySuggestion[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const isPackage = (m: SuggestMember) => catById.get(m.fee_category_id || "")?.family_role === "primary";
  const primaries = members.filter(isPackage);
  const candidates = members.filter((m) => !isPackage(m) && !linkedIds.has(m.id));
  const best = new Map<string, { primaryId: string; score: number; relationship: FamilyRelationship; reason: string; tie: boolean }>();

  for (const p of primaries) {
    const pkg = catById.get(p.fee_category_id || "")!;
    const sn = surname(p.name);
    if (!sn) continue;
    for (const c of candidates) {
      if (surname(c.name) !== sn) continue;
      const shared: string[] = [];
      if (phoneKey(p.phone) && phoneKey(p.phone) === phoneKey(c.phone)) shared.push("phone");
      if (textKey(p.email) && textKey(p.email) === textKey(c.email)) shared.push("email");
      if (textKey(p.address) && textKey(p.address) === textKey(c.address)) shared.push("address");
      const byType = relationshipForCategory(pkg, c.fee_category_id);
      if (!shared.length && !byType) continue;
      const score = shared.length * 2 + (byType ? 1 : 0);
      const reason = shared.length
        ? `Same surname and ${shared.join(", ")}${byType ? ", matching membership type" : ""}`
        : "Same surname and matching membership type";
      const prev = best.get(c.id);
      if (!prev || score > prev.score) best.set(c.id, { primaryId: p.id, score, relationship: byType ?? "other", reason, tie: false });
      else if (score === prev.score && prev.primaryId !== p.id) prev.tie = true;
    }
  }

  const out = new Map<string, FamilySuggestion>();
  for (const [id, b] of best) {
    if (b.tie) continue; // could belong to more than one family: leave it for the administrator
    if (!out.has(b.primaryId)) out.set(b.primaryId, { primaryId: b.primaryId, members: [] });
    out.get(b.primaryId)!.members.push({ id, relationship: b.relationship, reason: b.reason });
  }
  const order = new Map(members.map((m, i) => [m.id, i]));
  return [...out.values()].sort((a, b) => (order.get(a.primaryId) ?? 0) - (order.get(b.primaryId) ?? 0));
}
