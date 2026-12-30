import { describe, expect, it } from "vitest";
import { EMPTY_STEP_ANSWERS } from "@/components/smart-builder/StepByStepBuilder";
import { copyTournamentToDraft, structureFromOldTournament } from "@/lib/smart-builder/copy-tournament";
import { rowStages } from "@/lib/smart-builder/structure-rows";

const old = {
  id: "t-old", name: "Club Champs 2025", num_groups: 2, gender: "men", match_type: "singles", round_format: "single_round_robin",
  group_labels: { "1": "Mens A", "2": "Ladies" }, league_formats: { "1": "swiss" }, swiss_rounds: { "1": 4 }, league_genders: { "2": "ladies" },
  points_per_game: 15, best_of: 3, start_date: "2025-10-01", end_date: "2025-11-01", entry_fee_cents: 15000,
};

describe("copying a tournament always starts a step-by-step draft", () => {
  it("turns a tournament from the previous builder into categories, formats and scoring, as a new tournament", () => {
    const draft = copyTournamentToDraft({ champ: old }, EMPTY_STEP_ANSWERS, false) as any;
    expect(draft.name).toBe("Club Champs 2025 (copy)");
    expect(draft.categories).toEqual(["Mens A", "Ladies"]);
    expect(draft.categoryTypes).toMatchObject({ "Mens A": "mens", Ladies: "ladies" });
    expect(rowStages(draft, "Mens A")[0]).toMatchObject({ kind: "swiss", rounds: 4 });
    expect(rowStages(draft, "Ladies")[0].kind).toBe("round_robin");
    expect(draft.scoringOverrides["Mens A"]).toMatchObject({ pointsPerGame: 15, bestOf: 3 });
    // A new tournament: no link to the old one, no dates, no players.
    expect(draft.createdTournamentId).toBeUndefined();
    expect([draft.periodStart, draft.periodEnd, draft.entriesOpen ?? ""]).toEqual(["", "", ""]);
    expect(draft.picks).toEqual({});
    expect(draft.planId).toBeTruthy();
  });

  it("brings the players and pairs along only when asked", () => {
    const entries = [{ club_member_id: "a", group_number: 1 }, { club_member_id: "b", partner_member_id: "c", group_number: 2 }, { club_member_id: "x", group_number: 9 }];
    const draft = copyTournamentToDraft({ champ: old, entries }, EMPTY_STEP_ANSWERS, true) as any;
    expect(draft.picks).toEqual({ a: ["Mens A"], b: ["Ladies"], c: ["Ladies"] });
    expect(draft.pairs).toEqual({ Ladies: [["b", "c"]] });
  });

  it("reads an unknown or missing format as a round robin and a missing category name as a numbered division", () => {
    const raw = structureFromOldTournament({ num_groups: 1, round_format: "something_else" });
    expect(raw.league_formats).toEqual({ "1": "single_round_robin" });
    expect((copyTournamentToDraft({ champ: { name: "X", num_groups: 1 } }, EMPTY_STEP_ANSWERS, false) as any).categories).toEqual(["Division 1"]);
  });

  it("copies a step-by-step tournament like a template: structure kept, event details cleared, players only when asked", () => {
    const answers: any = { ...EMPTY_STEP_ANSWERS, name: "Champs 2027", categories: ["Mens A"], createdTournamentId: "t1", periodStart: "2027-01-10", picks: { a: ["Mens A"] }, planId: "p1" };
    const plain = copyTournamentToDraft({ champ: { name: "Champs 2027" }, answers }, EMPTY_STEP_ANSWERS, false) as any;
    expect(plain).toMatchObject({ name: "Champs 2027 (copy)", categories: ["Mens A"], periodStart: "", picks: {} });
    expect(plain.createdTournamentId).toBeUndefined();
    expect(plain.planId).not.toBe("p1");
    expect((copyTournamentToDraft({ champ: { name: "Champs 2027" }, answers }, EMPTY_STEP_ANSWERS, true) as any).picks).toEqual({ a: ["Mens A"] });
  });
});
