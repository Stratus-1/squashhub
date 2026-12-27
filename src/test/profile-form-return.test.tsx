import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Profile from "@/pages/Profile";

const state = vi.hoisted(() => ({ saving: Promise.resolve() as Promise<void> }));
const login = vi.hoisted(() => ({ id: "login", name: "Sam Example", phone: "" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: login }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: null }) }));
vi.mock("@/hooks/use-data", () => ({ useProfile: () => ({ data: login, isLoading: false }) }));
vi.mock("@/hooks/use-club", async (original) => ({ ...(await original<object>()), useMyClub: () => ({ data: null }), useMyClubMember: () => ({ data: null, isLoading: false }), useFeeCategories: () => ({ data: [] }) }));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: String }) }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useHasCapability: () => false }));
vi.mock("@/components/ChangePasswordCard", () => ({ ChangePasswordCard: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async () => ({ data: null, error: null }), from: () => ({ update: () => ({ eq: async () => { await state.saving; return { error: null }; } }) }) } }));

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const open = (form: string) => render(
  <HelmetProvider><QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/before", "/home", { pathname: "/profile", search: form, state: { backgroundLocation: { pathname: "/home" } } }]}>
      <Where /><Shown />
    </MemoryRouter>
  </QueryClientProvider></HelmetProvider>);
const Shown = () => useLocation().pathname === "/profile" ? <Profile /> : null;
const where = () => screen.getByTestId("where").textContent;

describe("Leaving the profile form", () => {
  beforeEach(() => { state.saving = Promise.resolve(); });

  it.each(["Save", "Cancel"])("goes straight back after %s when a reminder opened it", async (button) => {
    open("?edit=1");
    fireEvent.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(where()).toBe("/home"));
  });

  it("goes back once when it is closed while still saving", async () => {
    let saved = () => {};
    state.saving = new Promise((done) => { saved = done; });
    open("?edit=1");
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await screen.findByText("Saving…");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(where()).toBe("/home"));
    await act(async () => { saved(); await new Promise((done) => setTimeout(done, 30)); });
    expect(where()).toBe("/home");
  });

  it("shows the details again when the member opened the form from there", async () => {
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
    expect(where()).toBe("/profile");
  });
});
