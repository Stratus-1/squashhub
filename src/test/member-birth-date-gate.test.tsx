import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const state = vi.hoisted(() => ({ saved: false, canStore: true, viewing: false, code: "ZAR", symbol: "R", rpc: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "user" }, signOut: vi.fn() }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "member", name: "Player" }, isViewingAs: state.viewing, isLoading: false }) }));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ code: state.code, symbol: state.symbol }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: state.rpc } }));
import { MemberBirthDateGate } from "@/components/MemberBirthDateGate";
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemberBirthDateGate><p>Member page</p></MemberBirthDateGate></QueryClientProvider>);
beforeEach(() => {
  state.saved = false; state.canStore = true; state.viewing = false; state.code = "ZAR"; state.symbol = "R";
  state.rpc.mockReset().mockImplementation(async (fn) => {
    if (fn === "member_birth_date_set") { state.saved = true; return { data: true, error: null }; }
    return { data: { on_record: state.saved, age: 42, can_store: state.canStore }, error: null };
  });
});
describe("mandatory member birth date", () => {
  it("blocks missing saved dates, even if age is derived, without a Later option", async () => {
    show(); await screen.findByRole("heading", { name: "Please enter your date of birth" });
    expect(screen.queryByText("Member page")).toBeNull();
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull();
  });
  it("accepts a six-digit SA ID prefix and saves only the private date", async () => {
    show(); fireEvent.click(await screen.findByRole("button", { name: "First 6 digits of SA ID" }));
    fireEvent.change(screen.getByLabelText("First 6 digits of your SA ID (YYMMDD)"), { target: { value: "800215" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await screen.findByText("Member page");
    expect(state.rpc).toHaveBeenCalledWith("member_birth_date_set", { p_member_id: "member", p_dob: "1980-02-15", p_replace: false });
  });
  it("requires a date, without the SA ID option, outside rand clubs", async () => {
    state.code = "USD"; state.symbol = "$"; show();
    await screen.findByRole("heading", { name: "Please enter your date of birth" });
    expect(screen.queryByRole("button", { name: "First 6 digits of SA ID" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Day of birth"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("Month of birth"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Year of birth"), { target: { value: "1980" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await screen.findByText("Member page");
  });
  it("allows members with a saved date and does not force admin inspection", async () => {
    state.saved = true; const view = show(); await screen.findByText("Member page"); view.unmount();
    state.saved = false; state.viewing = true; show(); expect(screen.getByText("Member page")).toBeInTheDocument();
  });
  it("keeps the page when only a repeat of the check fails, and stays closed when it was never checked", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = () => render(<QueryClientProvider client={client}><MemberBirthDateGate><p>Member page</p></MemberBirthDateGate></QueryClientProvider>);
    state.saved = true; const view = page(); await screen.findByText("Member page"); view.unmount();
    state.rpc.mockImplementation(async () => ({ error: { message: "Load failed" } }));
    page(); await waitFor(() => expect(client.getQueryState(["member-birth-date", "member"])?.status).toBe("error"));
    expect(screen.getByText("Member page")).toBeInTheDocument();
    client.clear(); show(); await screen.findByText(/Could not check your date of birth/);
  });
  it("does not require storage for visitor records that cannot keep a date", async () => {
    state.canStore = false; show(); await screen.findByText("Member page");
  });
  it("keeps the gate closed if saving fails", async () => {
    state.rpc.mockImplementation(async (fn) => fn === "member_birth_date_set" ? { error: { message: "Save failed" } } : { data: { on_record: false, can_store: true } });
    show(); fireEvent.change(await screen.findByLabelText("Day of birth"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("Month of birth"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Year of birth"), { target: { value: "1980" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Save failed"));
    expect(screen.queryByText("Member page")).toBeNull();
  });
});