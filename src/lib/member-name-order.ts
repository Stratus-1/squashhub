type NamedMember = { name?: string | null; profiles?: { name?: string | null } | null };

/** Presentation-only ordering; never reorder the shared roster or saved ranks. */
export function compareMemberNames(a: NamedMember, b: NamedMember): number {
  const name = (member: NamedMember) => (member.name || member.profiles?.name || "").trim();
  return name(a).localeCompare(name(b), "en-ZA", { sensitivity: "base" });
}