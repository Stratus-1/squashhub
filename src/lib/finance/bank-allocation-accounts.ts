import { STANDALONE_FALLBACK_ACCOUNT, type ClubGLAccount } from "@/hooks/use-club-gl-accounts";

export function bankAllocationOptions(
  standard: Record<string, { label: string; category: string }>,
  custom: ClubGLAccount[],
) {
  return [
    ...Object.entries(standard)
      .filter(([code]) => code !== "bank_current")
      .map(([code, meta]) => ({ code, label: meta.label, category: meta.category })),
    ...custom.filter((a) => a.is_active).map((a) => ({
      code: `custom:${a.id}`, label: a.name, category: a.category,
    })),
  ];
}

export function resolveBankAllocation(value: string, custom: ClubGLAccount[]) {
  if (!value.startsWith("custom:")) return { account: value, custom_account_id: null };
  const account = custom.find((a) => a.id === value.slice(7) && a.is_active);
  if (!account) throw new Error("The selected club account is no longer available. Please choose an account again.");
  return {
    account: account.base_account || STANDALONE_FALLBACK_ACCOUNT[account.category],
    custom_account_id: account.id,
  };
}