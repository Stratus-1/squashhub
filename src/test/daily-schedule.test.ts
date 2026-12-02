import { describe, it, expect } from "vitest";
import { isUnplaced, chronological, daySlots, fillDay, clashAt, hiddenFromPlayers, moveProblem, gameSlot, inCategory, inPrimaryCategories, matchesPlayerName, restoreDayPlan, undoChanges } from "@/lib/tournaments/daily-schedule";

const day = { date: "2026-12-01", windows: [{ from: "18:00", to: "19:00" }], courtIds: ["1", "2"] };
const g = (id: string, a: string, b: string, extra = {}) => ({ id, player_a_member_id: a, player_b_member_id: b, ...extra });

describe("daily schedule", () => {
  it("cuts a window into whole slots per court", () => {
    expect(daySlots(day, 25).map((s) => `${s.time}@${s.courtId}`)).toEqual(["18:00@1", "18:00@2", "18:25@1", "18:25@2"]);
  });
  it("never puts a pair on two courts at once", () => {
    const all = [g("x", "A", "B"), g("y", "A", "C")];
    const r = fillDay(all, daySlots(day, 25), all);
    expect(r.placed.find((p) => p.id === "y")?.slot.time).toBe("18:25");
  });
  it("never moves played games", () => {
    const all = [g("x", "A", "B", { status: "completed" })];
    expect(fillDay(all, daySlots(day, 25), all).unplaced).toEqual(["x"]);
  });
  it("detects a clash at the same time", () => {
    const all = [g("x", "A", "B", { scheduled_date: day.date, scheduled_time: "18:00:00", court_id: 1 }), g("y", "B", "C")];
    expect(clashAt(all[1], day.date, "18:00", all)).toBe(true);
  });
  it("lists placed games earliest first and unscheduled games last", () => {
    const list = [g("late", "A", "B", { scheduled_date: day.date, scheduled_time: "20:55:00", court_id: 1 }), g("none", "C", "D"), g("early", "E", "F", { scheduled_date: day.date, scheduled_time: "18:00:00", court_id: 2 })];
    expect(chronological(list).map((x) => x.id)).toEqual(["early", "late", "none"]);
  });
  it("hides unreleased days from players only in daily mode", () => {
    expect(hiddenFromPlayers({ scheduled_date: day.date }, true, {})).toBe(true);
    expect(hiddenFromPlayers({ scheduled_date: day.date }, true, { [day.date]: "now" })).toBe(false);
    expect(hiddenFromPlayers({ scheduled_date: day.date }, false, {})).toBe(false);
  });
  it("keeps Friday and Saturday out of the programme until each day is released", () => {
    const released = { "2026-12-01": "now", "2026-12-02": "now", "2026-12-03": "now" };
    const dates = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", null];
    expect(dates.filter((scheduled_date) => !hiddenFromPlayers({ scheduled_date }, true, released)))
      .toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(hiddenFromPlayers({ scheduled_date: "2026-12-04" }, true, { ...released, "2026-12-04": "now" })).toBe(false);
    expect(hiddenFromPlayers({ scheduled_date: "2026-12-03" }, true, { ...released, "2026-12-03": null })).toBe(true);
  });
  const first = g("first", "A", "B", { scheduled_date: "2026-12-01", scheduled_time: "18:00", court_id: 1 });
  const second = g("second", "C", "D", { scheduled_date: "2026-12-02", scheduled_time: "18:25", court_id: 2 });
  const target = { date: "2026-12-01", time: "18:00", courtId: 1 };
  it("allows a game from another day to replace a fixture, retaining its original slot for the displaced game", () => {
    expect(moveProblem(second, target, [first, second])).toBeNull();
    expect(gameSlot(second)).toEqual({ date: "2026-12-02", time: "18:25", courtId: 2 });
  });
  it("rejects a player clash for the incoming game", () => {
    expect(moveProblem(second, target, [first, second, g("third", "C", "E", { scheduled_date: "2026-12-01", scheduled_time: "18:00", court_id: 3 })])).toBe("A player already plays at the destination time");
  });
  it("rejects a player clash for the displaced game on the other day", () => {
    expect(moveProblem(second, target, [first, second, g("third", "A", "E", { scheduled_date: "2026-12-02", scheduled_time: "18:25", court_id: 3 })])).toBe("A replacement player already plays at the original time");
  });
  it("rejects replacing a played fixture", () => {
    expect(moveProblem(second, target, [{ ...first, status: "completed" }, second])).toBe("Played or started games cannot be moved");
  });
  it("filters the list by category and pool", () => {
    const mixedA = { group_number: 2, pool_number: 1 }, mixedB = { group_number: 2, pool_number: 2 }, mens = { group_number: 1, pool_number: 1 };
    expect([mixedA, mixedB, mens].filter((x) => inCategory(x, "2"))).toEqual([mixedA, mixedB]);
    expect([mixedA, mixedB, mens].filter((x) => inCategory(x, "2:2"))).toEqual([mixedB]);
    expect([mixedA, mixedB, mens].filter((x) => inCategory(x, "all"))).toHaveLength(3);
  });
  it("finds any player or partner by a case-insensitive name search", () => {
    const names = new Map([["A", "Berni la Grange"], ["B", "Jan Goosen"], ["C", "Kasavan Reddy"], ["D", "Kaleigh Reddy"]]);
    const game = g("game", "A", "B", { partner_a_member_id: "C", partner_b_member_id: "D" });
    expect(matchesPlayerName(game, "bern", names)).toBe(true);
    expect(matchesPlayerName(game, "KASAVAN", names)).toBe(true);
    expect(matchesPlayerName(game, "Zelda", names)).toBe(false);
    expect(matchesPlayerName(game, " ", names)).toBe(true);
  });
});

describe("primary categories for the day", () => {
  const games = [{ id: "m", group_number: 1 }, { id: "l", group_number: 2 }, { id: "x", group_number: 3 }];
  it("auto-fill uses only the ticked categories", () => {
    expect(games.filter((g) => inPrimaryCategories(g, ["1", "3"])).map((g) => g.id)).toEqual(["m", "x"]);
  });
  it("uses every category when none is ticked", () => {
    expect(games.filter((g) => inPrimaryCategories(g, [])).length).toBe(3);
  });
});

describe("restore default for the day", () => {
  const defaults = [
    { id: "a", date: "2026-12-01", time: "18:00", courtId: 1 },
    { id: "b", date: "2026-12-02", time: "18:00", courtId: 1 },
    { id: "c", date: null, time: null, courtId: null },
  ];
  const games = [
    { id: "a", scheduled_date: "2026-12-01", scheduled_time: "18:25:00", court_id: 2 },
    { id: "b", scheduled_date: "2026-12-02", scheduled_time: "19:00:00", court_id: 3 },
    { id: "c", scheduled_date: "2026-12-01", scheduled_time: "18:00:00", court_id: 1 },
    { id: "d", scheduled_date: "2026-12-03", scheduled_time: "18:00:00", court_id: 1 },
  ];
  it("changes only the chosen day", () => {
    expect(restoreDayPlan(defaults, games, "2026-12-01")).toEqual([
      { id: "a", target: { date: "2026-12-01", time: "18:00", courtId: 1 } },
      { id: "c", target: null },
    ]);
  });
  it("leaves played games alone", () => {
    expect(restoreDayPlan(defaults, [{ ...games[0], status: "completed" }], "2026-12-01")).toEqual([]);
  });
});

describe("step-by-step undo", () => {
  it("puts every game of the step back where it was", () => {
    const step = [
      { id: "a", date: "2026-12-01", time: "18:00", courtId: 1, expected: { date: null, time: null, courtId: null } },
      { id: "b", date: null, time: null, courtId: null, expected: { date: "2026-12-01", time: "18:00", courtId: 1 } },
    ];
    expect(undoChanges(step)).toEqual([
      { id: "a", date: null, time: null, courtId: null, expected: { date: "2026-12-01", time: "18:00", courtId: 1 } },
      { id: "b", date: "2026-12-01", time: "18:00", courtId: 1, expected: { date: null, time: null, courtId: null } },
    ]);
    expect(undoChanges(undoChanges(step))).toEqual(step);
  });
});

describe("round-date-only games", () => {
  it("counts a game with a date but no time or court as not placed and hidden from players", () => {
    const g = { id: "g", scheduled_date: "2026-12-01", scheduled_time: null, court_id: null };
    expect(isUnplaced(g)).toBe(true);
    expect(isUnplaced({ ...g, scheduled_time: "18:00", court_id: 1 })).toBe(false);
    expect(hiddenFromPlayers(g, true, { "2026-12-01": "x" })).toBe(true);
    expect(hiddenFromPlayers({ ...g, scheduled_time: "18:00" }, true, { "2026-12-01": "x" })).toBe(false);
  });
});

describe("rest between games (Manage → Draw generation)", () => {
  const day = { date: "2026-12-03", windows: [{ from: "18:00", to: "19:40" }], courtIds: [1] };
  const mk = (id: string, a: string, b: string) => ({ id, player_a_member_id: a, player_b_member_id: b });
  const games = [mk("g1", "p1", "p2"), mk("g2", "p1", "p3"), mk("g3", "p4", "p5")];
  const times = (rest?: any) => Object.fromEntries(fillDay(games, daySlots(day, 25), games, new Set(), rest).placed.map((p) => [p.id, p.slot.time]));

  it("no restriction places a player back-to-back", () => {
    expect(times()).toEqual({ g1: "18:00", g2: "18:25", g3: "18:50" });
  });
  it("avoid keeps a slot between a player's games when there is room", () => {
    expect(times({ pref: "avoid", minutes: 25 })).toEqual({ g1: "18:00", g2: "18:50", g3: "18:25" });
  });
  it("avoid still places the game back-to-back when nothing else is free", () => {
    const two = games.slice(0, 2);
    const r = fillDay(two, daySlots({ ...day, windows: [{ from: "18:00", to: "18:50" }] }, 25), two, new Set(), { pref: "avoid", minutes: 25 });
    expect(r.placed.map((p) => p.slot.time)).toEqual(["18:00", "18:25"]);
  });
  it("required rest leaves the game unplaced rather than breaking the rule", () => {
    const two = games.slice(0, 2);
    const r = fillDay(two, daySlots({ ...day, windows: [{ from: "18:00", to: "18:50" }] }, 25), two, new Set(), { pref: "one", minutes: 25 });
    expect(r.unplaced).toEqual(["g2"]);
    expect(times({ pref: "two", minutes: 25 }).g2).toBe("19:15");
  });
});
