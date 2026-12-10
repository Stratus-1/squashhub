import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClubInfoTab } from "@/components/club-admin/ClubInfoTab";

const state = vi.hoisted(() => ({ applies: true, superAdmin: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-club", () => ({
  useUpdateClub: () => ({ isPending: false }),
  useClubMembers: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-free-lights", () => ({
  useFreeLightsView: () => ({ show: state.applies || state.superAdmin, dormant: !state.applies && state.superAdmin }),
}));
vi.mock("@/components/club-admin/ClubQrShareCard", () => ({ ClubQrShareCard: () => null }));
afterEach(() => { cleanup(); state.applies = true; state.superAdmin = false; });

function openOfficeBearers() {
  render(<QueryClientProvider client={new QueryClient()}><ClubInfoTab club={{ name: "Test club" } as any} clubId="test-club" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /Office bearers/ }));
}

// Fees is the only place that decides free court lights; the office bearers screen only points there.
describe("office bearers screen and free court lights", () => {
  it("has no free-lights tick and points to Fees", () => {
    openOfficeBearers();
    expect(screen.queryByRole("checkbox", { name: /free court lights/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Set under Fees/)).toBeInTheDocument();
  });
  it("says nothing about free lights at clubs without light fees", () => {
    state.applies = false;
    openOfficeBearers();
    expect(screen.queryByText(/Set under Fees/)).not.toBeInTheDocument();
  });
  it("shows a Super Admin the pointer at a club without light fees, marked as not in use yet", () => {
    state.applies = false; state.superAdmin = true;
    openOfficeBearers();
    expect(screen.getByText(/Set under Fees/)).toBeInTheDocument();
    expect(screen.getByText(/Not in use at this club yet/)).toBeInTheDocument();
  });
});
