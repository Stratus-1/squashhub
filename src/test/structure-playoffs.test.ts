import { describe, it, expect } from "vitest";
import { plannedPlayoffsByUnit, syncPlayoffStages, noPlayoffStep, skipStep } from "@/lib/smart-builder/structure-playoffs";

const st = (id: string, name: string, unit = "", phase = "playoff") => ({ id, name, unit, phase, date: "2026-11-14" });
const make = (name: string, unit: string) => st("new-" + name + unit, name, unit);

describe("structure planned playoffs drive scheduling stages", () => {
  it("all three categories explicitly set to no play-offs remove stale quarterfinal, semifinal and final draft stages", () => {
    const none = plannedPlayoffsByUnit({ _unit_keys: ["Open", "Ladies", "Mixed"], league_playoffs: { "1": false, "2": false, "3": false }, league_planned_playoff_rounds: { "1": [], "2": [], "3": [] } });
    expect(none).toEqual({ Open: [], Ladies: [], Mixed: [] });
    if (!none) throw new Error("Explicit no-playoff decision missing");
    expect(syncPlayoffStages([st("r1", "Round 1", "", "main"), st("q", "Quarterfinal"), st("s", "Semifinal"), st("f", "Final")], none, make)).toEqual([st("r1", "Round 1", "", "main")]);
  });
  it("empty saved round selections are a decision, while an undecided legacy structure stays unchanged", () => {
    expect(plannedPlayoffsByUnit({ _unit_keys: ["Open"], league_planned_playoff_rounds: { "1": [] } })).toEqual({ Open: [] });
    expect(plannedPlayoffsByUnit({ _unit_keys: ["Open"], league_planned_playoff_rounds: {} })).toBeNull();
  });
  const planned = plannedPlayoffsByUnit({ _unit_keys: ["Mens A 2", "Ladies B"], league_planned_playoff_rounds: { "1": ["sf", "final"], "2": ["qf", "sf", "final"] } })!;
  it("quarterfinal only for ladies, semis and final shared", () => {
    const out = syncPlayoffStages([st("r1", "Round 1", "", "main"), st("q", "Quarterfinal"), st("s", "Semifinal"), st("f", "Final")], planned, make);
    const po = out.filter((s) => s.phase === "playoff");
    expect(po.map((s) => [s.id, s.name, s.unit])).toEqual([["q", "Quarterfinal", "Ladies B"], ["s", "Semifinal", ""], ["f", "Final", ""]]);
    expect(po[0].date).toBe("2026-11-14");
  });
  it("adds missing rounds automatically", () => {
    const out = syncPlayoffStages([], planned, make).map((s) => [s.name, s.unit]);
    expect(out).toEqual([["Quarterfinal", "Ladies B"], ["Semifinal", ""], ["Final", ""]]);
  });
  it("removes rounds nobody plays", () => {
    const p2 = plannedPlayoffsByUnit({ _unit_keys: ["A", "B"], league_planned_playoff_rounds: { "1": ["final"], "2": ["final"] } })!;
    expect(syncPlayoffStages([st("q", "Quarterfinals"), st("f", "Final")], p2, make).map((s) => s.id)).toEqual(["f"]);
  });
});

import { buildPlayoffChain } from "@/lib/smart-builder/playoff-chain";
describe("play-off continues from an existing knockout stage", () => {
  it("final after a two-game semifinal is played by the semifinal winners", () => {
    const sf: any = { id: "v-po1", order: 1, kind: "mapped", name: "Semifinal", discipline: "singles",
      mapping: { source: "stage_standings", sourceStageId: "v-main", pools: 2, poolSize: 4, units: [], matches: [{ a: "A1", b: "B2", round: 1, order: 1 }, { a: "B1", b: "A2", round: 1, order: 2 }] } };
    const r = buildPlayoffChain(sf, "v", [{ name: "Final", plan: { mode: "scheduled", date: "2026-11-14", trigger: "auto", pairing: "later" } as any }]);
    expect(r.reason).toBeNull();
    expect(r.stages[0].id).toBe("v-po2");
    expect(r.stages[0].mapping?.source).toBe("stage_winners");
    expect(r.stages[0].mapping?.matches.length).toBe(1);
  });
});

import { syncPlayoffStages as syncQ } from "@/lib/smart-builder/structure-playoffs";
describe("adding a quarterfinal keeps the saved pairing", () => {
  it("moves the semifinal's crossover to the new quarterfinal; later stages follow winners", () => {
    const st = [
      { id: "sf", name: "Semifinal", unit: "M", phase: "playoff", pairing: "crossover" },
      { id: "f", name: "Final", unit: "M", phase: "playoff", pairing: "winners" },
    ];
    const out = syncQ(st, { M: ["qf", "sf", "final"] }, (n, u) => ({ id: "qf", name: n, unit: u, phase: "playoff", pairing: "later" }));
    expect(Object.fromEntries(out.map((s) => [s.name, s.pairing]))).toEqual({ Quarterfinal: "crossover", Semifinal: "winners", Final: "winners" });
  });
  it("never invents a pairing when none was saved", () => {
    const out = syncQ([{ id: "sf", name: "Semifinal", unit: "M", phase: "playoff", pairing: "later" }], { M: ["qf", "sf"] }, (n, u) => ({ id: "qf", name: n, unit: u, phase: "playoff", pairing: "later" }));
    expect(out.map((s) => s.pairing)).toEqual(["later", "later"]);
  });
});

describe("Playoffs step when the structure has no play-off", () => {
  it("is greyed out only when every category decided on no play-off", () => {
    expect(noPlayoffStep({ Open: [], Ladies: [] })).toBe(true);
    expect(noPlayoffStep({ Open: [], Ladies: ["final"] })).toBe(false);
    expect(noPlayoffStep(null)).toBe(false); // no decision yet: the step stays available
  });
  it("Next and Back pass over the greyed-out step", () => {
    const steps = ["Fees", "Dates", "Courts", "Playoffs", "Summary"];
    expect(skipStep(steps, 2, 1, ["Playoffs"])).toBe(4);
    expect(skipStep(steps, 4, -1, ["Playoffs"])).toBe(2);
    expect(skipStep(steps, 2, 1, [])).toBe(3);
  });
});

import { structurePlayoffSummary } from "@/lib/smart-builder/structure-playoffs";
describe("structurePlayoffSummary (structure page is the source of truth)", () => {
  it("says No playoffs when the structure ticked none", () => {
    expect(structurePlayoffSummary([])).toBe("No playoffs");
    expect(structurePlayoffSummary(undefined, true)).toBe("No playoffs");
  });
  it("lists the ticked rounds in playing order, with the bottom half", () => {
    expect(structurePlayoffSummary(["final", "sf"])).toBe("Semifinals + Final");
    expect(structurePlayoffSummary(["qf", "sf", "final"], true)).toBe("Quarterfinals + Semifinals + Final · top and bottom half");
  });
});
