import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AtTheClub, ComingUp } from "@/components/MemberHomeLists";
import { HomeNotice, MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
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
  clubId: "club", memberId: "me", partnerBookings: [], matchInfo: undefined, invitations: [], openEvents: [], openTournaments: [],
  loading: false, failed: false, busy: false, reply: vi.fn(), join: vi.fn(), league: null, ...over,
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

  it("says who booked, counts an event on several courts once, and fills gaps with a placeholder", () => {
    const rows = memberAgenda([
      { id: "a", date: "2026-12-25", start_time: "18:00:00", court_name: "Court 1", opponent_name: "Alex" },
      { id: "b", date: "2026-12-24", start_time: "20:30:00", court_name: "Court 2", opponent_name: "Ada", booked_by_partner: true },
      { id: "c", date: "2026-12-26", start_time: "09:00:00", court_name: "Court 3" },
      { id: "d", date: "2026-12-27", start_time: "09:00:00", court_name: "Court 1", event_id: "ladder" },
      { id: "e", date: "2026-12-27", start_time: "09:00:00", court_name: "Court 2", event_id: "ladder" },
    ], [{ id: "f", fixture_date: "2026-12-28", start_time: "18:45:00", home_team_code: "Men 3", away_team_code: "Wits", venue_name: "Riverside" }, { id: "g", fixture_date: "2026-12-29" }]);
    expect(rows.map((item) => [item.title, item.subtitle])).toEqual([
      ["Court 2, 20:30", "Ada booked it"], ["Court 1, 18:00", "With Alex"], ["Court 3, 09:00", "No partner yet"], ["Court 1, 09:00", "No partner yet"],
      ["Men 3 vs Wits", "18:45. League. Riverside"], ["Your team vs Opponent", `${HOME_PLACEHOLDERS.gameTime}. League. ${HOME_PLACEHOLDERS.gameVenue}`],
    ]);
  });

  it("puts an event under the heading its answer belongs to, and saves the answer", () => {
    const data = home({ invitations: [event({}), event({ event_id: "e2", title: "Club night", status: "confirmed" }), event({ event_id: "e3", title: "Away day", club_id: "other", club_name: "Other club", can_reply: false })] });
    show(<><ComingUp rows={[]} data={data} bookingsEnabled /><AtTheClub data={data} eventsEnabled /></>);
    const mine = within(screen.getByRole("region", { name: "Coming up for you" }));
    expect(mine.getByText("16:00. You’re going")).toBeVisible();
    expect(mine.queryByText("Socials")).toBeNull();
    const club = within(screen.getByRole("region", { name: "At the club" }));
    expect(club.queryByText("Club night")).toBeNull();
    expect(club.getByText("Are you going?")).toBeVisible();
    fireEvent.click(club.getByRole("button", { name: "Confirm attendance for Socials" }));
    fireEvent.click(club.getByRole("button", { name: "No, I can’t go to Socials" }));
    expect(vi.mocked(data.reply).mock.calls.map(([to, status]) => [to.event_id, status])).toEqual([["e1", "confirmed"], ["e1", "declined"]]);
    expect(row("Away day").queryByRole("button")).toBeNull();
    expect(row("Away day").getByText("16:00. Other club. Bring a plate")).toBeVisible();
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
    expect(screen.getByText("16:00. Bring a plate. 19 invited · 4 confirmed")).toBeVisible();
    expect(screen.getByText("16:00. You’re going. 19 invited · 5 confirmed")).toBeVisible();
    expect(screen.getByText("08:00. Open to everyone. 8 invited · 2 confirmed")).toBeVisible();
  });

  it("keeps a declined event until the member hides it, and hides it for that member only", () => {
    const data = home({ invitations: [event({ status: "declined" })] });
    const { unmount } = show(<AtTheClub data={data} eventsEnabled />);
    expect(screen.getByText("16:00. You can’t go")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Hide Socials" }));
    expect(screen.getByText("Nothing else needs your answer.")).toBeVisible();
    unmount();
    show(<AtTheClub data={{ ...data, memberId: "child" }} eventsEnabled />);
    expect(screen.getByText("Socials")).toBeVisible();
  });

  it("never calls the club empty while it loads or after it failed", () => {
    const { rerender } = show(<AtTheClub data={home({ loading: true })} eventsEnabled />);
    expect(screen.queryByText("Nothing else needs your answer.")).toBeNull();
    rerender(<MemoryRouter><AtTheClub data={home({ failed: true })} eventsEnabled /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load everything at the club.");
    expect(screen.queryByText("Nothing else needs your answer.")).toBeNull();
  });

  it("offers open events and tournaments, but an administrator looking on cannot join for the member", () => {
    const data = home({ openEvents: [{ id: "o1", title: "Ladder", description: null, date: "2027-01-02", start_time: "08:00:00" }], openTournaments: [champ({})] });
    const { rerender } = show(<AtTheClub data={data} eventsEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Join group for Ladder" }));
    expect(data.join).toHaveBeenCalledWith("o1");
    expect(screen.getByText("Tournament. Enter by Fri 8 Jan")).toBeVisible();
    expect(screen.getByRole("link", { name: "Enter Handicap" })).toHaveAttribute("href", "/club-champs/t1");
    rerender(<MemoryRouter><AtTheClub data={data} eventsEnabled readOnly /></MemoryRouter>);
    const joinButton = screen.getByRole("button", { name: "Join group for Ladder" });
    expect(joinButton).toBeDisabled();
    vi.mocked(data.join).mockClear();
    fireEvent.click(joinButton);
    expect(data.join).not.toHaveBeenCalled();
  });

  it("shows attendance actions during member inspection without allowing replies", () => {
    const data = home({ invitations: [event({ can_reply: false })] });
    show(<AtTheClub data={data} eventsEnabled readOnly />);
    const confirm = screen.getByRole("button", { name: "Confirm attendance for Socials" });
    const decline = screen.getByRole("button", { name: "No, I can’t go to Socials" });
    expect(confirm).toBeDisabled();
    expect(decline).toBeDisabled();
    fireEvent.click(confirm);
    fireEvent.click(decline);
    expect(data.reply).not.toHaveBeenCalled();
    expect(screen.getByText("Only the member being viewed can respond or join a group.")).toBeVisible();
  });

  it("only offers tournaments that take entries now", () => {
    const now = new Date("2026-12-24T10:00:00Z");
    expect(tournamentTakesEntries(champ({}), now)).toBe(true);
    expect(tournamentTakesEntries(champ({ registration_closes_at: null }), now)).toBe(true);
    for (const over of [{ entries_locked: true }, { registration_mode: "invite" }, { registration_opens_at: "2026-12-25T00:00:00Z" }, { registration_closes_at: "2026-12-23T00:00:00Z" }])
      expect(tournamentTakesEntries(champ(over), now)).toBe(false);
  });

  it("asks about league only for a game in the week the club is planning", () => {
    const save = vi.fn();
    const rows = memberAgenda([], [{ id: "now", fixture_date: "2026-12-28", home_team_code: "Men 3", away_team_code: "A" }, { id: "later", fixture_date: "2027-01-04", home_team_code: "Men 3", away_team_code: "B" }]);
    const league = { from: "2026-12-23", to: "2026-12-29", answer: null, save } as MemberHomeData["league"];
    const { rerender } = show(<ComingUp rows={rows} data={home({ league })} bookingsEnabled />);
    fireEvent.click(screen.getByRole("button", { name: "Yes, I can play Men 3 vs A" }));
    fireEvent.click(screen.getByRole("button", { name: "No, I can’t play Men 3 vs A" }));
    expect(save.mock.calls).toEqual([["available"], ["unavailable"]]);
    expect(row("Men 3 vs B").queryByRole("button")).toBeNull();
    rerender(<MemoryRouter><ComingUp rows={rows} data={home({ league: { ...league!, answer: "unavailable" } })} bookingsEnabled /></MemoryRouter>);
    expect(row("Men 3 vs A").getAllByRole("button")).toHaveLength(1);
    expect(row("Men 3 vs A").getByText(/You can’t play$/)).toBeVisible();
  });

  it("shows five games and the rest on request", () => {
    show(<ComingUp rows={memberAgenda(Array.from({ length: 7 }, (_, i) => ({ id: `b${i}`, date: `2026-12-2${i + 1}`, court_name: "Court 1" })))} data={home()} bookingsEnabled />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
  });

  it("does not repeat below the courts a notice that a list already shows", () => {
    show(<MemberHomeNotices memberId="me">{[1, 2, 3, 4].map((n) => <HomeNotice key={n} id={`n${n}`} priority={n} title={`Notice ${n}`} listedBelow={n === 4} />)}<MoreHomeNotices /></MemberHomeNotices>);
    expect(screen.getByText("1 more notice")).toBeInTheDocument();
    expect(screen.queryByText("Notice 4")).toBeNull();
  });
});
