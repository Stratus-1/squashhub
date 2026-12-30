import { describe, expect, it } from "vitest";
import { preDrawEntryOrder } from "@/lib/tournaments/pre-draw-entry-order";

const entries = [
  { group_number: 1, club_member_id: "b", order_index: 0 },
  { group_number: 1, club_member_id: "a", order_index: 9500 },
  { group_number: 1, club_member_id: "c", order_index: 9500 },
];
const answers = { categories: ["Mens A"], seedOrder: { "Mens A": ["a", "b"] } };
describe("pre-draw Log ranking", () => {
  it("follows saved picked-player positions, putting unranked entrants afterwards without mutating entries", () => {
    const result = preDrawEntryOrder(entries, answers, []).sort((a, b) => a.order_index - b.order_index);
    expect(result.map((e) => e.club_member_id)).toEqual(["a", "b", "c"]);
    expect(entries[1].order_index).toBe(9500);
  });
  it("leaves generated categories unchanged, even after setup rankings are edited", () => {
    expect(preDrawEntryOrder(entries, answers, [{ group_number: 1 }])).toEqual(entries);
  });
  it("uses stable unit keys and the earlier ranked doubles partner without borrowing another category's rank", () => {
    const result = preDrawEntryOrder([{ group_number: 1, club_member_id: "b", partner_member_id: "a", order_index: 9000 }, { group_number: 2, club_member_id: "a", order_index: 7 }], { ...answers, originalStructure: { _unit_keys: ["old"] }, seedOrder: { old: ["a", "b"] } }, []);
    expect(result[0].order_index).toBe(0);
    expect(result[1].order_index).toBe(7);
    expect(result[1].setupRanked).toBeUndefined();
  });
  it("keeps legacy tournaments without saved picked-player ranks unchanged", () => {
    expect(preDrawEntryOrder(entries, null, [])).toEqual(entries);
  });
});