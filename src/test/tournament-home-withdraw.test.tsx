import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TournamentInviteActions, TournamentWithdrawalAction } from "@/components/TournamentInviteActions";

const state = vi.hoisted(() => ({
  registration: {} as any, payload: {} as any, rpc: vi.fn(),
}));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "child" }, linkedMembers: [{ id: "parent" }, { id: "child" }] }) }));
vi.mock("@/hooks/use-champ-entry-summary", () => ({ useChampEntrySummary: () => ({ eventLabels: ["Beginners · Singles"], totalDueCents: 0 }) }));
vi.mock("@/hooks/use-champ-fee-tiers", () => ({ useChampFeeTiers: () => null }));
vi.mock("@/components/tournaments/TournamentInviteRegisterDialog", () => ({ TournamentInviteRegisterDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: any[]) => state.rpc(...args) } }));
vi.mock("@/lib/supabase-ext", () => ({ fromExt: (table: string) => {
  const query: any = new Proxy({}, { get: (_, key) => key === "then"
    ? (resolve: any) => Promise.resolve({ data: table === "club_champs_registrations" ? state.registration : {}, error: null }).then(resolve)
    : () => query });
  return query;
} }));

function show(currentHome = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(<QueryClientProvider client={client}><MemoryRouter><Routes>
    <Route path="/" element={currentHome ? <TournamentWithdrawalAction champId="champ" champName="2027 Club Champs" /> : <TournamentInviteActions champ={{ id: "champ", name: "2027 Club Champs", match_type: "singles", start_date: "2027-01-10", end_date: "2027-01-31" }} registrationId="entry" />} />
    <Route path="/i/:token" element={<p>Personal invitation verification</p>} />
  </Routes></MemoryRouter></QueryClientProvider>);
  return invalidate;
}
beforeEach(() => {
  state.registration = { id: "entry", club_member_id: "child", status: "registered", confirmed_at: "2026-12-29", invite_token: "child-private-token", player: { name: "Child Player" } };
  state.payload = { found: true, withdrawals_allowed: true, withdrawal_deadline: "2099-01-10T18:00:00Z", verification_kind: "none" };
  state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string) => {
    if (name === "get_tournament_invite") return { data: state.payload, error: null };
    if (name === "withdraw_tournament_entry_public") state.registration = { ...state.registration, status: "cancelled" };
    return { data: null, error: null };
  });
});
afterEach(cleanup);

describe("Accepted Home invitation withdrawal", () => {
  it("offers the same confirmation in the current Home tournament block", async () => {
    show(true);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect(screen.getByRole("button", { name: "Yes, withdraw" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Keep my entry" }));
    expect(screen.queryByRole("button", { name: "Yes, withdraw" })).toBeNull();
    expect(state.rpc).not.toHaveBeenCalledWith("withdraw_tournament_entry_public", expect.anything());
  });
  it("requires confirmation, keeps the entry on cancel and withdraws the named family member only", async () => {
    const invalidate = show();
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect(screen.getByText("For Child Player")).toBeVisible();
    expect(state.rpc).not.toHaveBeenCalledWith("withdraw_tournament_entry_public", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Keep my entry" }));
    expect(screen.queryByRole("button", { name: "Yes, withdraw" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, withdraw" }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("withdraw_tournament_entry_public", { p_token: "child-private-token", p_verify: null }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["member-home-tournaments"] });
  });
  it.each([
    { withdrawals_allowed: false },
    { withdrawal_deadline: "2020-01-01T00:00:00Z" },
    { revoked: true },
  ])("does not offer withdrawal when the canonical invitation forbids it: %j", async (policy) => {
    state.payload = { ...state.payload, ...policy };
    show();
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("get_tournament_invite", { p_token: "child-private-token" }));
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });
  it("preserves the existing identity verification page when verification is required", async () => {
    state.payload.verification_kind = "phone_last4";
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect(await screen.findByText("Personal invitation verification")).toBeVisible();
    expect(state.rpc).not.toHaveBeenCalledWith("withdraw_tournament_entry_public", expect.anything());
  });
  it("keeps the entry and confirmation available if the server refuses withdrawal", async () => {
    state.rpc.mockImplementation(async (name: string) => name === "get_tournament_invite"
      ? { data: state.payload, error: null }
      : { data: null, error: new Error("Withdrawals are closed") });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, withdraw" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Yes, withdraw" })).toBeEnabled());
    expect(state.registration.status).toBe("registered");
  });
});