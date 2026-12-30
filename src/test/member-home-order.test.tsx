import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { homeSections } from "@/components/MemberHomeOrder";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { RiversideMemberHome, RiversideMemberHomeLive } from "@/components/RiversideMemberHome";
import type { MemberHomeData } from "@/hooks/use-member-home";
import { southernAfricaToday } from "@/lib/member-pilot";
import { EMPTY_PREFS, type MenuPrefs } from "@/lib/menu-order";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
const all = ["courts", "playing", "agenda", "club", "account"] as const;
const prefs = (sections: string[], hidden: string[] = []): MenuPrefs => ({ groups: { sections }, hidden });
const saved = (sections: string[], hidden: string[] = [], courts: string[] = []) => ({ groups: { sections, courts }, hidden });
const data = { clubId: "c", memberId: "me", matchInfo: undefined, partnerBookings: [], invitations: [], openEvents: [], openTournaments: [], enteredTournaments: [], finishedTournaments: [], clubTournaments: [], invitedTournaments: [], league: { weeks: [] } } as unknown as MemberHomeData;
const onOrder = vi.fn();
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ linkedMembers: [{ id: "me" }, { id: "child" }] }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ suspended: false, blocks: [] }) }));
vi.mock("@/hooks/use-member-home", () => ({ useMemberHome: () => data }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/components/FamilyQuestions", () => ({ FamilyQuestions: () => null }));
const home = (order: MenuPrefs = EMPTY_PREFS, bookingsEnabled = true, homeData = data) => (
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <RiversideMemberHome club={{}} clubId="c" memberId="me" bookingsEnabled={bookingsEnabled} bookings={[]} fixtures={[]} data={homeData} order={order} onOrder={onOrder}
      notices={<HomeNotice id="n" priority={1} title="Notice" />} moreNotices={<p>More prompts</p>} accountSlot={<p>Balance</p>} courtSlot={(before) => <section aria-label="Court bookings">{before}<h2>Courts</h2></section>} />
  </MemoryRouter></QueryClientProvider>
);
const parts = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent).filter((name) => ["Courts", "You’re playing in", "Coming up for you", "At the club", "Account"].includes(name!));
const rows = () => screen.getAllByRole("listitem").map((row) => row.querySelector("strong")!.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("The order of the member Home", () => {
  beforeEach(() => { onOrder.mockReset().mockResolvedValue(undefined); vi.mocked(toast.error).mockClear(); });

  it("starts with the courts, and always shows at least one part", () => {
    expect(homeSections([...all], EMPTY_PREFS).shown).toEqual(all);
    expect(homeSections([...all], prefs(["account"], [...all])).shown).toHaveLength(1);
    // A club without court bookings, for a member who hid everything else there was.
    expect(homeSections(["agenda", "account"], prefs(["courts", "account", "agenda"], ["agenda", "account"])).shown).toEqual(["account"]);
  });

  it.each([
    [[], [], ["Courts", "Coming up for you", "At the club", "Account"]],
    [["account", "courts", "club", "agenda"], [], ["Account", "Courts", "At the club", "Coming up for you"]],
    [["club", "agenda", "account", "courts"], ["account"], ["At the club", "Coming up for you", "Courts"]],
    [["agenda", "courts", "club", "account"], ["courts"], ["Coming up for you", "At the club", "Account"]],
  ])("shows %j without %j", (order, hidden, expected) => {
    render(home(prefs(order, hidden)));
    expect(parts()).toEqual(expected);
    // The notice comes before all of them, and nothing shows twice.
    const notice = screen.getByText("Notice"), first = screen.getByRole("heading", { level: 2, name: expected[0] });
    expect(notice.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText("More prompts")).toHaveLength(1);
  });

  it("still shows an entry that has to be paid when Coming up for you is hidden", () => {
    const unpaid = { ...data, unfinishedEntries: [{ id: "r1", champId: "cup", name: "Summer Cup", start: "2099-01-01", todo: "Entry fee not paid", action: "Pay" }] };
    const { rerender } = render(home(prefs([], ["agenda"]), true, unpaid));
    expect(parts()).not.toContain("Coming up for you");
    expect(screen.getByRole("button", { name: "Pay: Summer Cup" })).toBeInTheDocument();
    rerender(home(EMPTY_PREFS, true, { ...unpaid, lookOnly: true } as typeof data)); // an administrator only looks
    expect(screen.getByText("Entry fee not paid")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay: Summer Cup" })).toBeNull();
    rerender(home(EMPTY_PREFS, true, unpaid));
    expect(screen.getAllByRole("button", { name: "Pay: Summer Cup" })).toHaveLength(1);
  });

  it("keeps the choice when it closes, with one save", async () => {
    render(home());
    press("Customize Home");
    expect(rows()).toEqual(["Court bookings", "Coming up for you", "At the club", "Account"]);
    expect(screen.getByRole("button", { name: "Move Court bookings up" })).toBeDisabled();
    press("Move Account up");
    expect(screen.getByRole("button", { name: "Move Account up" })).toHaveFocus();
    press("Move Account up");
    press("Move Account up");
    // Now at the top: its other arrow is the one left.
    expect(screen.getByRole("button", { name: "Move Account down" })).toHaveFocus();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show At the club" }));
    expect(onOrder).not.toHaveBeenCalled();
    press("Done");
    expect(onOrder.mock.calls).toEqual([[saved(["account", "courts", "agenda", "club"], ["club"])]]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers simple courts while the courts are on Home, and keeps that choice", () => {
    render(home());
    press("Customize Home");
    expect(screen.getByRole("radio", { name: "With players" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Simple" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show Court bookings" }));
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show Court bookings" }));
    press("Done");
    expect(onOrder.mock.calls).toEqual([[saved(["courts", "agenda", "club", "account"], [], ["simple"])]]);
  });

  it("saves nothing when nothing changed, and says so when saving fails", async () => {
    render(home());
    press("Customize Home");
    press("Done");
    expect(onOrder).not.toHaveBeenCalled();
    onOrder.mockRejectedValue(new Error("offline"));
    press("Customize Home");
    press("Move Account up");
    press("Close");
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
    expect(parts()[0]).toBe("Courts");
  });

  it("does not let the last part be hidden, and offers only what the club uses", () => {
    render(home(prefs([], ["courts", "agenda", "club"]), false));
    press("Customize Home");
    expect(rows()).toEqual(["Coming up for you", "At the club", "Account"]);
    expect(screen.getByRole("checkbox", { name: "Show Account" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show At the club" }));
    expect(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Show Account" })).toBeEnabled();
    press("Done");
    // The courts are switched off at this club, and stay hidden for if they come back.
    expect(onOrder).toHaveBeenCalledWith(saved(["agenda", "club", "account"], ["courts", "agenda"]));
  });

  it("has You're playing in under the courts, also for who moved things before it was there, and only while they play in something", () => {
    const fixtures = [{ id: "f", fixture_date: southernAfricaToday(), home_team_code: "A", away_team_code: "B", division: "Men 3", association_id: "nr" }];
    const playing = { ready: true, field: new Map(), live: [], winners: new Map(), leagues: new Map(), liveFixtures: new Set<string>() };
    const show = (order: MenuPrefs, games = fixtures) => <QueryClientProvider client={new QueryClient()}><MemoryRouter>
      <RiversideMemberHome club={{}} clubId="c" memberId="me" bookingsEnabled bookings={[]} fixtures={games} data={{ ...data, playing }} order={order} onOrder={onOrder} accountSlot={<p>Balance</p>} courtSlot={() => <h2>Courts</h2>} />
    </MemoryRouter></QueryClientProvider>;
    const { rerender } = render(show(prefs(["account", "courts", "agenda", "club"])));
    expect(parts()).toEqual(["Account", "Courts", "You’re playing in", "Coming up for you", "At the club"]);
    expect(screen.getAllByText("A vs B")).toHaveLength(1);
    // Hidden: the game goes back to Coming up for you, so nothing gets lost.
    rerender(show(prefs([], ["playing"])));
    expect(parts()).toEqual(["Courts", "Coming up for you", "At the club", "Account"]);
    expect(screen.getAllByText("A vs B")).toHaveLength(1);
    rerender(show(EMPTY_PREFS, []));
    expect(parts()).toEqual(["Courts", "Coming up for you", "At the club", "Account"]);
    press("Customize Home");
    expect(rows()[1]).toBe("You’re playing in");
  });

  it.each([["me", true], ["child", true], ["someone an administrator looks at", false]])("uses your order on the Home of %s: %s", (memberId, yours) => {
    render(
      <QueryClientProvider client={new QueryClient()}><MemoryRouter>
        <RiversideMemberHomeLive club={{}} clubId="c" memberId={memberId} bookingsEnabled bookings={[]} fixtures={[]} leaguesEnabled={false} answersEnabled order={prefs(["account"], ["club"])} onOrder={onOrder}
          accountSlot={<p>Balance</p>} courtSlot={() => <h2>Courts</h2>} />
      </MemoryRouter></QueryClientProvider>,
    );
    expect(parts()).toEqual(yours ? ["Courts", "Coming up for you", "Account"] : ["Courts", "Coming up for you", "At the club", "Account"]);
    expect(!!screen.queryByRole("button", { name: "Customize Home" })).toBe(yours);
  });
});
