/** Broad member feature updates are for active club members, never visitors or body management. */
export function receivesMemberFeatureUpdate(member: { status?: string | null; role?: string | null; user_id?: string | null }, tenantType?: string | null): boolean {
  return !!member.user_id && member.status === "active" && member.role !== "visitor" && tenantType !== "association";
}
/** Clubs a member update is narrowed to; null means every club. */
export function memberUpdateClubIds(ids: unknown): string[] | null {
  const list = Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
  return list.length ? [...new Set(list)] : null;
}
