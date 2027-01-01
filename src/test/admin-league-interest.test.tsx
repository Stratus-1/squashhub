import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberLeagueInterest } from "@/components/club-admin/MemberLeagueInterest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: mocks.rpc }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: mocks.error } }));
function show(answer: "yes" | "no" | "unanswered", canManage = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemberLeagueInterest memberId="member" clubId="club"
    response={{ club_member_id: "member", season: 2027, answer }} canManage={canManage} /></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); mocks.rpc.mockResolvedValue({ error: null }); });
describe("admin league interest", () => {
  it.each(["yes", "no", "unanswered"] as const)("shows the distinct %s answer without saving on open", answer => {
    show(answer);
    const checkbox = screen.getByRole("checkbox", { name: "Play league in 2027?" });
    expect(checkbox).toHaveAttribute("aria-checked", answer === "unanswered" ? "mixed" : answer === "yes" ? "true" : "false");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save league answer" })).toBeDisabled();
  });
  it("saves only the named member's Yes after explicit confirmation", async () => {
    show("unanswered");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(mocks.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save league answer" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("set_league_interest", { _club_member_id: "member", _interested: true }));
  });
  it("saves No using the same existing answer action, not the active-player field", async () => {
    show("yes"); fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Save league answer" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("set_league_interest", { _club_member_id: "member", _interested: false }));
  });
  it("keeps view-only access read-only", () => {
    show("yes", false);
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save league answer" })).not.toBeInTheDocument();
  });
  it("retains the saved answer and reports a refused save", async () => {
    mocks.rpc.mockResolvedValue({ error: new Error("Not allowed") });
    show("no"); fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Save league answer" }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Not allowed"));
    expect(screen.getByText(/Saved answer: No/)).toBeInTheDocument();
  });
});