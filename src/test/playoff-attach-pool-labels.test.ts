import { describe, it, expect } from "vitest";
import { attachPlannedPlayoffs } from "@/lib/smart-builder/step-draw";
import { placeholderDates } from "@/lib/smart-builder/attach-timeline-playoffs";

/**
 * The Riverside rehearsal's real shape: a multi-pool division whose `poolLabels` are plain pool names
 * ("Pool 1"…), a category format that lives only in `formatOverrides`, and play-off rounds planned for
 * "All categories" (unit ""). The attach must find the category's format, not the pool name's.
 */
const plan = {
  format: { kind: null },
  formatOverrides: { Mens: { kind: "pools", pools: 4 }, Ladies: { kind: "pools", pools: 2 } },
  playoff: { choice: "playoffs", rounds: 2, pairing: "later", qualification: "later" },
  stages: [
    { id: "r1", phase: "main", mode: "scheduled", date: "2026-12-01", name: "Round 1" },
    { id: "qf", phase: "playoff", unit: "", mode: "scheduled", date: "2026-12-05", from: "09:00", to: "11:00", name: "Quarterfinal", pairing: "seeded", courtIds: [20] },
    { id: "sf", phase: "playoff", unit: "", mode: "scheduled", date: "2026-12-05", from: "11:00", to: "13:00", name: "Semifinal", pairing: "winners", courtIds: [20] },
    { id: "f", phase: "playoff", unit: "", mode: "scheduled", date: "2026-12-05", from: "14:00", to: "16:00", name: "Final", pairing: "winners", courtIds: [20] },
  ],
};

const poolsStage = (pools: number, per: number) => ({
  id: "v1-main", order: 0, kind: "pools", name: "Pools", pools, poolSize: per,
  poolMembers: Array.from({ length: pools }, () => Array.from({ length: per }, (_, i) => `m${i}`)),
  schedule: { rule: "fixed", dates: ["2026-12-01"] },
});
const deferred = ["Quarterfinal", "Semifinal", "Final"].map((name, i) => ({
  stageKey: `v1-po${i + 1}`, name, plannedDate: null,
  plan: { pairing: "later", mode: "scheduled", date: null, deadline: null, from: null, to: null, courtIds: [], trigger: null },
}));
const spec = {
  version: 1, architecture: "structured", name: "t",
  divisions: [
    { divisionId: "g1", label: "Mens · Doubles", poolLabels: ["Pool 1", "Pool 2", "Pool 3", "Pool 4"], stages: [poolsStage(4, 4)], deferredStages: deferred },
    { divisionId: "g2", label: "Ladies · Doubles", poolLabels: ["Pool 1", "Pool 2"], stages: [poolsStage(2, 4)], deferredStages: deferred },
  ],
} as any;

describe("planned play-offs attach to a multi-pool division", () => {
  it("turns the planned rounds into real mapped stages instead of leaving them deferred", () => {
    const next = attachPlannedPlayoffs(spec, plan, { explicitOnly: true })!;
    expect(next).not.toBeNull();
    for (const d of next.divisions as any[]) {
      expect(d.stages.map((s: any) => s.name)).toEqual(["Pools", "Quarterfinal", "Semifinal", "Final"]);
      expect(d.deferredStages ?? []).toEqual([]);
      const [qf, sf, f] = d.stages.slice(1);
      expect([qf.kind, sf.kind, f.kind]).toEqual(["mapped", "mapped", "mapped"]);
      expect([qf.mapping.matches.length, sf.mapping.matches.length, f.mapping.matches.length]).toEqual([4, 2, 1]);
      // QF comes from the pools' finishing positions; every later round from the previous round's winners.
      expect(qf.mapping.source).not.toBe("stage_winners");
      expect([sf.mapping.source, f.mapping.source]).toEqual(["stage_winners", "stage_winners"]);
      expect(sf.mapping.sourceStageId).toBe(qf.id);
      expect(f.mapping.sourceStageId).toBe(sf.id);
    }
    // The rounds keep the organiser's date, window and courts so the fixture list can show them.
    const qf = (next.divisions as any[])[0].stages[1];
    expect(qf.schedule).toMatchObject({ rule: "fixed", date: "2026-12-05", timeFrom: "09:00", timeTo: "11:00", courtIds: [20] });
  });

  it("is idempotent: a repeated save changes nothing", () => {
    const next = attachPlannedPlayoffs(spec, plan, { explicitOnly: true })!;
    expect(attachPlannedPlayoffs(next, plan, { explicitOnly: true })).toBeNull();
  });

  it("gives each placeholder fixture its round's setup date, whatever its listed name is", () => {
    // The fixture list labels games "Quarterfinal 1..4"; the setup row is simply "Quarterfinal".
    expect(placeholderDates(plan, "Mens · Doubles", "Quarterfinal 1")).toEqual({ scheduled_date: "2026-12-05" });
    expect(placeholderDates(plan, "Mens · Doubles", "Semifinal 2")).toEqual({ scheduled_date: "2026-12-05" });
    expect(placeholderDates(plan, "Ladies · Doubles", "Final")).toEqual({ scheduled_date: "2026-12-05" });
    expect(placeholderDates(plan, "Mens · Doubles", "3rd place")).toEqual({ scheduled_date: "2026-12-05" });
  });
});
