import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MemberPilotTopNav } from "@/components/MemberPilotTopNav";
import MemberMore from "@/pages/MemberMore";
import { BottomNav } from "@/components/BottomNav";

const mocks = vi.hoisted(() => ({
  invitations: [] as { invitation_member_id: string; status: string; can_reply: boolean }[],
  contextClub: { id: "11111111-1111-1111-1111-111111111111" } as { id: string } | null,
  membershipClub: { id: "11111111-1111-1111-1111-111111111111", name: "Riverside" } as { id: string; name: string } | null,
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
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: mocks.contextClub }) }));
vi.mock("@/hooks/use-club", () => ({
  useMyClub: () => ({
    data: mocks.membershipClub ? { club: mocks.membershipClub } : null,
    isLoading: false,
  }),
}));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "me" } }) }));
vi.mock("@/hooks/use-event-invitations", () => ({ useEventInvitations: () => ({ data: mocks.invitations }) }));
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
    mocks.contextClub = { id: "11111111-1111-1111-1111-111111111111" };
    mocks.membershipClub = { id: "11111111-1111-1111-1111-111111111111", name: "Riverside" };
    mocks.flags.hasAnyAdminAccess = false;
    mocks.flags.isAssociation = false;
    mocks.flags.honestyBarEnabled = true;
  });

  it("keeps More reachable on the root address using the member's Riverside club", () => {
    mocks.contextClub = null;
    render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^More$/ })).toHaveAttribute("href", "/more");
    expect(screen.queryByRole("link", { name: /^Profile$/ })).not.toBeInTheDocument();
  });

  it("updates the root phone menu when the membership club finishes loading", () => {
    mocks.contextClub = null;
    mocks.membershipClub = null;
    const view = render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.queryByRole("link", { name: /^More$/ })).not.toBeInTheDocument();
    mocks.membershipClub = { id: "11111111-1111-1111-1111-111111111111", name: "Riverside" };
    view.rerender(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^More$/ })).toHaveAttribute("href", "/more");
  });

  it("retains the tenant club fallback while membership data is unavailable", () => {
    mocks.membershipClub = null;
    render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^More$/ })).toHaveAttribute("href", "/more");
  });

  it("gives every club the More shortcut on phones and leaves associations unchanged", () => {
    mocks.contextClub = null;
    mocks.membershipClub = { id: "another-club", name: "Another club" };
    const { unmount } = render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^More$/ })).toHaveAttribute("href", "/more");
    unmount();

    mocks.membershipClub = { id: "an-association", name: "An association", tenant_type: "association" } as typeof mocks.membershipClub;
    render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^Profile$/ })).toHaveAttribute("href", "/profile");
    expect(screen.queryByRole("link", { name: /^More$/ })).not.toBeInTheDocument();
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

  it("places More after Bar and Club Admin in the desktop menu", () => {
    mocks.flags.hasAnyAdminAccess = true;
    render(<MemoryRouter><MemberPilotTopNav clubName="Riverside" /></MemoryRouter>);
    const labels = screen.getByRole("navigation", { name: "Member sections" })
      .querySelectorAll("a");
    expect(Array.from(labels).map((link) => link.textContent?.trim())).toEqual([
      "Home", "Courts", "Account", "Bar", "Club Admin", "More",
    ]);
  });

  it("retains the existing association navigation boundary", () => {
    mocks.flags.hasAnyAdminAccess = true;
    mocks.flags.isAssociation = true;
    renderNavigation();
    expect(screen.queryByRole("link", { name: /Club Admin/ })).not.toBeInTheDocument();
  });

  it("says in More how many invitations wait for an answer", () => {
    mocks.invitations = [{ invitation_member_id: "me", status: "invited", can_reply: true }, { invitation_member_id: "me", status: "invited", can_reply: false }, { invitation_member_id: "me", status: "confirmed", can_reply: true }];
    render(<MemoryRouter><MemberMore /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /^Events/ })).toHaveTextContent("1 to answer");
    mocks.invitations = [];
  });

  it("keeps every More destination and its existing menu name in the new groups", () => {
    render(<MemoryRouter><MemberMore /></MemoryRouter>);
    for (const title of ["Play", "Club", "You"]) expect(screen.getByRole("heading", { name: title })).toBeVisible();
    const links = [
      ["Leagues", "/league-games"], ["Tournaments", "/tournaments"], ["Score a Match", "/match-marker"],
      ["Club Ladderboard", "/ladder"], ["Stats", "/analytics"], ["Bar / POS", "/honesty-bar"],
      ["Events", "/events"], ["Club documents", "/club-documents"], ["Updates from SquashHub", "/updates"],
      ["Profile", "/profile"], ["Settings", "/settings"],
    ] as const;
    for (const [label, href] of links) {
      expect(screen.getByRole("link", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })).toHaveAttribute("href", href);
    }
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
