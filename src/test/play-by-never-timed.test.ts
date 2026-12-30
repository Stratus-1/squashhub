import { describe, it, expect } from "vitest";
import { isPlayByRound, stageGroups, stageRound } from "@/lib/smart-builder/stage-units";
import { timedOwnGames } from "@/lib/tournaments/formal-stage-schedule";
import { applySetupSessions } from "@/lib/smart-builder/session-slots";
import { getGroupLabel, shownGroupLabel } from "@/lib/tournament-formats/group-labels";

// CSIR 2027 Club Champs shape: Mens A / Mens B play by a date; Beginners Run has fixed evenings.
const answers = {
  categories: ["Mens A 2", "Mens B", "Beginners Run"],
  categoryLabels: { "Mens A 2": "Mens A" },
  originalStructure: { _unit_keys: ["Mens A 2", "Mens B", "Beginners Run"], group_durations: { "1": 30, "2": 30, "3": 30 } },
  stages: [
    { id: "a1", name: "Round 1", unit: "Mens A 2", phase: "main", mode: "play_by", deadline: "2027-01-16" },
    { id: "b1", name: "Round 1", unit: "Mens B", phase: "main", mode: "play_by", deadline: "2027-01-16" },
    { id: "a2", name: "Round 2", unit: "Mens A 2", phase: "main", mode: "play_by", deadline: "2027-01-23" },
    { id: "b2", name: "Round 2", unit: "Mens B", phase: "main", mode: "play_by", deadline: "2027-01-23" },
    { id: "qf", name: "Quarterfinals", unit: "Beginners Run", phase: "playoff", mode: "later" },
    { id: "c", name: "Rounds", unit: "Beginners Run", phase: "main", mode: "scheduled", date: "2027-01-12", from: "18:00", to: "20:30", courtIds: ["13", "14", "15"], extraDays: [] },
  ],
};
const main = answers.stages.filter((s) => s.phase === "main");

describe("play-by rounds are never timetabled", () => {
  it("a stage owns only its own category and its own round", () => {
    expect([...stageGroups(answers, main[4])!]).toEqual([3]);
    expect(stageGroups(answers, { name: "Round 1" })).toBeNull();
    expect(stageRound(main, main[2])).toBe(2);
    expect(stageRound(main, main[4])).toBe(1); // Beginners Run's first stage, not "stage 5"
  });
  it("knows which category rounds are play-by", () => {
    expect(isPlayByRound(answers, 1, 1)).toBe(true);
    expect(isPlayByRound(answers, 2, 2)).toBe(true);
    expect(isPlayByRound(answers, 3, 1)).toBe(false);
  });
  it("the fixed-evening scheduler leaves Mens A and Mens B games alone", () => {
    const games = [{ id: "A", group_number: 1, round_number: 1 }, { id: "B", group_number: 2, round_number: 1 }, { id: "C", group_number: 3, round_number: 1 }];
    expect(timedOwnGames({ answers, scheduledGroups: [3] }, games).map((g) => g.id)).toEqual(["C"]);
    expect(timedOwnGames({ answers, scheduledGroups: null }, games).map((g) => g.id)).toEqual(["C"]);
    // Legacy untagged plan: nothing is filtered.
    expect(timedOwnGames({ answers: { stages: [{ name: "Round 1", mode: "scheduled" }] }, scheduledGroups: null }, games).length).toBe(3);
  });
  it("placing games in saved evenings writes a time only to the stage's own category", async () => {
    const matches = [
      { id: "A", group_number: 1, round_number: 1, player_a_member_id: "p1", player_b_member_id: "p2", status: "scheduled" },
      { id: "B", group_number: 2, round_number: 1, player_a_member_id: "p3", player_b_member_id: "p4", status: "scheduled" },
      { id: "C", group_number: 3, round_number: 1, player_a_member_id: "p5", player_b_member_id: "p6", status: "scheduled" },
    ];
    const updated: Record<string, any> = {};
    const chain = (table: string) => {
      const f: any = { table, filters: {} as Record<string, any>, patch: null as any };
      const done = () => {
        if (table === "tournaments") return { data: { beta_lifecycle: { answers }, group_labels: {} }, error: null };
        if (table === "club_champs_entries" || table === "bookings") return { data: [], error: null };
        if (f.patch) { updated[f.filters.id] = f.patch; return { data: null, error: null }; }
        const rows = matches.filter((m) => f.filters.round_number == null || m.round_number === f.filters.round_number);
        return { data: "scheduled_date" in f.filters ? [] : rows, error: null };
      };
      for (const k of ["select", "order", "in", "is"]) f[k] = (col?: string) => { if (k === "in" && col) f.filters[col] = true; return f; };
      f.eq = (c: string, v: any) => { f.filters[c] = v; return f; };
      f.update = (p: any) => { f.patch = p; return f; };
      f.maybeSingle = async () => done();
      f.then = (ok: any, bad: any) => Promise.resolve(done()).then(ok, bad);
      return f;
    };
    const res = await applySetupSessions({ from: chain }, "t1");
    expect(Object.keys(updated)).toEqual(["C"]);
    expect(updated.C).toMatchObject({ scheduled_date: "2027-01-12", scheduled_time: "18:00", court_id: 13 });
    expect(res).toEqual([expect.objectContaining({ round: 1, name: "Rounds", games: 1, placed: 1 })]);
  });
});

describe("a renamed category shows its current name", () => {
  const view = { id: "t1", group_labels: { "1": "Mens A 2 · Singles", "2": "Mens B · Singles" } };
  const renames = { keys: answers.originalStructure._unit_keys, labels: answers.categoryLabels };
  it("uses the rename on rows that carry no setup answers", () => {
    expect(getGroupLabel({ ...view, category_renames: renames }, 1)).toBe("Mens A · Singles");
    expect(shownGroupLabel({ ...view, category_renames: renames }, 1)).toBe("Mens A · Singles");
    expect(getGroupLabel({ ...view, category_renames: renames }, 2)).toBe("Mens B · Singles");
  });
  it("keeps the stored name when nothing was renamed", () => {
    expect(getGroupLabel(view, 1)).toBe("Mens A 2 · Singles");
  });
});
