import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ life: { format_plan: { days: [] }, answers: { planId: "p", days: [] } } as any, retire: vi.fn().mockResolvedValue(1), writes: [] as any[] }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { beta_lifecycle: mocks.life }, error: null }), single: async () => ({ data: { club_id: "club" }, error: null }),
    update: (value: any) => { mocks.writes.push(value); return chain; }, then: (resolve: any) => Promise.resolve({ error: null }).then(resolve) };
  return chain;
} }));
vi.mock("@/lib/smart-builder/stage-bookings", async (original) => ({ ...await original<typeof import("@/lib/smart-builder/stage-bookings")>(), retirePlanReservations: mocks.retire }));
import { saveDayPlan } from "@/lib/smart-builder/day-plan-store";
it("saving day windows refreshes only the separate day reservation namespace", async () => {
  const day = { date: "2027-01-15", courtIds: ["13"], windows: [{ from: "18:00", to: "20:00" }] };
  await saveDayPlan("t", [day], []);
  expect(mocks.writes[0].beta_lifecycle.format_plan.days).toEqual([{ ...day, courts: "1", venue: "" }]);
  expect(mocks.retire).toHaveBeenCalledWith("club", "p:days", [expect.objectContaining({ externalId: "sbs:p:days:2027-01-15:1800-2000:13", date: day.date, start: "18:00:00", end: "20:00:00" })]);
});