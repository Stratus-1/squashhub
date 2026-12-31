import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), members: vi.fn(), club: { id: "csir", subdomain: "csi" } }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: mocks.club }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: async () => ({ data: { user: { id: "login" } } }) }, from: () => ({ select: () => ({ eq: mocks.members }) }) } }));
vi.mock("@/lib/contact-sharing", async (original) => ({ ...await original<typeof import("@/lib/contact-sharing")>(), getContactPref: mocks.get, setContactPref: mocks.set }));
import { firstContactSharingDefault, type ContactPref } from "@/lib/contact-sharing";
import { ContactSharingCard, PersonPref } from "@/components/contact/ContactSharingCard";
const fresh: ContactPref = { available: true, name: "Test adult", share: false, age_known: true, minor: false, updated_at: null };
beforeEach(() => { vi.clearAllMocks(); mocks.club = { id: "csir", subdomain: "csi" }; mocks.get.mockResolvedValue(fresh); mocks.set.mockResolvedValue({ ...fresh, updated_at: "2026-12-30", share: true }); });
afterEach(cleanup);
function open(isCsirMember = true) { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PersonPref memberId="test-member" isCsirMember={isCsirMember} /></QueryClientProvider>); }
describe("CSIR first-use contact sharing", () => {
  it("defaults only a known adult with no saved choice", () => {
    expect(firstContactSharingDefault(fresh, true)).toBe(true);
    for (const p of [{ ...fresh, minor: true }, { ...fresh, age_known: false }, { ...fresh, available: false }, { ...fresh, updated_at: undefined }, { ...fresh, updated_at: "saved" }]) expect(firstContactSharingDefault(p, true)).toBe(false);
    expect(firstContactSharingDefault(fresh, false)).toBe(false);
  });
  it("pre-ticks without saving on open, and saves only on click", async () => {
    open(); await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(mocks.set).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(mocks.set).toHaveBeenCalledWith("test-member", expect.objectContaining({ share: true, source: "settings", adultConfirmed: false })));
  });
  it("allows saving No on first use so reopening will not pre-tick it", async () => {
    mocks.set.mockImplementation(async (_id, input) => { const saved = { ...fresh, share: input.share, updated_at: "2026-12-30" }; mocks.get.mockResolvedValue(saved); return saved; });
    open(); await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: /^Save$/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(mocks.set).toHaveBeenCalledWith("test-member", expect.objectContaining({ share: false })));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Save$/ })).toBeDisabled());
    cleanup(); open(); await screen.findByText("Test adult"); expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
  it.each([true, false])("preserves saved choice %s without writes", async (share) => {
    mocks.get.mockResolvedValue({ ...fresh, share, updated_at: "2026-12-30" }); open();
    await screen.findByText("Test adult");
    await waitFor(() => expect(screen.getByRole("checkbox")).toHaveAttribute("aria-checked", String(share)));
    expect(screen.getByRole("button", { name: /^Save$/ })).toBeDisabled(); expect(mocks.set).not.toHaveBeenCalled();
  });
  it("leaves another club's first-use choice unticked", async () => {
    open(false); await screen.findByText("Test adult"); expect(screen.getByRole("checkbox")).not.toBeChecked(); expect(mocks.set).not.toHaveBeenCalled();
  });
  it("prefers the CSIR member row for a person also in another club", async () => {
    mocks.members.mockResolvedValue({ data: [{ id: "other-member", person_id: "person", club_id: "other" }, { id: "csir-member", person_id: "person", club_id: "csir" }] });
    render(<QueryClientProvider client={new QueryClient()}><ContactSharingCard /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(mocks.get).toHaveBeenCalledWith("csir-member"); expect(mocks.get).not.toHaveBeenCalledWith("other-member"); expect(mocks.set).not.toHaveBeenCalled();
  });
  it("does not default a CSIR member while viewing another club", async () => {
    mocks.club = { id: "other", subdomain: "other" };
    mocks.members.mockResolvedValue({ data: [{ id: "csir-member", person_id: "person", club_id: "csir" }] });
    render(<QueryClientProvider client={new QueryClient()}><ContactSharingCard /></QueryClientProvider>);
    await screen.findByText("Test adult"); expect(screen.getByRole("checkbox")).not.toBeChecked(); expect(mocks.set).not.toHaveBeenCalled();
  });
});
