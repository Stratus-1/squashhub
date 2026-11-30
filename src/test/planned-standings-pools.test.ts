import { describe, expect, it } from "vitest";
import { plannedStandingsPools } from "@/lib/tournaments/planned-standings-pools";

const entries = Array.from({ length: 17 }, (_, i) => ({ id: `entry-${i}`, club_member_id: `a${i}`, partner_member_id: `b${i}`, group_number: 1 }));
const saved = [entries.slice(0, 8), entries.slice(8)].map(pool => pool.map(e => `${e.partner_member_id}+${e.club_member_id}`));
describe("saved pre-draw standings pools", () => {
  it("keeps the approved Open 8/9 split, including provisional pairs, instead of 10/7", () => {
    const result = plannedStandingsPools([...entries].reverse(), 1, true, saved, 2, false);
    expect([...result?.pools.values() ?? []].filter(p => p === 1)).toHaveLength(8);
    expect([...result?.pools.values() ?? []].filter(p => p === 2)).toHaveLength(9);
    expect([...entries].reverse().sort((a,b) => (result?.orderOf(a) ?? 0) - (result?.orderOf(b) ?? 0)).map(e => e.id)).toEqual(entries.map(e => e.id));
  });
  it("does not override generated pool games", () => {
    expect(plannedStandingsPools(entries, 1, true, saved, 2, true)).toBeNull();
  });
  it("does not assign an unrelated partner or category to a saved pair", () => {
    const wrong = [{ ...entries[0], partner_member_id: "other" }, { ...entries[1], group_number: 2 }];
    expect(plannedStandingsPools(wrong, 1, true, saved, 2, false)?.pools.size).toBe(0);
  });
});