/** Category classification never grants door access or administrative permissions. */
export function hasPlayingMembership(member?: { is_non_playing?: boolean; role?: string | null } | null): boolean {
  return member?.role !== "staff" && member?.is_non_playing !== true;
}

/** Basic work access is effective only after club approval; never full administration. */
export function staffBasePermissions(member?: { role?: string; status?: string; is_pending_approval?: boolean } | null): string[] {
  return member?.role === "staff" && member.status === "active" && member.is_pending_approval === false ? ["ops_booking"] : [];
}

export function clubRegistrationType(
  choice: string,
  association: boolean,
  membershipKind: "full" | "temporary" = "full",
): "staff" | "club_member" | "association_member" | "temporary" {
  if (choice === "staff") return "staff";
  if (association) return "association_member";
  return membershipKind === "temporary" ? "temporary" : "club_member";
}
