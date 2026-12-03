import { describe, expect, it } from "vitest";
import { unavailabilityBusy, unavailabilityProblem } from "@/lib/tournaments/unavailability";
import { planAssumedSchedule } from "@/lib/tournaments/assumed-schedule";

describe("tournament player unavailability", () => {
  it("needs one day inside the tournament and a from time before the until time", () => {
    const range = { min: "2026-12-04", max: "2026-12-05" };
    expect(unavailabilityProblem({ date: "", from: "09:00", to: "10:00" }, range)).toMatch(/day/i);
    expect(unavailabilityProblem({ date: "2026-12-06", from: "09:00", to: "10:00" }, range)).toMatch(/during the tournament/i);
    expect(unavailabilityProblem({ date: "2026-12-05", from: "10:00", to: "09:00" }, range)).toMatch(/later/i);
    expect(unavailabilityProblem({ date: "2026-12-05", from: "09:00", to: "11:00" }, range)).toBeNull();
  });

  it("automatic allocation keeps a player's game out of the time they can't play", () => {
    const games = [{ id: "g1", round: 1, pool: null, unitKey: "A", doubles: false, people: ["anna", "bea"], bellsMinutes: null, phase: 0 }] as any;
    const days = [{ date: "2026-12-05", from: "09:00", to: "12:00", courtIds: [1] }] as any;
    const free = planAssumedSchedule({ games, days, singles: 30, doubles: 30, rest: 0 });
    expect(free.slots[0]).toMatchObject({ id: "g1", time: "09:00" });
    const busy = unavailabilityBusy([{ club_member_id: "anna", unavailable_date: "2026-12-05", time_from: "09:00", time_to: "10:30" }]);
    const res = planAssumedSchedule({ games, days, singles: 30, doubles: 30, rest: 0, busy });
    expect(res.slots[0]).toMatchObject({ id: "g1", date: "2026-12-05", time: "10:30" });
  });
});
