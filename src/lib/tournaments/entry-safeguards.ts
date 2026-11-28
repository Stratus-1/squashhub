import { RIVERSIDE_CLUB_ID } from "./swiss-riverside-aabb-charts";
import type { PairingState } from "./doubles";

export const ENTRY_SAFEGUARDS_FEATURE = "tournament_entry_safeguards";
export const ENTRY_SAFEGUARDS_START = "2026-11-28T17:45:00.000Z";

/** Prospective Riverside-only opt-in. Existing tournaments and missing settings stay legacy. */
export function entrySafeguardsEnabled(clubId: string | null | undefined, createdAt: string | null | undefined, flag: boolean): boolean {
  if (!flag || clubId !== RIVERSIDE_CLUB_ID || !createdAt) return false;
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && created >= Date.parse(ENTRY_SAFEGUARDS_START);
}

/** An unaccepted nomination, duplicate pair or incomplete category is not payment-ready. */
export function completeEntryPairs(
  state: Pick<PairingState, "family_mode" | "pairs" | "managed_pairs"> | null | undefined,
  groupNumbers: number[],
): boolean {
  if (!state) return false;
  const groups = [...new Set(groupNumbers)];
  if (groups.some((g) => !Number.isInteger(g) || g <= 0)) return false;
  const accepted = (status: string) => status === "awaiting_payment" || status === "confirmed";
  if (state.family_mode) {
    if (!groups.length) return false;
    return groups.every((g) => (state.managed_pairs || []).some((p) =>
      p.group_number === g && accepted(p.status) && !!p.member_a && !!p.member_b && p.member_a !== p.member_b));
  }
  return groups.every((g) => {
    const pairs = (state.pairs || []).filter((p) => p.group_number === g && accepted(p.status));
    return pairs.length === 1 && !!pairs[0]?.partner_member_id;
  });
}

export type EntryFinanceSnapshot = {
  outstanding_cents: number;
  account_due_cents: number;
  settled_cents: number;
};

/** Only an authoritative snapshot may override a legacy primary-fee label. */
export function openEntryFeeCents(snapshot: EntryFinanceSnapshot | null | undefined): number | undefined {
  if (!snapshot) return undefined;
  const value = Number(snapshot.outstanding_cents);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
}