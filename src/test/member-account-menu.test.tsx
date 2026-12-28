import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MemberAccountMenu } from "@/components/MemberAccountMenu";
import { computeSpendSummary } from "@/lib/account-charge-gate";

const state = vi.hoisted(() => ({ owing: -120, admin: false, clubs: 1, platform: false, asked: 0, goTo: vi.fn() }));
vi.mock("@/hooks/use-spend-summary", () => ({ useSpendSummary: () => { state.asked += 1; return { data: computeSpendSummary({ currentOwing: state.owing, mandateAllowance: 0, approvedCredit: 0, bookingMin: null, barGated: false }) }; } }));
vi.mock("@/hooks/use-free-lights", () => ({ useFreeLightsMember: () => ({}), clubChargesLightFees: () => false }));
vi.mock("@/components/GoBookBalance", () => ({ useGoBookMemberBalance: () => ({ enabled: false, query: {} }) }));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (n: number, d: number) => `R${n.toFixed(d)}` }) }));
vi.mock("@/hooks/use-sidebar-flags", () => ({ useSidebarFlags: () => ({ honestyBarEnabled: true, hasAnyAdminAccess: state.admin, isAssociation: false }) }));
vi.mock("@/components/TenantSwitcher", () => ({ useWorkspaces: () => {
  const tenants = Array.from({ length: state.clubs }, (_, i) => ({ id: `c${i}`, name: `Club ${i}`, subdomain: `club${i}`, tenant_type: "club", level: "club" }));
  return { tenants, filtered: tenants, search: "", setSearch: vi.fn(), isPlatformAdmin: state.platform, currentClub: { name: "Club 0" }, currentSubdomain: "club0", goToTenant: state.goTo, goToSuperAdmin: vi.fn() };
} }));

const actions = { onProfile: vi.fn(), onSignOut: vi.fn(), onRefresh: vi.fn() };
const open = (props: Partial<Parameters<typeof MemberAccountMenu>[0]> = {}) => {
  render(<MemoryRouter><Routes><Route path="*" element={<MemberAccountMenu name="Sam Example" membership="Adult" memberNumber="M0042" club={{ id: "c0" }} memberId="me" {...actions} {...props} />} /></Routes></MemoryRouter>);
  const asked = state.asked;
  fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  return { asked, sheet: within(screen.getByRole("dialog", { name: "Sam Example" })) };
};

describe("The menu under your picture", () => {
  beforeEach(() => { vi.clearAllMocks(); Object.assign(state, { owing: -120, admin: false, clubs: 1, platform: false, asked: 0 }); });

  it("says who you are and what you have, and asks nothing before it is opened", () => {
    const { asked, sheet } = open();
    expect(asked).toBe(0);
    expect(sheet.getByText("Adult, member 0042")).toBeVisible();
    expect(sheet.getByText("R120.00")).toBeVisible();
    expect(sheet.getByRole("link", { name: "Top up credit" })).toHaveAttribute("href", "/my-account");
  });

  it("keeps every place and action the old menu had", () => {
    const { sheet } = open({ withTheme: true });
    expect(sheet.getAllByRole("listitem").map((row) => row.querySelector("b")?.textContent)).toEqual(["Account", "Profile", "Settings", "Help & Tutorials", expect.stringMatching(/^(Light|Dark) mode$/), "Refresh", "Log out"]);
    expect(sheet.getByRole("link", { name: /Settings/ })).toHaveAttribute("href", "/settings");
    expect(sheet.getByRole("link", { name: /Help/ })).toHaveAttribute("href", "/help");
    fireEvent.click(sheet.getByRole("button", { name: /Log out/ }));
    expect(actions.onSignOut).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows an uploaded picture in the top bar and in the menu, and a person when it cannot load", () => {
    open({ avatarUrl: "https://example.test/me.jpg" });
    const pictures = document.querySelectorAll('img[src="https://example.test/me.jpg"]');
    expect(pictures).toHaveLength(2);
    expect(document.querySelector("[data-person]")).toBeNull();
    pictures.forEach((picture) => fireEvent.error(picture));
    expect(document.querySelectorAll("[data-person=man]")).toHaveLength(2);
  });

  it.each([["Female", "woman"], ["male", "man"], [null, "man"], ["", "man"]])("draws a person without a picture by the gender in the record: %s", (gender, person) => {
    open({ gender });
    expect(document.querySelectorAll(`[data-person=${person}]`)).toHaveLength(2);
  });

  it("opens the profile and closes itself", () => {
    const { sheet } = open();
    fireEvent.click(sheet.getByRole("button", { name: /Profile/ }));
    expect(actions.onProfile).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a debt in both places, and leaves out what is not known", () => {
    state.owing = 450;
    const { sheet } = open({ membership: undefined, onRefresh: undefined });
    expect(sheet.getByText("Member 0042")).toBeVisible();
    expect(sheet.getByText("Nothing available to spend")).toBeVisible();
    expect(sheet.getByText("R450.00 owing")).toHaveClass("is-due");
    expect(sheet.queryByText("Refresh")).toBeNull();
  });

  it("offers Club Admin to admins only, and other clubs only to people who have them", () => {
    state.admin = true; state.clubs = 2;
    const { sheet } = open();
    expect(sheet.getByRole("link", { name: /Club Admin/ })).toHaveAttribute("href", "/club-admin");
    expect(sheet.queryByText("Club 1")).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: /Switch club/ }));
    expect(sheet.queryByText("Super Admin")).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: /Club 1/ }));
    expect(state.goTo).toHaveBeenCalledWith("club1");
  });
});
