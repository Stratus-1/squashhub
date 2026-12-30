import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ writes: [] as any[], rows: [] as any[], filters: [] as any[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  let date: string | undefined;
  const chain: any = { select: () => chain, eq: (...args: any[]) => { state.filters.push(args); if (args[0] === "date") date = args[1]; return chain; }, like: () => chain, lt: () => chain, gt: () => chain, in: () => chain, is: () => chain,
    upsert: (data: any) => { state.writes.push(data); return chain; }, update: (data: any) => { state.writes.push(data); return chain; },
    then: (resolve: any) => Promise.resolve({ data: table === "bookings" ? state.rows.filter(r => !date || r.date === date) : [], error: null }).then(resolve) };
  return chain;
} } }));
import { bookableSlots, bookPlanSlots, slotsForPlayerBlock } from "@/lib/smart-builder/stage-bookings";
beforeEach(() => { state.writes = []; state.rows = []; state.filters = []; });
it("explicitly reserves member-less tournament slots under the recognised championship label", async () => {
  const slots = bookableSlots("p", [{ id: "r1", name: "Round 1", mode: "play_by", date: "", from: "", to: "", courtIds: [], deadline: "2099-01-16", courtBlockMinutes: 30, courtBlocks: [{ date: "2099-01-15", from: "18:00", to: "19:00", courtIds: ["13"] }] }]);
  const result = await bookPlanSlots("club", "p", "CSIR Champs", slots);
  expect(result).toEqual({ booked: 2, conflicts: [], removed: 0 });
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toMatchObject({ club_id: "club", court_id: 13, user_id: null, club_member_id: null, source: "club_event", external_booker_name: "Club Championships — CSIR Champs", start_time: "18:00:00", end_time: "18:30:00" });
  expect(state.writes[1]).toMatchObject({ start_time: "18:30:00", end_time: "19:00:00" });
  expect(state.filters).toContainEqual(["club_id", "club"]);
});
it("booking one block retains another block's reservations and writes only the selected evening", async () => {
  const first = { date: "2099-01-15", from: "18:00", to: "19:00", courtIds: ["13"] };
  const slots = bookableSlots("p", [{ id: "r1", name: "Round 1", mode: "play_by", date: "", from: "", to: "", courtIds: [], deadline: "2099-01-16", courtBlockMinutes: 30, courtBlocks: [first, { ...first, date: "2099-01-16" }] }]);
  state.rows = slots.filter(s => s.date === "2099-01-16").map(s => ({ id: s.externalId, external_id: s.externalId, date: s.date, start_time: s.start, end_time: s.end, court_id: s.courtId, user_id: null, club_member_id: null }));
  // Mock overlap reads are empty; retirement reads retain the already-booked second evening.
  const result = await bookPlanSlots("club", "p", "Champs", slotsForPlayerBlock(slots, first), slots);
  expect(result.removed).toBe(0);
  expect(state.writes.filter(w => w.status === "cancelled")).toEqual([]);
  expect(state.writes.filter(w => w.external_id).map(w => w.date)).toEqual(["2099-01-15", "2099-01-15"]);
});