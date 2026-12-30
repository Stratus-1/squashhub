import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AtTheClub, ComingUp } from "@/components/MemberHomeLists";
import type { LeagueWeek } from "@/hooks/use-league-week-availability";
import type { MemberHomeData } from "@/hooks/use-member-home";
import { HOME_PLACEHOLDERS, memberAgenda, tournamentTakesEntries, type HomeInvitation, type OpenHomeTournament } from "@/lib/member-pilot";

const event = (over: Partial<HomeInvitation>): HomeInvitation => ({
  event_id: "e1", instance_id: "i1", club_id: "club", club_name: "Riverside", title: "Socials", description: "Bring a plate", event_date: "2026-12-26",
  start_time: "16:00:00", status: "invited", invitation_member_id: "me", guest_id: null, can_reply: true, ...over,
});
const champ = (over: Partial<OpenHomeTournament>): OpenHomeTournament => ({
  id: "t1", name: "Handicap", status: "draft", start_date: "2027-01-20", end_date: null, entries_locked: false,
  registration_mode: "open", registration_opens_at: null, registration_closes_at: "2027-01-08T10:00:00Z", ...over,
});
const home = (over: Partial<MemberHomeData> = {}): MemberHomeData => ({
  clubId: "club", memberId: "me", partnerBookings: [], matchInfo: undefined, invitations: [], openEvents: [], openTournaments: [], enteredTournaments: [], finishedTournaments: [],
  invitedTournaments: [], unfinishedEntries: [], loading: false, failed: false, league: { weeks: [] }, ...over,
});
const show = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);
const row = (name: string) => within(screen.getByText(name).closest("li")!);

describe("Coming up for you and At the club", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("keeps an entry that is not paid in sight in a long list, with a button that opens it", () => {
    const onEntry = vi.fn(), entry = { id: "r1", champId: "cup", name: "Summer Cup", start: "2027-03-20", todo: "Entry fee not paid", action: "Pay" };
    const games = Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, date: `2027-01-0${i + 1}`, title: `Game ${i}`, subtitle: "", to: "/" }));
    show(<ComingUp rows={[...games, { id: "entered-cup", date: "2027-03-20", title: "Summer Cup", subtitle: "", answer: entry.todo, to: "/club-champs/cup", entry }]} data={home()} bookingsEnabled onEntry={onEntry} />);
    expect(screen.queryByText("Game 6")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pay: Summer Cup" }));
    expect(onEntry).toHaveBeenCalledWith("r1");
  });

  it("says who booked, leaves out courts of an event and closings, and fills gaps with a placeholder", () => {
    const rows = memberAgenda([
      { id: "a", date: "2026-12-25", start_time: "18:00:00", court_name: "Court 1", opponent_name: "Alex" },
      { id: "b", date: "2026-12-24", start_time: "20:30:00", court_name: "Court 2", opponent_name: "Ada", booked_by_partner: true },
      { id: "c", date: "2026-12-26", start_time: "09:00:00", court_name: "Court 3" },
      { id: "d", date: "2026-12-27", start_time: "09:00:00", court_name: "Court 1", event_id: "ladder" },
      { id: "e", date: "2026-12-27", start_time: "09:00:00", court_name: "Court 2", source: "club_event" },
      { id: "m", date: "2026-12-27", start_time: "10:00:00", court_name: "Court 2", booking_type: "ops" },
    ], [{ id: "f", fixture_date: "2026-12-28", start_time: "18:45:00", home_team_code: "Men 3", away_team_code: "Wits", venue_name: "Riverside" }, { id: "g", fixture_date: "2026-12-29" }]);
    expect(rows.map((item) => [item.title, item.subtitle])).toEqual([
      ["Court 2, 20:30", "Ada booked it"], ["Court 1, 18:00", "With Alex"], ["Court 3, 09:00", "No partner yet"],
      ["Men 3 vs Wits", "18:45. League. Riverside"], ["Your team vs Opponent", `${HOME_PLACEHOLDERS.gameTime}. League. ${HOME_PLACEHOLDERS.gameVenue}`],
    ]);
  });

  it("puts an event under the heading its answer belongs to, and asks nothing", () => {
    const data = home({ invitations: [event({}), event({ event_id: "e2", title: "Club night", status: "confirmed" }), event({ event_id: "e3", title: "Away day", club_id: "other", club_name: "Other club", can_reply: false })] });
    show(<><ComingUp rows={[]} data={data} bookingsEnabled /><AtTheClub data={data} eventsEnabled /></>);
    const mine = within(screen.getByRole("region", { name: "Coming up for you" }));
    expect(mine.getByText("You’re going")).toBeVisible();
    expect(mine.queryByText("Socials")).toBeNull();
    const club = within(screen.getByRole("region", { name: "At the club" }));
    expect(club.queryByText("Club night")).toBeNull();
    expect(club.getByRole("link", { name: /Socials.*16:00. Bring a plate. Not answered yet/ })).toBeVisible();
    expect(club.getByRole("link", { name: /Socials/ })).toHaveAttribute("href", "/events/e1?member=me&instance=i1");
    // The question itself is in the pop-up.
    expect(screen.queryByRole("button")).toBeNull();
    expect(row("Away day").getByText("16:00. Other club. Bring a plate")).toBeVisible();
    expect(row("Away day").queryByText("Not answered yet")).toBeNull();
  });

  it("shows total invited and confirmed members on event rows", () => {
    const data = home({
      invitations: [
        event({ attendance: { invited: 19, confirmed: 4 } }),
        event({ event_id: "e2", title: "Confirmed social", status: "confirmed", attendance: { invited: 19, confirmed: 5 } }),
      ],
      openEvents: [{ id: "o1", title: "Open social", description: null, date: "2027-01-02", start_time: "08:00:00", attendance: { invited: 8, confirmed: 2 } }],
    });
    show(<><ComingUp rows={[]} data={data} bookingsEnabled /><AtTheClub data={data} eventsEnabled /></>);
    expect(row("Socials").getByText(/^16:00. Bring a plate. 19 invited · 4 confirmed/)).toBeVisible();
    expect(row("Confirmed social").getByText(/^16:00. 19 invited · 5 confirmed/)).toBeVisible();
    expect(screen.getByText("08:00. Open to everyone. 8 invited · 2 confirmed")).toBeVisible();
  });

  it("keeps a declined event until the member hides it, and hides it for that member only", () => {
    const data = home({ invitations: [event({ status: "declined" })] });
    const { unmount } = show(<AtTheClub data={data} eventsEnabled />);
    expect(screen.getByText("You can’t go")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Hide Socials" }));
    expect(screen.getByText("Nothing else to show here.")).toBeVisible();
    unmount();
    show(<AtTheClub data={{ ...data, memberId: "child" }} eventsEnabled />);
    expect(screen.getByText("Socials")).toBeVisible();
  });

  it("never calls the club empty while it loads or after it failed", () => {
    const { rerender } = show(<AtTheClub data={home({ loading: true })} eventsEnabled />);
    expect(screen.queryByText("Nothing else to show here.")).toBeNull();
    rerender(<MemoryRouter><AtTheClub data={home({ failed: true })} eventsEnabled /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load everything at the club.");
    expect(screen.queryByText("Nothing else to show here.")).toBeNull();
  });

  it("leads to where you can join or enter, and lets you hide what you were not asked", () => {
    const entry = { id: "r1", champ_id: "t2", status: "invited", confirmed_at: null, invite_token: "token", champ: { name: "Doubles", status: "draft", start_date: "2027-01-20", entries_locked: false, registration_closes_at: "2027-01-08T10:00:00Z" }, fee_status: null, fee_settled_via: null };
    const data = home({ openEvents: [{ id: "o1", title: "Ladder", description: null, date: "2027-01-02", start_time: "08:00:00" }], openTournaments: [champ({})], invitedTournaments: [entry, { ...entry, id: "r2", champ: { ...entry.champ, name: "Closed cup", entries_locked: true } }] });
    show(<AtTheClub data={data} eventsEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    const links = Object.fromEntries(["Ladder", "Handicap", "Doubles", "Closed cup"].map((name) => [name, row(name).getByRole("link").getAttribute("href")]));
    // An event's own page has no Join button, the list of events does.
    expect(links).toEqual({ Ladder: "/events", Handicap: "/club-champs/t1", Doubles: "/i/token", "Closed cup": "/i/token" });
    expect(row("Handicap").getByText("Tournament. Enter by Fri 8 Jan")).toBeVisible();
    expect(row("Doubles").getByText(/^Tournament. Enter by Fri 8 Jan/)).toBeVisible();
    expect(row("Doubles").getByText("Not answered yet")).toBeVisible();
    expect(row("Closed cup").getByText("Tournament. Entries have closed")).toBeVisible();
    // An invitation stays until it is answered.
    expect(row("Doubles").queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide Ladder" }));
    expect(screen.queryByText("Ladder")).toBeNull();
  });

  it("only offers tournaments that take entries now", () => {
    const now = new Date("2026-12-24T10:00:00Z");
    expect(tournamentTakesEntries(champ({}), now)).toBe(true);
    expect(tournamentTakesEntries(champ({ registration_closes_at: null }), now)).toBe(true);
    for (const over of [{ entries_locked: true }, { registration_mode: "invite" }, { registration_opens_at: "2026-12-25T00:00:00Z" }, { registration_closes_at: "2026-12-23T00:00:00Z" }])
      expect(tournamentTakesEntries(champ(over), now)).toBe(false);
  });

  const weeks = (over: Partial<LeagueWeek> = {}, next: Partial<LeagueWeek> = {}): LeagueWeek[] => [
    { from: "2026-12-23", to: "2026-12-29", current: true, asked: true, answer: null, ...over }, { from: "2026-12-30", to: "2027-01-05", current: false, asked: false, answer: null, ...next },
  ];
  it("says next to a league game whether you can play that week, and where a tap can change it", () => {
    const games = memberAgenda([], [{ id: "now", fixture_date: "2026-12-28", home_team_code: "Men 3", away_team_code: "A" }, { id: "next", fixture_date: "2027-01-04", home_team_code: "Men 3", away_team_code: "B" }, { id: "picked", fixture_date: "2026-12-27", home_team_code: "Men 3", away_team_code: "C", inLineup: true }]);
    const askLeague = vi.fn(), page = (over: Partial<MemberHomeData>) => <MemoryRouter><ComingUp rows={games} data={home(over)} bookingsEnabled /></MemoryRouter>;
    const { rerender } = render(page({ askLeague, league: { weeks: weeks() } }));
    expect(row("Men 3 vs A").getByText("Not answered yet")).toBeVisible();
    fireEvent.click(row("Men 3 vs A").getByRole("button"));
    fireEvent.click(row("Men 3 vs C").getByRole("button"));
    expect(askLeague.mock.calls).toEqual([["2026-12-23"], ["2026-12-23"]]);
    expect(row("Men 3 vs B").queryByText("Not answered yet")).toBeNull();
    expect(row("Men 3 vs B").getByRole("link")).toHaveAttribute("href", "/league-games/next");
    rerender(page({ askLeague, league: { weeks: weeks({ answer: "unavailable" }, { asked: true, answer: "available" }) } }));
    expect(row("Men 3 vs A").getByText("You can’t play")).toBeVisible();
    expect(row("Men 3 vs A").getByRole("button")).toBeVisible();
    expect(row("Men 3 vs B").getByText("You can play")).toBeVisible();
    // Picked and answered: the game itself.
    expect(row("Men 3 vs C").getByRole("link")).toHaveAttribute("href", "/league-games/picked");
    // An administrator looking on can't answer.
    rerender(page({ league: { weeks: weeks() } }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(row("Men 3 vs A").getByRole("link")).toHaveAttribute("href", "/league-games/now");
  });

  it("gives a reserve without a game a row of their own, which asks again", () => {
    const askLeague = vi.fn();
    const { rerender } = show(<ComingUp rows={[]} data={home({ league: { weeks: weeks({ answer: "unavailable" }, { asked: true }) }, askLeague })} bookingsEnabled />);
    expect(row("League next week").getByText("Not answered yet")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /League this week.*You can’t play/ }));
    expect(askLeague).toHaveBeenCalledWith("2026-12-23");
    // An administrator looking on can't answer.
    rerender(<MemoryRouter><ComingUp rows={[]} data={home({ league: { weeks: weeks() } })} bookingsEnabled /></MemoryRouter>);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows five games and the rest on request", () => {
    show(<ComingUp rows={memberAgenda(Array.from({ length: 7 }, (_, i) => ({ id: `b${i}`, date: `2026-12-2${i + 1}`, court_name: "Court 1" })))} data={home()} bookingsEnabled />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
  });

});
