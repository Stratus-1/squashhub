export interface MemberNumberSettings {
  plain: boolean;
  prefix?: string | null;
  length?: number | null;
  start?: number | null;
}

/**
 * Mirror the database allocation rule for the admin's manual Allocate action.
 * Plain series include numeric suffixes on older imported numbers (DSC14631),
 * but never retain that old prefix on the newly allocated number.
 */
export function nextAllocatedMemberNumber(
  settings: MemberNumberSettings,
  existingNumbers: Array<string | null | undefined>,
): string {
  const prefix = settings.plain ? "" : settings.prefix || "";
  const length = settings.length || 4;
  const start = settings.start || 1;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = settings.plain
    ? /^[A-Za-z]*-?(\d{1,9})$/
    : new RegExp(`^${escapedPrefix}(\\d+)$`);

  let highest = start - 1;
  for (const value of existingNumbers) {
    const match = (value || "").match(pattern);
    if (!match) continue;
    const numeric = Number.parseInt(match[1], 10);
    if (Number.isSafeInteger(numeric) && numeric > highest) highest = numeric;
  }

  const next = String(highest + 1);
  return `${prefix}${next.padStart(Math.max(length, next.length), "0")}`;
}
