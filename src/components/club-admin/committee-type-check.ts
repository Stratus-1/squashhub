/** Members on the Club Committee membership type who hold no office on the Office bearers screen. */
export interface CommitteeCheckMember {
  id: string;
  name?: string | null;
  status?: string | null;
  fee_category?: { name?: string | null } | null;
}

export const isCommitteeType = (name?: string | null) => (name || "").toLowerCase().includes("committee");

export function committeeTypeOutsiders<T extends CommitteeCheckMember>(
  members: T[],
  officeBearerIds: Array<string | null | undefined>,
): T[] {
  const bearers = new Set(officeBearerIds.filter(Boolean) as string[]);
  return members
    .filter((m) => isCommitteeType(m.fee_category?.name) && m.status !== "resigned" && !bearers.has(m.id))
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}
