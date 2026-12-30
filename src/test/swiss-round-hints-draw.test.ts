import { describe, expect, it } from "vitest";
import { nextSwissRound, swissFirstRound, type SpecDivision } from "@/lib/tournaments/engine-service";
import { hintedPairProposals, type PoolStanding } from "@/lib/swiss-pairing";
import { loadEntrants, type Db } from "@/lib/tournaments/structured-persist";
import type { FixtureRow } from "@/lib/tournaments/contract";

const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const stage = (swissRounds: number) => ({ id: "sw", order: 0, kind: "swiss", name: "Swiss rounds", swissRounds }) as any;
const division = (ids: string[], swissRounds: number, roundHints?: any) =>
  ({ divisionId: "d1", label: "Men's A", unit: "players", entrants: ids.map((id) => ({ id })), stages: [stage(swissRounds)], ...(roundHints ? { roundHints } : {}) }) as SpecDivision;

const key = (a: string, b: string | null) => (a < (b ?? "") ? `${a}|${b}` : `${b}|${a}`);
const pairsOf = (fx: Array<{ a: string | null; b: string | null }>) => fx.filter((f) => f.a && f.b).map((f) => key(f.a as string, f.b));
const partOf = (id: string, size: number) => Math.floor((Number(id.slice(1)) - 1) / size);

describe("Swiss draw follows the organiser's round hints", () => {
  it("Round 1 pairs everyone ten places apart when the hint says 1 v 11", () => {
    const ids = players(20);
    const fx = swissFirstRound("t", division(ids, 3, { 1: { kind: "pairs", pairs: [[1, 11]] } }), stage(3));
    expect(fx).toHaveLength(10);
    expect(fx.every((f) => Math.abs(Number(String(f.a).slice(1)) - Number(String(f.b).slice(1))) === 10)).toBe(true);
  });

  it("Round 1 keeps the standard top-plays-bottom draw with no hint", () => {
    const ids = players(20);
    const fx = swissFirstRound("t", division(ids, 3), stage(3));
    expect(pairsOf(fx)).toContain(key("p1", "p20"));
    expect(pairsOf(fx)).toContain(key("p10", "p11"));
  });

  it("Round 1 divides 20 players into 4 parts that never mix", () => {
    const ids = players(20);
    const fx = swissFirstRound("t", division(ids, 3, { 1: { kind: "groups", parts: 4 } }), stage(3));
    expect(fx.filter((f) => f.a && f.b)).toHaveLength(8);
    expect(fx.filter((f) => f.a && !f.b)).toHaveLength(4);
    for (const f of fx.filter((x) => x.a && x.b)) expect(partOf(f.a as string, 5)).toBe(partOf(f.b as string, 5));
  });

  it("an example that does not fit the field leaves the standard Round 1 in place", () => {
    const ids = players(20);
    const fx = swissFirstRound("t", division(ids, 3, { 1: { kind: "pairs", pairs: [[1, 25]] } }), stage(3));
    expect(pairsOf(fx)).toContain(key("p1", "p20"));
  });

  it("Round 2 follows the hint mapped onto the standings going into it", () => {
    const ids = players(8);
    // Standard Round 1 (1 v 8 …), all higher seeds winning, so the standings are the seeding again.
    const r1 = swissFirstRound("t", division(ids, 3), stage(3));
    const rows: FixtureRow[] = r1.map((f) => ({ ...f, status: "completed", winner: f.a }) as FixtureRow);
    const hints = { 2: { kind: "pairs", pairs: [[1, 5]] } };
    const next = nextSwissRound("t", division(ids, 3, hints), "sw", rows);
    expect(pairsOf(next).sort()).toEqual([key("p1", "p5"), key("p2", "p6"), key("p3", "p7"), key("p4", "p8")].sort());
  });

  it("a Round 2 hint that would repeat an opponent is not used", () => {
    const ids = players(8);
    const rows: FixtureRow[] = [
      ["p1", "p3"], ["p2", "p4"], ["p5", "p7"], ["p6", "p8"],
    ].map(([a, b], i) => ({ id: `m${i}`, divisionId: "d1", stageId: "sw", stageKind: "swiss", round: 1, a, b, status: "completed", winner: a }) as FixtureRow);
    // The standings put p1,p2,p5,p6,p3,p4,p7,p8 in that order, so "1 v 5" reproduces every Round 1 pairing.
    const next = nextSwissRound("t", division(ids, 3, { 2: { kind: "pairs", pairs: [[1, 5]] } }), "sw", rows);
    expect(pairsOf(next)).not.toContain(key("p1", "p3"));
    expect(next).toHaveLength(4);
  });

  it("parts fixed from the seeding stay the same part in every round", () => {
    const ids = players(20);
    const hints = { 1: { kind: "groups", parts: 4 }, 2: { kind: "groups", parts: 4 } };
    const r1 = swissFirstRound("t", division(ids, 3, hints), stage(3));
    const rows: FixtureRow[] = r1.map((f) => ({ ...f, status: "completed", winner: f.a ?? f.b }) as FixtureRow);
    const next = nextSwissRound("t", division(ids, 3, hints), "sw", rows);
    expect(next.length).toBeGreaterThan(0);
    for (const f of next.filter((x) => x.a && x.b)) expect(partOf(f.a as string, 5)).toBe(partOf(f.b as string, 5));
  });
});

describe("the saved hint book reaches the generator", () => {
  const ids = players(20);
  const rawSpec = { version: 1, architecture: "structured", name: "X", divisions: [{ divisionId: "d1", label: "Men's A", unit: "players", entrants: [], stages: [stage(3)] }] } as any;
  const db = (betaLifecycle: unknown): Db => ({
    async insert() { return []; },
    async select(table) {
      if (table === "tournaments") return [{ id: "t", builder_architecture: "structured", beta_lifecycle: betaLifecycle }];
      if (table === "club_champs_entries") return ids.map((id, i) => ({ club_member_id: id, group_number: 1, order_index: i }));
      return [];
    },
    async update() {},
  });

  it("attaches the category's hints from beta_lifecycle", async () => {
    const loaded = await loadEntrants(db({ round_hints: { 1: { 1: { kind: "pairs", pairs: [[1, 11]] } } } }), "t", rawSpec);
    expect(loaded.divisions[0].roundHints).toEqual({ 1: { kind: "pairs", pairs: [[1, 11]] } });
    expect(loaded.divisions[0].entrants).toHaveLength(20);
  });

  it("leaves the division alone when no hint was saved", async () => {
    const loaded = await loadEntrants(db({}), "t", rawSpec);
    expect(loaded.divisions[0].roundHints).toBeUndefined();
  });
});

describe("the live Swiss pool pairing follows the saved hint", () => {
  const standing = (entityId: string, opponents: string[] = []): PoolStanding =>
    ({ entityId, memberId: entityId, partnerId: null, played: 0, won: 0, lost: 0, points: 0, gameDiff: 0, opponents: new Set(opponents) });

  it("pairs the pool by the hint's positions", () => {
    const st = players(8).map((id) => standing(id));
    expect(hintedPairProposals(st, 1, { 1: { kind: "pairs", pairs: [[1, 5]] } }, 3)).toEqual([
      { entityA: "p1", entityB: "p5" }, { entityA: "p2", entityB: "p6" }, { entityA: "p3", entityB: "p7" }, { entityA: "p4", entityB: "p8" },
    ]);
  });

  it("gives the leftover player a bye", () => {
    const st = players(7).map((id) => standing(id));
    expect(hintedPairProposals(st, 1, { 1: { kind: "pairs", pairs: [[1, 2]] } }, 3)).toEqual([
      { entityA: "p1", entityB: "p2" }, { entityA: "p3", entityB: "p4" }, { entityA: "p5", entityB: "p6" },
      { entityA: "p7", entityB: "p7", bye: true },
    ]);
  });

  it("steps aside for the score-based pairing when the hint would repeat an opponent", () => {
    const st = players(8).map((id) => standing(id, id === "p1" ? ["p5"] : id === "p5" ? ["p1"] : []));
    expect(hintedPairProposals(st, 2, { 2: { kind: "pairs", pairs: [[1, 5]] } }, 3)).toBeNull();
  });

  it("steps aside when the pool has no hint for this round", () => {
    const st = players(8).map((id) => standing(id));
    expect(hintedPairProposals(st, 2, {}, 3)).toBeNull();
    expect(hintedPairProposals(st, 2, { 1: { kind: "pairs", pairs: [[1, 5]] } }, 3)).toBeNull();
  });
});
