/** Financial viewing never implies authority to change the club's books. */
export const FINANCIAL_PERMISSION_SLUGS = ["finance", "fees"] as const;

export function isChairmanRole(roleName?: string | null): boolean {
  return ["chairman", "vice chairman", "vice-chairman", "vice chair"].includes(roleName?.trim().toLowerCase() ?? "");
}

export function chairmanMayChangeFinance(isChairman: boolean, isPlatformAdmin: boolean): boolean {
  return isPlatformAdmin || !isChairman;
}

export function chairmanCapabilityAllowed(capability: string): boolean {
  if (!capability.startsWith("fin.")) return true;
  return ["fin.overview.view", "fin.bank.view", "fin.reports.view"].includes(capability);
}

/**
 * Fee categories are club setup, not a financial transaction: the chairman may
 * add, edit, activate and delete them even though financial writes stay locked.
 */
export function chairmanMayEditFeeCategories(isChairman: boolean, canChangeFinance: boolean): boolean {
  return canChangeFinance || isChairman;
}
/** True when one of the login's own member records is the club's Chairman or Vice Chairman. */
/** Changes whenever the Chairman or Vice Chairman changes, so member permissions reload. */
export function chairOfficeRevision(
  offices: { chairman_member_id?: string | null; vice_chairman_member_id?: string | null } | null | undefined,
): string {
  return [offices?.chairman_member_id || "", offices?.vice_chairman_member_id || ""].join(":");
}

export function holdsChairOffice(
  ownMemberIds: string[],
  offices: { chairman_member_id?: string | null; vice_chairman_member_id?: string | null } | null | undefined,
): boolean {
  if (!offices) return false;
  const chairs = [offices.chairman_member_id, offices.vice_chairman_member_id].filter(Boolean) as string[];
  return ownMemberIds.some((id) => chairs.includes(id));
}
