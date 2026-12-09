import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClubInfoTab } from "@/components/club-admin/ClubInfoTab";

const state = vi.hoisted(() => ({ applies: true, canManage: true, superAdmin: false, save: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-club", () => ({
  useUpdateClub: () => ({ isPending: false }),
  useClubMembers: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-free-lights", () => ({
  useFreeLightsClub: () => ({ data: { applies: state.applies, office_bearers: false } }),
  useFreeLightsCanManage: () => ({ data: state.canManage }),
  useFreeLightsView: () => ({ show: state.applies || state.superAdmin, dormant: !state.applies && state.superAdmin }),
  useFreeLightsSuperAdmin: () => state.superAdmin,
  useSaveFreeLightsClub: () => ({ isPending: false, mutateAsync: state.save }),
}));
vi.mock("@/components/club-admin/ClubQrShareCard", () => ({ ClubQrShareCard: () => null }));
afterEach(() => { cleanup(); state.applies = true; state.canManage = true; state.superAdmin = false; state.save.mockReset(); });

function openOfficeBearers() {
  render(<ClubInfoTab club={{ name: "Test club" } as any} clubId="test-club" />);
  fireEvent.click(screen.getByRole("button", { name: /Office bearers/ }));
}

describe("office bearer free-light controls", () => {
  it("lets a server-authorized manager use the control without editing the office assignments", () => {
    state.save.mockResolvedValue(undefined);
    openOfficeBearers();
    const tick = screen.getByRole("checkbox", { name: "Office bearers: free court lights" });
    expect(tick).toBeEnabled();
    fireEvent.click(tick);
    expect(state.save).toHaveBeenCalledWith({ office_bearers: true });
  });
  it("shows the setting but does not allow changes without server permission", () => {
    state.canManage = false;
    openOfficeBearers();
    const tick = screen.getByRole("checkbox", { name: "Office bearers: free court lights" });
    expect(tick).toBeDisabled();
    fireEvent.click(tick);
    expect(state.save).not.toHaveBeenCalled();
  });
  it("does not offer free lights at clubs without applicable light fees", () => {
    state.applies = false;
    openOfficeBearers();
    expect(screen.queryByRole("checkbox", { name: "Office bearers: free court lights" })).not.toBeInTheDocument();
    expect(state.save).not.toHaveBeenCalled();
  });
  it("shows a Super Admin the control at a club without light fees, marked as not in use yet", () => {
    state.applies = false; state.superAdmin = true;
    state.save.mockResolvedValue(undefined);
    openOfficeBearers();
    const tick = screen.getByRole("checkbox", { name: "Office bearers: free court lights" });
    expect(tick).toBeEnabled();
    expect(screen.getByText(/Not in use at this club yet/)).toBeInTheDocument();
    fireEvent.click(tick);
    expect(state.save).toHaveBeenCalledWith({ office_bearers: true });
  });
});
