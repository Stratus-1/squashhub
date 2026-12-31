import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { saveLifecycle, loadLifecycle } from "@/lib/smart-builder/step-handover";
import { TournamentOrganiserField } from "@/components/smart-builder/TournamentOrganiserField";
import { bookableSlots } from "@/lib/smart-builder/stage-bookings";

const state = vi.hoisted(() => ({ life: null as any, updates: [] as any[], bookings: [] as any[], bookingUpdates: [] as any[], linked: [] as any[], ids: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  const chain: any = {
    select: () => chain, eq: () => chain, neq: () => chain, order: () => chain, range: () => chain, like: () => chain, is: () => chain,
    in: (_key: string, ids: string[]) => { if (table === "bookings") state.ids = ids; return chain; },
    update: (arg: any) => { if (table === "bookings") state.bookingUpdates.push(arg); else { state.life = arg.beta_lifecycle; state.updates.push(arg); } return chain; },
    maybeSingle: () => Promise.resolve({ data: { beta_lifecycle: state.life }, error: null }),
    single: () => Promise.resolve({ data: { club_id: "riverside" }, error: null }),
    then: (resolve: any) => Promise.resolve({ data: table === "bookings" ? state.bookings : table === "club_champs_matches" ? state.linked : table === "club_members" ? [{ id: "committee", name: "Committee member", club_id: "riverside" }] : [], error: null }).then(resolve),
  };
  return chain;
}, rpc: vi.fn() } }));

describe("organiser persistence and permission separation", () => {
  beforeEach(() => { state.life = null; state.updates = []; state.bookings = []; state.bookingUpdates = []; state.linked = []; state.ids = []; });
  it("saves refreshed schedule copies and retires only untouched future tournament reservations", async () => {
    const old = { id: "old", name: "Rounds", unit: "Mens A", phase: "main", mode: "scheduled", date: "2099-01-12", from: "18:00", to: "20:30", courtIds: ["13"] };
    state.life = { stage: "running", completed: [], answers: { planId: "p", stages: [old] }, format_plan: { stages: [old] } };
    const row = { id: "obsolete", external_id: "sbs:p:old:13", date: old.date, start_time: "18:00:00", end_time: "20:30:00", court_id: 13, user_id: null, club_member_id: null };
    state.bookings = [row, { ...row, id: "member", club_member_id: "member" }, { ...row, id: "linked" }, { ...row, id: "carved", end_time: "19:00:00" }, { ...row, id: "day", external_id: "sbs:p:days:d:13" }];
    state.linked = [{ booking_id: "linked" }];
    const round = { ...old, id: "r1", name: "Round 1", mode: "play_by", deadline: "2099-01-16" };
    await saveLifecycle("champs", { ...state.life, answers: { planId: "p", stages: [old, round] } });
    expect(state.life.answers.stages).toEqual([{ ...round, date: "", from: "", to: "", courtIds: [], extraDays: [] }]);
    expect(state.life.format_plan.stages).toEqual(state.life.answers.stages);
    expect(state.bookingUpdates).toEqual([{ status: "cancelled" }]);
    expect(state.ids).toEqual(["obsolete"]);
  });
  it("includes a committee member with no tournament permission in the choices without writing permissions", async () => {
    const onChange = vi.fn();
    const view = render(<TournamentOrganiserField clubId="riverside" value={{ memberId: "committee", name: "Old name" }} existing onChange={onChange} />);
    await waitFor(() => expect(view.getByRole("combobox").textContent).toContain("Committee member"));
    expect(onChange).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });
  it("removing a saved block releases only its unused slots and retains shared and player bookings", async () => {
    const first = { date: "2099-01-12", from: "18:00", to: "20:00", courtIds: ["13"] };
    const second = { ...first, date: "2099-01-14" };
    const stage = { id: "r1", name: "Round 1", unit: "Mens A", mode: "play_by", date: "", from: "", to: "", courtIds: [], deadline: "2099-01-16", courtBlockMinutes: 30, courtBlocks: [first, second] };
    const shared = { ...stage, id: "r2", unit: "Mens B", courtBlocks: [{ ...first, from: "19:00" }] };
    state.life = { stage: "running", completed: [], answers: { planId: "p", stages: [stage, shared] } };
    state.bookings = bookableSlots("p", [stage, shared]).map(s => ({ id: s.externalId, external_id: s.externalId, date: s.date, start_time: s.start, end_time: s.end, court_id: s.courtId, user_id: null, club_member_id: null }));
    const player = state.bookings.find(r => r.start_time === "18:00:00");
    state.linked = [{ booking_id: player.id }];
    await saveLifecycle("champs", { ...state.life, answers: { planId: "p", stages: [{ ...stage, courtBlocks: [second] }, shared] } });
    expect(state.ids).toEqual(["sbs:p:player-block:2099-01-12:13:18:30:00:30"]);
    expect(state.bookingUpdates).toEqual([{ status: "cancelled" }]);
    expect(state.life.answers.stages[0].courtBlocks).toEqual([second]);
  });
  it("reads the saved organiser back with the tournament answers without changing other lifecycle settings", async () => {
    const organiser = { memberId: "kaylee", name: "Kaylee Hunt" };
    await saveLifecycle("champs", { stage: "running", completed: ["planning"], draw_notify: false, answers: { organiser, name: "Club Champs" } });
    expect((await loadLifecycle("champs"))?.answers?.organiser).toEqual(organiser);
    expect(state.life.draw_notify).toBe(false);
    expect(state.life.stage).toBe("running");
  });
  it("stores explicit clearing as null across a lifecycle save and read", async () => {
    await saveLifecycle("champs", { stage: "planning", completed: [], answers: { organiser: null } });
    expect((await loadLifecycle("champs"))?.answers?.organiser).toBeNull();
  });
});