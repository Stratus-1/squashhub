import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LeagueStatus } from "@/lib/leagues/league-status";

const state = vi.hoisted(() => ({ viewing: false, due: true, rpc: vi.fn(), status: null as LeagueStatus | null, club: null as any }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "user" }, signOut: vi.fn() }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "member", name: "Player" }, isViewingAs: state.viewing, isLoading: false }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.club }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null }) }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: state.rpc }));
import { MemberLeagueInterestGate } from "@/components/MemberLeagueInterestGate";

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemberLeagueInterestGate><p>Member page</p></MemberLeagueInterestGate></QueryClientProvider>);

beforeEach(() => {
  state.viewing = false;
  state.club = null;
  state.due = true;
  state.status = { active: false, season: null, teams: [], interest_season: 2027, interested: false, interest_response_season: null, interest_confirmation_due: true };
  state.rpc.mockReset().mockImplementation(async (fn, args) => {
    if (fn === "set_league_interest") {
      state.status = { ...state.status!, interested: args._interested, interest_response_season: 2027, interest_confirmation_due: false };
      return { data: args._interested ? 2027 : null, error: null };
    }
    return { data: state.status, error: null };
  });
});

describe("annual league interest confirmation", () => {
  it("lets club members use the shared pop-up instead of the full-page gate", async () => {
    state.club = { id: "club", tenant_type: "club" };
    show();
    await screen.findByText("Member page");
    expect(screen.queryByRole("heading", { name: "Would you like to play league in 2027?" })).toBeNull();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("keeps the original gate for associations", async () => {
    state.club = { id: "association", tenant_type: "association" };
    show();
    expect(await screen.findByRole("heading", { name: "Would you like to play league in 2027?" })).toBeVisible();
  });

  it("asks for the shown season and Yes records the existing interest tick", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Yes, I would like to play" }));
    await screen.findByText("Member page");
    expect(state.rpc).toHaveBeenCalledWith("set_league_interest", { _club_member_id: "member", _interested: true });
  });

  it("No is a saved answer, not the same as leaving the question unanswered", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "No, not this year" }));
    await screen.findByText("Member page");
    expect(state.rpc).toHaveBeenCalledWith("set_league_interest", { _club_member_id: "member", _interested: false });
  });

  it("does not ask before the response is due or after an earlier response", async () => {
    state.status = { ...state.status!, interest_confirmation_due: false };
    show();
    await screen.findByText("Member page");
    expect(screen.queryByRole("heading", { name: "Would you like to play league in 2027?" })).toBeNull();
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("does not force the question during admin view-as", async () => {
    state.viewing = true;
    show();
    await screen.findByText("Member page");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("keeps the question open and explains a failed save", async () => {
    state.rpc.mockImplementation(async (fn) => fn === "set_league_interest" ? { error: { message: "Save failed" } } : { data: state.status, error: null });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "No, not this year" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Save failed"));
    expect(screen.queryByText("Member page")).toBeNull();
  });

  it("offers retry and sign-out when the yearly status cannot be read", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "Read failed" } });
    show();
    await screen.findByText("Could not check your league preference. Please try again.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(screen.queryByText("Member page")).toBeNull();
  });
});
