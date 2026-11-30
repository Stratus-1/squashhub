import { describe, expect, it } from "vitest";
import { pickPoolPreview } from "@/lib/smart-builder/pick-pool-preview";

const pairs: Array<[string, string]> = Array.from({ length: 24 }, (_, i) => [`a${i + 1}`, `b${i + 1}`]);
const input = { ids: pairs.flat(), pairs, registrations: [], group: 1, groups: 1, doubles: true, pools: 6, seeding: "ranking", scope: "club", points: new Map(pairs.flatMap(([a, b], i) => [[a, 24 - i], [b, 24 - i]] as Array<[string, number]>)), ladder: new Map(pairs.flatMap(([a, b], i) => [[a, i], [b, i]] as Array<[string, number]>)), mode: "snake" as const };

describe("picked doubles pool preview", () => {
  it("keeps six Ladies pairs together in one pool and preserves their saved order", () => {
    const six = pairs.slice(0, 6);
    const result = pickPoolPreview({ ...input, ids: six.flat(), pairs: six, group: 2, groups: 3, pools: 1, seeding: "entry_order", order: six.flat(), points: new Map(), ladder: new Map() });
    expect(result.issue).toBeNull();
    expect(result.pools.map(pool => pool.map(u => [u.member, u.partner]))).toEqual([six]);
    expect(result.waiting).toEqual([]);
  });
  it("places 24 ranked pairs into six four-pair pools by snake, never individual ladder", () => {
    const result = pickPoolPreview(input);
    expect(result.issue).toBeNull();
    expect(result.pools.map((p) => p.map((u) => Number(u.member.slice(1))))).toEqual([
      [1, 12, 13, 24], [2, 11, 14, 23], [3, 10, 15, 22],
      [4, 9, 16, 21], [5, 8, 17, 20], [6, 7, 18, 19],
    ]);
  });
  it("keeps all 48 players in their original pairs exactly once", () => {
    const units = pickPoolPreview(input).pools.flat();
    expect(units.map((u) => [u.member, u.partner]).sort()).toEqual([...pairs].sort());
    expect(new Set(units.flatMap((u) => [u.member, u.partner])).size).toBe(48);
  });
  it("never invents partners: players without a pair wait outside the pools", () => {
    const result = pickPoolPreview({ ...input, pairs: [] });
    expect(result.pools.map((p) => p.length)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(result.waiting).toHaveLength(48);
  });
  it("places complete pairs and lists only the unpaired players as waiting (No Frills Ladies/Mixed)", () => {
    const ids = ["zelda", "lisa", "michelle"];
    const result = pickPoolPreview({ ...input, ids, pairs: [["lisa", "zelda"]], pools: 2, seeding: "entry_order", points: new Map(), ladder: new Map() });
    expect(result.issue).toBeNull();
    expect(result.pools.flat().map((u) => [u.member, u.partner].sort())).toEqual([["lisa", "zelda"]]);
    expect(result.waiting).toEqual(["michelle"]);
  });
  it("does not substitute ladder when club rankings are missing", () => {
    expect(pickPoolPreview({ ...input, points: new Map() }).issue).toMatch(/ranking points/);
  });
});