import { describe, it, expect } from "vitest";
import { daySlots, fillDay, clashAt, hiddenFromPlayers } from "@/lib/tournaments/daily-schedule";

const day = { date: "2026-12-01", windows: [{ from: "18:00", to: "19:00" }], courtIds: ["1", "2"] };
const g = (id: string, a: string, b: string, extra = {}) => ({ id, player_a_member_id: a, player_b_member_id: b, ...extra });

describe("daily schedule", () => {
  it("cuts a window into whole slots per court", () => {
    expect(daySlots(day, 25).map((s) => `${s.time}@${s.courtId}`)).toEqual(["18:00@1", "18:00@2", "18:25@1", "18:25@2"]);
  });
  it("never puts a pair on two courts at once", () => {
    const all = [g("x", "A", "B"), g("y", "A", "C")];
    const r = fillDay(all, daySlots(day, 25), all);
    expect(r.placed.find((p) => p.id === "y")!.slot.time).toBe("18:25");
  });
  it("never moves played games", () => {
    const all = [g("x", "A", "B", { status: "completed" })];
    expect(fillDay(all, daySlots(day, 25), all).unplaced).toEqual(["x"]);
  });
  it("detects a clash at the same time", () => {
    const all = [g("x", "A", "B", { scheduled_date: day.date, scheduled_time: "18:00:00", court_id: 1 }), g("y", "B", "C")];
    expect(clashAt(all[1], day.date, "18:00", all)).toBe(true);
  });
  it("hides unreleased days from players only in daily mode", () => {
    expect(hiddenFromPlayers({ scheduled_date: day.date }, true, {})).toBe(true);
    expect(hiddenFromPlayers({ scheduled_date: day.date }, true, { [day.date]: "now" })).toBe(false);
    expect(hiddenFromPlayers({ scheduled_date: day.date }, false, {})).toBe(false);
  });
});
