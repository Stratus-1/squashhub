import { describe, expect, it } from "vitest";
import { buildSwissProgression } from "@/lib/tournaments/swiss-progression-view";
import { syncSwissRoundsToSpec } from "@/lib/smart-builder/sync-live-rounds";

const spec = { divisions: [
  { label: "Mens B · Singles", groupNumber: 3, stages: [{ order: 0, kind: "swiss", swissRounds: 3 }] },
  { label: "Ladies B · Singles", groupNumber: 7, stages: [{ order: 0, kind: "round_robin" }] },
] };

describe("Structure Swiss rounds reach the running tournament", () => {
  it("raising 3 to 4 updates the running tournament", () => {
    const r = syncSwissRoundsToSpec(spec, { stagePlans: { "Mens B": [{ kind: "swiss", rounds: 4 }] } } as any, { 3: 1 });
    expect(r.spec.divisions[0].stages[0].swissRounds).toBe(4);
    expect(r.changes).toEqual([{ label: "Mens B", from: 3, to: 4 }]);
  });
  it("cannot go below a round that already has games", () => {
    const r = syncSwissRoundsToSpec(spec, { stagePlans: { "Mens B": [{ kind: "swiss", rounds: 2 }] } } as any, { 3: 3 });
    expect(r.spec.divisions[0].stages[0].swissRounds).toBe(3);
    expect(r.blocked).toHaveLength(1);
  });
  it("leaves round-robin categories alone", () => {
    const r = syncSwissRoundsToSpec(spec, { stagePlans: { "Ladies B": [{ kind: "swiss", rounds: 4 }] } } as any);
    expect(r.changes).toEqual([]);
  });
});


describe("Structure identity and progression round columns", () => {
  it("uses the stable category key even when the division label was renamed", () => {
    const live = { divisions: [{ label: "Old Mens B · Singles", groupNumber: 1, stages: [{ id: "main", order: 0, kind: "swiss", swissRounds: 3 }] }] };
    const r = syncSwissRoundsToSpec(live, { originalStructure: { _unit_keys: ["Mens B"] }, stagePlans: { "Mens B": [{ id: "s1", kind: "swiss", rounds: 4, endAfterRound: 4 }] } });
    expect(r.spec.divisions[0].stages[0].swissRounds).toBe(4);
    const model = buildSwissProgression({ seedOrder: [], names: {}, matches: [], totalRounds: r.spec.divisions[0].stages[0].swissRounds });
    expect(model.rounds.map(r => r.round)).toEqual([1, 2, 3, 4]);
    expect(live.divisions[0].stages[0].swissRounds).toBe(3);
  });
});
