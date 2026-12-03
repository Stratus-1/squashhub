import { describe, expect, it } from "vitest";
import { changedDates, dayProblems, displacedGames, extendToFit, mirrorAnswerDays, normaliseDays, placeByDayCategories, releasedDatesChanged, type EditDay } from "@/lib/tournaments/day-plan-edit";

const day = (date: string, from = "18:00", to = "21:20", courtIds = ["1", "2"], categories?: string[]): EditDay => ({ date, windows: [{ from, to }], courtIds, categories });
const game = (id: string, date: string | null, time: string | null, court: number | null, extra: any = {}) =>
  ({ id, scheduled_date: date, scheduled_time: time, court_id: court, player_a_member_id: `${id}a`, player_b_member_id: `${id}b`, ...extra });

describe("dates, courts & times edits", () => {
  it("offers to extend a day to 17:30 when a game is placed before the 18:00 start", () => {
    // 17:30 does not line up with the 18:00 slots (25 min), so it becomes its own slot and 18:00 games keep their times.
    expect(extendToFit(day("2026-12-04"), "17:30", 25)).toEqual([{ from: "17:30", to: "17:55" }, { from: "18:00", to: "21:20" }]);
    expect(extendToFit(day("2026-12-04"), "17:35", 25)).toEqual([{ from: "17:35", to: "21:20" }]);
    expect(extendToFit(day("2026-12-04"), "21:20", 25)).toEqual([{ from: "18:00", to: "21:45" }]);
    expect(extendToFit(day("2026-12-04"), "18:25", 25)).toBeNull();
  });

  it("lists games left outside shortened hours or on a removed court, and never moves played games", () => {
    const prev = [day("2026-12-04")], next = [day("2026-12-04", "18:00", "20:00", ["1"])];
    const games = [game("early", "2026-12-04", "18:00", 1), game("late", "2026-12-04", "20:30", 1), game("court2", "2026-12-04", "18:00", 2),
      game("played", "2026-12-04", "20:55", 1, { status: "completed" }), game("other", "2026-11-20", "20:30", 1)];
    const r = displacedGames(prev, next, games, 25);
    expect(r.move.map((g) => g.id)).toEqual(["late", "court2"]);
    expect(r.locked.map((g) => g.id)).toEqual(["played"]);
  });

  it("asks for confirmation only when a released day changes", () => {
    const prev = [day("2026-12-03"), day("2026-12-04")], next = [day("2026-12-03"), day("2026-12-04", "17:30")];
    expect(changedDates(prev, next)).toEqual(["2026-12-04"]);
    expect(releasedDatesChanged(prev, next, { "2026-12-04": "2026-12-02T07:47:57Z" })).toEqual(["2026-12-04"]);
    expect(releasedDatesChanged(prev, next, { "2026-12-03": "2026-12-02T07:41:55Z", "2026-12-04": null })).toEqual([]);
    expect(releasedDatesChanged(prev, [day("2026-12-04")], { "2026-12-03": "x" })).toEqual(["2026-12-03"]);
  });

  it("blocks a save with a missing date, duplicate date, no courts or backwards hours", () => {
    expect(dayProblems([day("2026-12-04")])).toEqual([]);
    expect(dayProblems([day(""), day("2026-12-04"), day("2026-12-04", "20:00", "18:00", [])]).length).toBe(4);
  });

  it("keeps the setup copy identical to the saved record", () => {
    const days = normaliseDays([{ date: "2026-12-04", windows: [{ from: "17:30:00", to: "21:20" }], courtIds: [27, 28] as any }]);
    expect(mirrorAnswerDays([{ date: "2026-12-04", venue: "Uitsig", courts: "4", windows: [{ from: "18:00", to: "21:10" }], courtIds: ["27", "28", "35", "36"] }], days))
      .toEqual([{ date: "2026-12-04", venue: "Uitsig", courts: "2", windows: [{ from: "17:30", to: "21:20" }], courtIds: ["27", "28"] }]);
  });

  it("places each category's games on its chosen day without player clashes and leaves the rest unassigned", () => {
    const days = [day("2026-12-07", "18:00", "18:50", ["1"], ["1"]), day("2026-12-08", "18:00", "18:50", ["1"], ["2"]), day("2026-12-09", "18:00", "18:50", ["1"])];
    const g = (id: string, group: number, a: string, b: string) => ({ id, group_number: group, player_a_member_id: a, player_b_member_id: b, scheduled_date: null, scheduled_time: null, court_id: null });
    const games = [g("m1", 1, "a", "b"), g("m2", 1, "c", "d"), g("m3", 1, "a", "c"), g("l1", 2, "x", "y"), g("x1", 3, "p", "q")];
    const r = placeByDayCategories(days, games, 25);
    expect(r.placed.filter((p) => p.slot.date === "2026-12-07")).toHaveLength(2);
    expect(r.placed.find((p) => p.id === "l1")?.slot).toEqual({ date: "2026-12-08", time: "18:00", courtId: 1 });
    expect(r.unplaced).toHaveLength(1); // third Mens game does not fit Monday's two slots
    expect(r.placed.some((p) => p.id === "x1")).toBe(false); // Mixed has no day chosen
  });
  it("places games that only carry the draw's round date (no time or court) on their categories' days", () => {
    const days = [day("2026-12-01", "18:00", "18:25", ["1", "2"], ["1"]), day("2026-12-02", "18:00", "18:25", ["1", "2"], ["2"])];
    const g = (id: string, group: number, date: string) => ({ id, group_number: group, player_a_member_id: `${id}a`, player_b_member_id: `${id}b`, scheduled_date: date, scheduled_time: null, court_id: null });
    const r = placeByDayCategories(days, [g("m1", 1, "2026-12-02"), g("l1", 2, "2026-12-01")], 25);
    expect(r.placed.find((p) => p.id === "m1")?.slot.date).toBe("2026-12-01");
    expect(r.placed.find((p) => p.id === "l1")?.slot.date).toBe("2026-12-02");
  });
  it("keeps externally occupied slots unavailable in the provisional preview", () => {
    const days = [day("2026-12-03", "18:00", "19:00", ["20"], ["1"])];
    const games = [game("a", null, null, null, { group_number: 1 }), game("b", null, null, null, { group_number: 1 })];
    const r = placeByDayCategories(days, games, 30, new Set(["2026-12-03|18:00|20"]));
    expect(r.placed.map((p) => p.slot)).toEqual([{ date: "2026-12-03", time: "18:30", courtId: 20 }]);
    expect(r.unplaced).toHaveLength(1);
  });
  it("keeps an even share of every category for a last day marked for all categories", () => {
    // Mon = Mens (4 slots), Tue = Ladies (4 slots), Sat = last day with 4 slots for every category.
    const days: EditDay[] = [day("2026-12-07", "18:00", "18:50", ["1", "2"], ["1"]), day("2026-12-08", "18:00", "18:50", ["1", "2"], ["2"]),
      { ...day("2026-12-12", "09:00", "09:50", ["1", "2"]), everyCategory: true }];
    const games = [...[1, 2, 3, 4].map((n) => game(`m${n}`, null, null, null, { group_number: 1 })), ...[1, 2, 3, 4].map((n) => game(`l${n}`, null, null, null, { group_number: 2 }))];
    const r = placeByDayCategories(days, games, 25);
    const on = (date: string, prefix: string) => r.placed.filter((p) => p.slot.date === date && p.id.startsWith(prefix)).length;
    expect(r.unplaced).toEqual([]);
    expect([on("2026-12-07", "m"), on("2026-12-08", "l")]).toEqual([2, 2]); // earlier days still had room for all four
    expect([on("2026-12-12", "m"), on("2026-12-12", "l")]).toEqual([2, 2]);
    // Without the tick every game is finished on its own category's day.
    const plain = placeByDayCategories(days.map(({ everyCategory, ...d }) => d), games, 25);
    expect(plain.placed.some((p) => p.slot.date === "2026-12-12")).toBe(false);
  });
  it("only the last day can carry the every-category choice", () => {
    const d = normaliseDays([{ ...day("2026-12-07"), everyCategory: true }, { ...day("2026-12-12"), everyCategory: true }]);
    expect(d.map((x) => !!x.everyCategory)).toEqual([false, true]);
  });
  it("never places a game inside a time one of its players cannot play", () => {
    const days = [day("2026-12-07", "18:00", "18:50", ["1"], ["1"])];
    const games = [game("a", null, null, null, { group_number: 1 })];
    const away = [{ memberId: "aa", date: "2026-12-07", start: 17 * 60, end: 18 * 60 + 10 }];
    expect(placeByDayCategories(days, games, 25, new Set(), undefined, away).placed[0].slot.time).toBe("18:25");
    expect(placeByDayCategories(days, games, 25, new Set(), undefined, [{ ...away[0], end: 19 * 60 }]).unplaced).toEqual(["a"]);
  });
});
