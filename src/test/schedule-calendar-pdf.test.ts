import { describe, expect, it } from "vitest";
import { buildCalendarDays } from "@/lib/tournaments/schedule-calendar-pdf";

describe("day schedule calendar", () => {
  const g = (date: string | null, time: string | null, court: string | null, a: string) => ({ date, time, court, tag: "Mens", a, b: "X" });
  it("builds one grid per day with courts across and times down, leaving unplaced games out", () => {
    const days = buildCalendarDays([
      g("2026-12-05", "09:25:00", "Court 2", "C"), g("2026-12-05", "09:00:00", "Court 10", "B"), g("2026-12-05", "09:00:00", "Court 1", "A"),
      g("2026-12-04", "18:00:00", "Court 1", "D"), g("2026-12-05", null, "Court 1", "E"), g(null, null, null, "F"),
    ]);
    expect(days.map((d) => d.date)).toEqual(["2026-12-04", "2026-12-05"]);
    expect(days[1].label).toBe("Saturday 5 December 2026");
    expect(days[1].courts).toEqual(["Court 1", "Court 2", "Court 10"]);
    expect(days[1].rows.map((r) => r.time)).toEqual(["09:00", "09:25"]);
    expect(days[1].rows[0].cells.map((c) => c?.[0].a ?? null)).toEqual(["A", null, "B"]);
    expect(days[1].rows[1].cells.map((c) => c?.[0].a ?? null)).toEqual([null, "C", null]);
  });
});
