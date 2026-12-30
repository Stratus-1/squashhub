import { describe, expect, it } from "vitest";
import { refreshedStages, obsoleteReservationIds, removeCourtBlockFromStages, mainRoundGroupKey, nextMainRoundName } from "@/lib/smart-builder/schedule-refresh";
import { bookableSlots } from "@/lib/smart-builder/stage-bookings";
import { drawPlanOf } from "@/lib/smart-builder/step-draw";

const block = { id: "old", name: "Rounds", phase: "main", unit: "Mens A", mode: "scheduled", date: "2027-01-12", from: "18:00", to: "20:30", courtIds: ["13"], extraDays: [{ date: "2027-01-14", from: "18:00", to: "20:30", courtIds: ["13"] }] };
describe("schedule refresh", () => {
  it("keeps A/B and C Round 1 independent while retaining explicitly shared category copies", () => {
    const blocks = [{ date: "2099-01-12" }];
    const a = { id: "a", name: "Round 1", unit: "A", roundGroupId: "ab", courtBlocks: blocks };
    const b = { ...a, id: "b", unit: "B" };
    const c = { ...a, id: "c", unit: "C", roundGroupId: "c" };
    expect(mainRoundGroupKey(a)).toBe(mainRoundGroupKey(b));
    expect(mainRoundGroupKey(a)).not.toBe(mainRoundGroupKey(c));
    expect(removeCourtBlockFromStages([a, b, c], "a", 0).map(s => s.courtBlocks)).toEqual([[], [], blocks]);
    expect(mainRoundGroupKey({ ...c, name: "Round 2" })).toBe(mainRoundGroupKey(c));
    expect(mainRoundGroupKey({ ...a, roundGroupId: undefined })).not.toBe(mainRoundGroupKey(c));
  });
  it("numbers rounds within the chosen category, including skipped numbers", () => {
    const stages = [1, 2, 3, 4].map(n => ({ name: `Round ${n}`, unit: "A" }))
      .concat([1, 2, 4].map(n => ({ name: `Round ${n}`, unit: "B" })))
      .concat([1, 2, 3].map(n => ({ name: `Round ${n}`, unit: "C" })));
    expect(nextMainRoundName(stages.filter(s => s.unit !== "C"), ["C"])).toBe("Round 1");
    expect(nextMainRoundName(stages, ["A"])).toBe("Round 5");
    expect(nextMainRoundName(stages, ["B"])).toBe("Round 5");
    expect(nextMainRoundName(stages, ["C"])).toBe("Round 4");
    expect(nextMainRoundName([{ name: "Round 2", unit: "" }], ["C"])).toBe("Round 3");
  });
  it("removing a grouped main-round block removes every displayed category copy, not other rounds", () => {
    const blocks = [{ date: "2099-01-12" }, { date: "2099-01-14" }];
    const stages = [{ id: "a", name: "Round 1", courtBlocks: blocks }, { id: "b", name: "Round 1", courtBlocks: blocks }, { id: "r2", name: "Round 2", courtBlocks: blocks }, { id: "po", name: "Round 1", phase: "playoff", courtBlocks: blocks }];
    const next = removeCourtBlockFromStages(stages, "a", 0);
    expect(next.map(s => s.courtBlocks)).toEqual([[blocks[1]], [blocks[1]], blocks, blocks]);
  });
  it("play-by rounds supersede the old timed block only in their own category", () => {
    const rounds = [1, 2, 3].map((n) => ({ ...block, id: `r${n}`, name: `Round ${n}`, mode: "play_by", deadline: `2027-01-${n + 15}` }));
    const other = { ...block, id: "other", unit: "Beginners" };
    const stages = refreshedStages([block, ...rounds, other]);
    expect(stages.map((s) => s.id)).toEqual(["r1", "r2", "r3", "other"]);
    expect(stages[0]).toMatchObject({ deadline: "2027-01-16", date: "", from: "", courtIds: [], extraDays: [] });
    expect(bookableSlots("p", stages).map((s) => s.stageId)).toEqual(["other", "other"]);
    expect((drawPlanOf({ stages: [block, ...rounds] }) as any).stages).toEqual(stages.slice(0, 3));
    expect(refreshedStages(stages)).toEqual(stages);
  });
  it("keeps legacy-only and explicit timed rounds and play-offs", () => {
    expect(refreshedStages([block])).toEqual([block]);
    const timed = { ...block, name: "Round 1", id: "new" };
    const final = { ...block, id: "final", phase: "playoff" };
    expect(refreshedStages([block, timed, final])).toEqual([timed, final]);
  });
  it("retires removed and changed future empty reservations, not members, linked games or started slots", () => {
    const row = { id: "old", external_id: "sbs:p:old:13", date: "2027-01-12", start_time: "18:00:00", end_time: "20:30:00", court_id: 13, user_id: null, club_member_id: null };
    const rows = [row, { ...row, id: "member", club_member_id: "m" }, { ...row, id: "user", user_id: "u" }, { ...row, id: "linked" }, { ...row, id: "started", date: "2026-12-29" }];
    expect(obsoleteReservationIds(rows, [], new Set(["linked"]), "2026-12-30T12:00:00")).toEqual(["old"]);
    const slots = bookableSlots("p", [block]);
    expect(obsoleteReservationIds([row], slots, new Set(), "2026-12-30T12:00:00")).toEqual([]);
    expect(obsoleteReservationIds([row], slots.map((s) => ({ ...s, start: "19:00:00" })), new Set(), "2026-12-30T12:00:00")).toEqual(["old"]);
  });
});