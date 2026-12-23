import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MemberPilotTopNav } from "@/components/MemberPilotTopNav";
import MemberMore from "@/pages/MemberMore";
import { BottomNav } from "@/components/BottomNav";

const mocks = vi.hoisted(() => ({
  flags: {
    bookingsEnabled: true,
    hasLeagues: true,
    tournamentsEnabled: true,
    ladderEnabled: true,
    honestyBarEnabled: true,
    eventsEnabled: true,
    wifiEnabled: false,
    hasAnyAdminAccess: false,
    isAssociation: false,
  },
}));

vi.mock("@/hooks/use-sidebar-flags", () => ({ useSidebarFlags: () => mocks.flags }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: { id: "11111111-1111-1111-1111-111111111111" } }) }));
vi.mock("@/hooks/use-club", () => ({
  useMyClub: () => ({
    data: { club: { id: "11111111-1111-1111-1111-111111111111", name: "Riverside" } },
    isLoading: false,
  }),
}));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/SuperAdminMenu", () => ({ SuperAdminMenu: () => null }));
vi.mock("@/components/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/DashboardWifiCard", () => ({ DashboardWifiCard: () => null }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

function renderNavigation() {
  return render(
    <MemoryRouter>
      <MemberPilotTopNav clubName="Riverside" />
      <MemberMore />
    </MemoryRouter>,
  );
}

describe("Riverside pilot Club Admin access", () => {
  it("opens the existing help panel from More", () => {
    const openHelp = vi.fn();
    window.addEventListener("squashhub:open-help", openHelp);
    render(<MemoryRouter><MemberMore /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Help & support/ }));
    expect(openHelp).toHaveBeenCalledTimes(1);
    window.removeEventListener("squashhub:open-help", openHelp);
  });
  beforeEach(() => {
    mocks.flags.hasAnyAdminAccess = false;
    mocks.flags.isAssociation = false;
    mocks.flags.honestyBarEnabled = true;
  });

  it("shows Club Admin on desktop navigation and in More for authorised members", () => {
    mocks.flags.hasAnyAdminAccess = true;
    renderNavigation();

    const links = screen.getAllByRole("link", { name: /Club Admin/ });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute("href", "/club-admin");
  });

  it("does not show Club Admin to ordinary members", () => {
    renderNavigation();
    expect(screen.queryByRole("link", { name: /Club Admin/ })).not.toBeInTheDocument();
  });

  it("retains the existing association navigation boundary", () => {
    mocks.flags.hasAnyAdminAccess = true;
    mocks.flags.isAssociation = true;
    renderNavigation();
    expect(screen.queryByRole("link", { name: /Club Admin/ })).not.toBeInTheDocument();
  });

  it("keeps the enabled Bar in desktop navigation, More and phone shortcuts", () => {
    render(<MemoryRouter><MemberPilotTopNav clubName="Riverside" /><MemberMore /><BottomNav /></MemoryRouter>);
    const links = screen.getAllByRole("link", { name: /^Bar/ });
    expect(links).toHaveLength(3);
    for (const link of links) expect(link).toHaveAttribute("href", "/honesty-bar");
  });

  it("does not add Bar navigation when the club has Bar disabled", () => {
    mocks.flags.honestyBarEnabled = false;
    render(<MemoryRouter><MemberPilotTopNav clubName="Riverside" /><MemberMore /><BottomNav /></MemoryRouter>);
    expect(screen.queryByRole("link", { name: /^Bar/ })).not.toBeInTheDocument();
  });
});
