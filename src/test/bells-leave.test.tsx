import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemberFrame } from "@/lib/member-frame";
import BellsMarker from "@/pages/BellsMarker";

const state = vi.hoisted(() => ({ navigate: vi.fn(), rpc: vi.fn(), match: null as any, qc: { invalidateQueries: vi.fn(), setQueryData: vi.fn() } }));
vi.mock("@/contexts/MatchDayDevice", () => ({ useMatchDayDevice: () => null, useMdNavigate: () => state.navigate }));
vi.mock("react-router-dom", async original => ({ ...await original<object>(), useParams: () => ({ matchId: "match" }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => state.qc, useQuery: ({ queryKey }: any) => ({ data: queryKey[0] === "bells-match" ? state.match : queryKey[0] === "club-champ-matches" ? [] : null, isLoading: false, isError: false }) }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: (...args: any[]) => state.rpc(...args) }));
vi.mock("@/hooks/use-club", () => ({ useIsSuperAdmin: () => false }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ isAdmin: false, activeMember: { name: "Sam" } }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/hooks/use-champ-marker-lock", () => ({ useChampMarkerHeartbeat: () => {} }));
vi.mock("@/components/PageHeader", () => ({ PageHeader: ({ onBack }: any) => <button aria-label="Back" onClick={onBack ?? (() => state.navigate(-1))}>Back</button> }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/tournaments/NoShowInjuredDialog", () => ({ NoShowInjuredDialog: () => null }));
vi.mock("@/components/marker/DoublesServeSetup", () => ({ DoublesServeSetup: () => null }));

beforeEach(() => {
  vi.useFakeTimers(); state.navigate.mockReset(); state.rpc.mockReset().mockResolvedValue({ error: null });
  state.match = { id: "match", champ_id: "champ", group_number: 1, status: "in_progress", side_a_points: 7, side_b_points: 4, bell_paused_seconds: 500, bell_ends_at: null, player_a: { name: "Sam" }, player_b: { name: "Pat" }, champ: { name: "Test", scoring_mode: "time_capped_points", match_duration_minutes: 30 } };
});
afterEach(() => vi.useRealTimers());
const open = () => render(<MemberFrame.Provider value={true}><BellsMarker /></MemberFrame.Provider>);

it("does not sync scores when a member only opens and leaves the page", async () => {
  open(); await act(async () => { vi.advanceTimersByTime(600); });
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await act(async () => {});
  expect(state.rpc).not.toHaveBeenCalled();
  expect(state.navigate).toHaveBeenCalledTimes(1);
});
it("saves the last added point before the top Back leaves", async () => {
  open(); fireEvent.click(screen.getByRole("button", { name: "Add point to Sam" }));
  state.rpc.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await act(async () => {});
  expect(state.rpc).toHaveBeenCalledWith("sync_bells_match_state", expect.objectContaining({ _side_a_points: 8, _side_b_points: 4 }));
  expect(state.navigate).toHaveBeenCalledTimes(1);
});
it("stays on the scorer when the final live save fails", async () => {
  open(); fireEvent.click(screen.getByRole("button", { name: "Add point to Sam" }));
  state.rpc.mockResolvedValue({ error: { message: "No connection" } });
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await act(async () => {});
  expect(state.navigate).not.toHaveBeenCalled();
});
it("a double Back while saving submits only once and waits for the save", async () => {
  open(); fireEvent.click(screen.getByRole("button", { name: "Add point to Sam" }));
  let finish!: (value: any) => void;
  state.rpc.mockClear().mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(state.rpc).toHaveBeenCalledTimes(1); expect(state.navigate).not.toHaveBeenCalled();
  await act(async () => { finish({ error: null }); });
  expect(state.navigate).toHaveBeenCalledTimes(1);
});

it("preserves the legacy non-member leave save", async () => {
  render(<MemberFrame.Provider value={false}><BellsMarker /></MemberFrame.Provider>);
  fireEvent.click(screen.getByRole("button", { name: "Back to tournaments" }));
  await act(async () => {});
  expect(state.rpc).toHaveBeenCalledWith("sync_bells_match_state", expect.objectContaining({ _side_a_points: 7, _side_b_points: 4, _patch_timer: true }));
  expect(state.navigate).toHaveBeenCalledWith("/tournaments", { replace: true });
});
