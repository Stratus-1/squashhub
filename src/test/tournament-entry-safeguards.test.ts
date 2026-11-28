import { describe, expect, it } from "vitest";
import { completeEntryPairs, entrySafeguardsEnabled, openEntryFeeCents } from "@/lib/tournaments/entry-safeguards";
import { RIVERSIDE_CLUB_ID } from "@/lib/tournaments/swiss-riverside-aabb-charts";
import type { PairingState } from "@/lib/tournaments/doubles";

const pair = (group_number: number, status: string, partner_member_id = "partner") =>
  ({ id: `pair-${group_number}`, group_number, status, partner_member_id } as PairingState["pairs"][number]);
const familyPair = (group_number: number) =>
  ({ id: `family-${group_number}`, group_number, status: "awaiting_payment", member_a: "a", member_b: "b" } as PairingState["managed_pairs"][number]);
const state = (pairs: PairingState["pairs"] = []) => ({ family_mode: false, pairs, managed_pairs: [] });

describe("prospective tournament entry safeguard pilot", () => {
  it("requires Riverside, explicit opt-in and a new tournament", () => {
    expect(entrySafeguardsEnabled(RIVERSIDE_CLUB_ID, "2026-11-28T18:00:00Z", true)).toBe(true);
    expect(entrySafeguardsEnabled("uitsig", "2026-11-28T18:00:00Z", true)).toBe(false);
    expect(entrySafeguardsEnabled(RIVERSIDE_CLUB_ID, "2026-11-28T18:00:00Z", false)).toBe(false);
    expect(entrySafeguardsEnabled(RIVERSIDE_CLUB_ID, "2026-11-27T18:00:00Z", true)).toBe(false);
    expect(entrySafeguardsEnabled(RIVERSIDE_CLUB_ID, "invalid", true)).toBe(false);
  });
  it("a pending nomination is not an accepted doubles pair", () => {
    expect(completeEntryPairs(state([pair(1, "pending")]), [1])).toBe(false);
    expect(completeEntryPairs(state([pair(1, "awaiting_payment")]), [1])).toBe(true);
  });
  it("requires every entered doubles category", () => {
    expect(completeEntryPairs(state([pair(1, "confirmed")]), [1, 3])).toBe(false);
    expect(completeEntryPairs(state([pair(1, "confirmed"), pair(3, "awaiting_payment", "other")]), [1, 3])).toBe(true);
  });
  it("family readiness also requires a valid pair in each category", () => {
    const family = { family_mode: true, pairs: [], managed_pairs: [familyPair(1)] };
    expect(completeEntryPairs(family, [1, 3])).toBe(false);
    expect(completeEntryPairs({ ...family, managed_pairs: [familyPair(1), familyPair(3)] }, [1, 3])).toBe(true);
    expect(completeEntryPairs({ ...family, managed_pairs: [{ ...familyPair(1), member_b: "a" }] }, [1])).toBe(false);
  });
  it("rejects duplicate active pairs, missing partner identities and failed loads", () => {
    expect(completeEntryPairs(state([pair(1, "confirmed"), pair(1, "confirmed", "second")]), [1])).toBe(false);
    expect(completeEntryPairs(state([pair(1, "confirmed", "")]), [1])).toBe(false);
    expect(completeEntryPairs(null, [1])).toBe(false);
    expect(completeEntryPairs(state(), [])).toBe(true);
  });
  it("retains Freddy's authoritative R100 extra fee despite a paid primary fee", () => {
    expect(openEntryFeeCents({ outstanding_cents: 10000, account_due_cents: 10000, settled_cents: 21000 })).toBe(10000);
    expect(openEntryFeeCents(undefined)).toBeUndefined();
    expect(openEntryFeeCents({ outstanding_cents: -100, account_due_cents: 0, settled_cents: 0 })).toBeUndefined();
  });
});