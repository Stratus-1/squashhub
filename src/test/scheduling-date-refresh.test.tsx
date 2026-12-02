import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SchedulingPreferencesSection } from "@/components/smart-builder/SchedulingPreferencesSection";

const mocks = vi.hoisted(() => ({ load: vi.fn(), plan: vi.fn(), query: vi.fn() }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: mocks.query }));
vi.mock("@/lib/tournaments/formal-stage-schedule", () => ({
  loadTimedContext: mocks.load, loadPlanSteps: async () => [],
  planTimedSchedule: mocks.plan, prefsApplicable: () => true,
  findStep: () => null, timedGameFromRow: (row: unknown) => row,
  scheduleTimedRounds: vi.fn(),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("saved playing-day refresh", () => {
  it("replans without 1 and 2 December after their removal is saved", async () => {
    const prefs = { rest: "none", courts: "any", categoryCourts: [] };
    const days = [1, 2, 3, 4, 5].map((d) => ({ date: `2026-12-0${d}`, from: "18:00", to: "21:30", courtIds: [1] }));
    mocks.load.mockResolvedValueOnce({ days, prefs, minutes: 40, bells: false })
      .mockResolvedValueOnce({ days: days.slice(2), prefs, minutes: 40, bells: false });
    const query = { select: () => query, in: () => Promise.resolve({ data: [] }), eq: () => Promise.resolve({ data: [] }) };
    mocks.query.mockReturnValue(query);
    mocks.plan.mockReturnValue({ required: 60, issues: [], notes: [] });
    const props = { tournamentId: "riverside-event", categories: [], previewGames: [{ id: "game" }] as any, useSaved: false };
    const { rerender } = render(<SchedulingPreferencesSection {...props} reloadKey={0} />);
    await waitFor(() => expect(mocks.plan).toHaveBeenCalled());
    expect(mocks.plan.mock.calls.at(-1)?.[0].days.map((d: any) => d.date)).toEqual(days.map((d) => d.date));
    rerender(<SchedulingPreferencesSection {...props} reloadKey={1} />);
    await waitFor(() => expect(mocks.plan.mock.calls.at(-1)?.[0].days.map((d: any) => d.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]));
    expect(mocks.load).toHaveBeenCalledTimes(2);
  });
});