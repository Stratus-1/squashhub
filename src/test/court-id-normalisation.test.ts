import { describe, expect, it } from "vitest";
import { hasCourtId, uniqueCourtIds, uniqueCourtIdStrings } from "@/lib/tournaments/court-ids";
import { planBellsWaves, planDays, planFormalStageSlots, planTimedRounds } from "@/lib/tournaments/formal-stage-schedule";
import { DEFAULT_SCHEDULING_PREFS, planPrefWaves } from "@/lib/tournaments/scheduling-prefs";
import { placeGamesInSessions } from "@/lib/smart-builder/session-slots";
import { planAssumedSchedule } from "@/lib/tournaments/assumed-schedule";
import { planPlayoffsAfter } from "@/lib/tournaments/weekend-playoffs";
import { allocateSlots } from "@/lib/smart-builder/playoff-chain";
import { courtsCapacity } from "@/lib/smart-builder/courts-capacity";
import { dayCourtStages } from "@/lib/smart-builder/day-court-bookings";
import { bookableSlots } from "@/lib/smart-builder/stage-bookings";
import { roundMatrix } from "@/lib/smart-builder/schedule-view";
import { planStageSlots } from "@/lib/tournaments/stage-slot-assign";

const mixedCourtIds = [20, 21, "20", "21"] as any[];
const days = [{ date: "2026-12-01", from: "18:00", to: "19:00", courtIds: mixedCourtIds }];
const players = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`g${i + 1}`, [`p${i + 1}a`, `p${i + 1}b`]]));
const prefGames = Array.from({ length: 4 }, (_, i) => ({ id: `g${i + 1}`, round: 1, people: players[`g${i + 1}`], groups: [1] }));

function expectFourUniqueSlots(slots: Array<{ time: string; courtId: number }>) {
  expect(slots).toHaveLength(4);
  expect(new Set(slots.map((s) => `${s.time}|${s.courtId}`)).size).toBe(4);
  expect(slots.filter((s) => s.time === "18:00")).toHaveLength(2);
  expect(slots.filter((s) => s.time === "18:30")).toHaveLength(2);
}

describe("mixed numeric/string court IDs", () => {
  it("normalises 20 and '20' to one court without changing court order", () => {
    expect(uniqueCourtIds(mixedCourtIds)).toEqual([20, 21]);
    expect(uniqueCourtIdStrings(mixedCourtIds)).toEqual(["20", "21"]);
    expect(hasCourtId(mixedCourtIds, "20")).toBe(true);
    expect(hasCourtId(mixedCourtIds, 21)).toBe(true);
  });

  it("fixed-stage allocation cannot double-book a duplicated court", () => {
    const games = prefGames.map((g, i) => ({ id: g.id, group: 1, bracket: i + 1 }));
    const r = planFormalStageSlots({ games, groupOrder: [1], window: days[0], minutes: 30, busy: [] });
    expect(r.overflow).toEqual([]);
    expect(r.available).toBe(4);
    expectFourUniqueSlots(r.slots);
  });

  it("timed rounds cannot double-book a duplicated court", () => {
    const r = planTimedRounds({ rounds: [{ round: 1, games: prefGames.map((g) => g.id) }], days, minutes: 30, waves: true, players });
    expect(r.issues).toEqual([]);
    expect(r.available).toBe(4);
    expectFourUniqueSlots(r.slots);
  });

  it("standard/Bells wave packing cannot double-book a duplicated court", () => {
    const r = planBellsWaves({ rounds: [{ round: 1, games: prefGames.map((g) => g.id) }], days, minutes: 30, players, standard: true });
    expect(r.issues).toEqual([]);
    expect(r.available).toBe(4);
    expectFourUniqueSlots(r.slots);
  });

  it("preference-based packing cannot double-book a duplicated court", () => {
    const r = planPrefWaves({ games: prefGames, days, minutes: 30, prefs: DEFAULT_SCHEDULING_PREFS, keyOf: () => undefined });
    expect(r.issues).toEqual([]);
    expect(r.available).toBe(4);
    expectFourUniqueSlots(r.slots);
  });

  it("plain session placement cannot double-book a duplicated court", () => {
    const r = placeGamesInSessions(prefGames.map((g) => g.id), days, 30);
    expect(r.unplaced).toEqual([]);
    expect(r.slots).toBe(4);
    expectFourUniqueSlots(r.placed.map((s) => ({ time: s.scheduled_time, courtId: s.court_id })));
  });

  it("whole-weekend allocation cannot double-book a duplicated court", () => {
    const games = prefGames.map((g) => ({ ...g, pool: null, unitKey: "Mens", doubles: true }));
    const r = planAssumedSchedule({ games, days, singles: 30, doubles: 30, rest: 0 });
    expect(r.issues).toEqual([]);
    expectFourUniqueSlots(r.slots);
  });

  it("weekend play-offs cannot double-book a duplicated court", () => {
    const games = prefGames.map((g, i) => ({ id: g.id, round: 1, order: i + 1 }));
    const r = planPlayoffsAfter({ days, minutes: 30, after: null, games, busy: [] });
    expect(r.unplaced).toEqual([]);
    expectFourUniqueSlots(r.slots);
  });

  it("planned play-off sessions cannot double-book a duplicated court", () => {
    const r = allocateSlots(4, { from: "18:00", to: "19:00", courtIds: mixedCourtIds, minutes: 30, busy: [] });
    expect(r.every(Boolean)).toBe(true);
    expectFourUniqueSlots(r.filter((s): s is { courtId: number; time: string } => !!s));
  });

  it("structured-stage assignment reports real capacity and unique slots", () => {
    const [r] = planStageSlots(
      [{ id: "r1", name: "Round 1", date: "2026-12-01", from: "18:00", to: "19:00", courtIds: mixedCourtIds, minutes: 30 }],
      prefGames.map((g) => ({ id: g.id, stage_key: "r1" })),
      [],
    );
    expect(r.capacity).toBe(4);
    expect(r.unplaced).toEqual([]);
    expect(r.courtIds).toEqual([20, 21]);
    expectFourUniqueSlots(r.slots.map((s) => ({ time: s.time, courtId: s.courtId })));
  });

  it("plan loading, capacity and reservations count each real court once", () => {
    expect(planDays({ days: [{ date: "2026-12-01", courtIds: mixedCourtIds, windows: [{ from: "18:00", to: "19:00" }] }] })).toEqual(days.map((d) => ({ ...d, courtIds: [20, 21] })));
    const capacityDays = [{ date: "2026-12-01", courts: "4", courtIds: mixedCourtIds, windows: [{ from: "18:00", to: "19:00" }] }];
    expect(courtsCapacity({} as any, capacityDays, []).availableMinutes).toBe(120);
    expect(dayCourtStages(capacityDays)).toHaveLength(2);
    const reservations = bookableSlots("plan", [{ id: "r1", name: "Round 1", mode: "scheduled", date: "2026-12-01", from: "18:00", to: "19:00", courtIds: mixedCourtIds }]);
    expect(reservations).toHaveLength(2);
    expect(new Set(reservations.map((s) => s.externalId)).size).toBe(2);
  });

  it("the planning calendar shows each real court once", () => {
    const stage = { id: "r1", name: "Round 1", unit: "Mens", mode: "scheduled" as const, deadline: "", date: "2026-12-01", from: "18:00", to: "19:00", courtIds: mixedCourtIds };
    expect(roundMatrix(stage, [stage]).courts).toEqual(["20", "21"]);
  });
});
