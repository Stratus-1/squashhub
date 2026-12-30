import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useState } from "react";
import { isRiversideMemberPilot, memberAgenda, southernAfricaMinutes } from "@/lib/member-pilot";
import { MemberCourtStageView, type StageBooking } from "@/components/MemberCourtStage";
import type { MemberHomeData } from "@/hooks/use-member-home";
import { RiversideMemberHome } from "@/components/RiversideMemberHome";
import { MEMBER_BOOKING_RULES_KEY } from "@/hooks/use-booking-category-rules";

const member = vi.hoisted(() => ({ role: "member" }));
vi.mock("@/contexts/MemberContext", async (original) => ({ ...(await original<object>()), useMemberContext: () => ({ activeMember: member }) }));

const source = (path: string) => readFileSync(path, "utf8");

describe("Riverside member visual pilot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  it("keeps a needed court booking above the courts, and games in Coming up for you", () => {
    render(<MemoryRouter><RiversideMemberHome club={{}} clubId="riverside" memberId="me" bookingsEnabled bookings={[]} fixtures={[
      { id: "later", fixture_date: "2027-01-15", home_team_code: "Riv 1", away_team_code: "Wits 1" },
      { id: "league", fixture_date: "2027-01-01", home_team_code: "Riv 1", away_team_code: "CSIR 1" },
    ]} tournamentMatches={[
      { id: "drawn", champ_id: "champs", status: "pending", player_a_member_id: "me", player_b_member_id: "opponent", play_by: "2027-01-08" },
      { id: "finished", champ_id: "champs", status: "completed", player_a_member_id: "me" },
    ]} notices={<section aria-label="Attendance confirmations" />} moreNotices={<section aria-label="Other prompts" />} courtSlot={(beforeCourts) => <>{beforeCourts}<section aria-label="Booking courts" /></>} accountSlot={<p>Account</p>} /></MemoryRouter>);
    const actions = screen.getByRole("region", { name: "Upcoming game actions" });
    const confirmations = screen.getByRole("region", { name: "Attendance confirmations" });
    expect(confirmations.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: "Book a court" })).toHaveAttribute("href", "/club-champs/champs");
    expect(actions.compareDocumentPosition(screen.getByRole("region", { name: "Booking courts" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText("Tournament game · court booking needed")).toHaveLength(1);
    // Games and the other prompts follow the courts; nothing is dropped.
    const courts = screen.getByRole("region", { name: "Booking courts" });
    expect(screen.queryByText("Riv 1 vs Wits 1")).toBeNull(); // more than two weeks away
    expect(courts.compareDocumentPosition(screen.getByText("Riv 1 vs CSIR 1")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Riv 1 vs CSIR 1").closest("a")).toHaveAttribute("href", "/league-games/league");
    expect(courts.compareDocumentPosition(screen.getByRole("region", { name: "Other prompts" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("lists an event once for whoever made it, and not the courts of every week to come", () => {
    const week = (i: number) => new Date(Date.UTC(2026, 11, 24 + 7 * i)).toISOString().slice(0, 10);
    const socials = Array.from({ length: 48 }, (_, i) => ({ id: `s${i}`, date: week(i), start_time: "17:00:00", court_id: 2, court_name: "Court 2", opponent_name: "Club — Socials", source: "club_event", event_id: "e1" }));
    const cup = { id: "g1", champ_id: "cup", status: "scheduled", player_a_member_id: "me", player_b_member_id: "other", scheduled_date: "2026-12-29", scheduled_time: "18:00:00", court_id: 1 };
    const data = { clubId: "riverside", memberId: "me", partnerBookings: [], openEvents: [], openTournaments: [], enteredTournaments: [], invitedTournaments: [], league: { weeks: [] },
      invitations: [{ event_id: "e1", instance_id: "i1", club_id: "riverside", title: "Socials", event_date: "2026-12-24", start_time: "17:00:00", status: "confirmed", invitation_member_id: "me", can_reply: true }] } as unknown as MemberHomeData;
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><RiversideMemberHome club={{}} clubId="riverside" memberId="me" bookingsEnabled fixtures={[]} data={data} tournamentMatches={[cup]}
      bookings={[...socials, { id: "own", date: "2027-02-02", start_time: "18:00:00", court_id: 1, court_name: "Court 1" }, { id: "cup-court", date: "2026-12-29", start_time: "18:00:00", court_id: 1, court_name: "Court 1" }]}
      courtSlot={(before) => before} accountSlot={<p>Account</p>} /></MemoryRouter></QueryClientProvider>);
    const mine = within(screen.getByRole("region", { name: "Coming up for you" }));
    expect(mine.getAllByRole("listitem").map((row) => row.querySelector("strong")!.textContent)).toEqual(["Socials", "Tournament game", "Court 1, 18:00"]);
    expect(mine.queryByRole("button")).toBeNull();
  });
  it("uses the approved member presentation at every resolved club, not an unresolved landing", () => {
    expect(isRiversideMemberPilot("11111111-1111-1111-1111-111111111111")).toBe(true);
    expect(isRiversideMemberPilot("another-club")).toBe(true);
    expect(isRiversideMemberPilot("d8397b8a-60d3-4c4b-afee-25dab218bf19")).toBe(true);
    expect(isRiversideMemberPilot(null)).toBe(false);
    expect(isRiversideMemberPilot(undefined)).toBe(false);
    expect(isRiversideMemberPilot("")).toBe(false);
    expect(isRiversideMemberPilot(" ")).toBe(false);
  });

  it("leaves associations on their own screens", () => {
    expect(isRiversideMemberPilot({ id: "club-1", tenant_type: "club" })).toBe(true);
    expect(isRiversideMemberPilot({ id: "club-1" })).toBe(true);
    expect(isRiversideMemberPilot({ id: "nsa", tenant_type: "association" })).toBe(false);
  });

  it("combines real bookings and league games chronologically", () => {
    expect(memberAgenda([
      { id: "b2", date: "2026-12-24", start_time: "18:00:00", end_time: "18:30:00", court_name: "Court 1", opponent_name: "Partner" },
      { id: "b1", date: "2026-12-23", start_time: "17:30:00", end_time: "18:00:00", court_name: "Court 2" },
    ], [
      { id: "f1", fixture_date: "2026-12-23", fixture_time: "18:30:00", home_team_code: "Riv 1", away_team_code: "CSIR 2", division: "Men 3" },
    ]).map((item) => item.id)).toEqual(["booking-b1", "fixture-f1", "booking-b2"]);
  });

  it("uses Johannesburg time for the current court slot", () => {
    expect(southernAfricaMinutes(new Date("2026-06-01T16:05:00Z"))).toBe(18 * 60 + 5);
    expect(southernAfricaMinutes(new Date("2026-12-01T16:05:00Z"))).toBe(18 * 60 + 5);
  });

  it("keeps the pilot presentation-only and preserves the standard dashboard", () => {
    const dashboard = source("src/pages/Dashboard.tsx");
    const stage = source("src/components/MemberCourtStage.tsx");
    const shell = source("src/components/DesktopShell.tsx");
    expect(dashboard).toContain("if (isRiversideMemberPilot(clubId))");
    expect(dashboard).toContain("if (!isMobile) {");
    expect(dashboard).toContain("<DashboardDesktop");
    expect(stage).toContain('to={`/bookings?${dateQuery}`}');
    expect(stage).not.toContain(".insert(");
    expect(stage).not.toContain(".update(");
    expect(shell).toContain("if (isRiversideMemberPilot(clubData?.club))");
    expect(shell).toContain("<AppSidebar");
  });

  it.each([
    ["starts", { peak_weekday_start: "12:15", peak_weekday_end: "19:00" }, false],
    ["ends", { peak_weekday_start: "08:00", peak_weekday_end: "12:15" }, true],
  ])("goes by the start of the booking for the lights when peak time %s while it runs", (_, peak, pays) => {
    vi.setSystemTime(new Date("2026-12-23T10:20:00Z")); // 12:20 in Johannesburg, in the time of 12:00
    const client = new QueryClient();
    client.setQueryData([MEMBER_BOOKING_RULES_KEY, "me"], { normal_light_fee_per_hour: 0, peak_light_fee_per_hour: 40 });
    render(<QueryClientProvider client={client}><MemoryRouter><MemberCourtStageView club={{ booking_slot_minutes: 30, lights_integration_enabled: true, ...peak }} memberId="me"
      courts={[{ id: 1, name: "Court 1" }]} bookings={[]} dayOffset={0} onDayOffsetChange={() => {}} /></MemoryRouter></QueryClientProvider>);
    expect(!!screen.queryByText(/You pay only for the lights you use/)).toBe(pays);
  });

  it("changes times and days while retaining the existing booking destinations", () => {
    function Harness() {
      const [day, setDay] = useState(0);
      return <MemoryRouter><MemberCourtStageView
        club={{ booking_slot_minutes: 30 }}
        courts={[1, 2, 3, 4].map((id) => ({ id, name: `Court ${id}` }))}
        bookings={[{ id: "b1", court_id: 1, start_time: "18:00", end_time: "18:30", player_name: "One", opponent_name: "Two" }]}
        dayOffset={day}
        onDayOffsetChange={setDay}
      /></MemoryRouter>;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Show courts at 18:00" }));
    expect(screen.getByRole("heading", { level: 1, name: "18:00" })).toBeVisible();
    expect(screen.getByRole("link", { name: "View Court 1 at 18:00" })).toHaveAttribute("href", "/bookings?date=2026-12-23&court=1&time=18:00");
    expect(screen.getAllByRole("link", { name: /^Book Court/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Day after" }));
    expect(screen.getByText("Tomorrow", { exact: true, selector: "span" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Day before" }));
    expect(screen.getByText("Today", { exact: true })).toBeVisible();
  });

  it("tells free, own, closed and other members' courts apart", () => {
    const at = { start_time: "18:00", end_time: "18:30" };
    const stage = (bookings: StageBooking[], lights?: number) => <QueryClientProvider client={new QueryClient()}><MemoryRouter><MemberCourtStageView club={{ booking_slot_minutes: 30, lights_integration_enabled: lights != null, light_fee_per_hour: lights }} memberId="me" startAt="18:00:00"
      courts={[1, 2, 3, 4].map((id) => ({ id, name: `Court ${id}` }))} bookings={bookings} dayOffset={0} onDayOffsetChange={() => {}} /></MemoryRouter></QueryClientProvider>;
    const { rerender } = render(stage([
      { id: "a", court_id: 1, ...at, club_member_id: "x", player_name: "One", opponent_name: "Two" },
      { id: "b", court_id: 2, ...at, club_member_id: "x", opponent_member_id: "me", player_name: "Alex", opponent_name: "Me" },
      { id: "c", court_id: 3, ...at, club_member_id: "me", is_blocked: true, block_reason: "New floor" },
    ]));
    for (const text of ["One and Two", "You and Alex", "Closed, New floor", "Free", "You’re on Court 2"]) expect(screen.getByText(text)).toBeVisible();
    // Noon in Johannesburg: the running slot is free, so Play now shows until the member is on court.
    expect(screen.getByRole("link", { name: "Play now" })).toHaveAttribute("href", "/bookings?date=2026-12-23&court=1&time=12:00");
    expect(screen.getByText("Court 1 is free until 18:00.")).toBeVisible(); // no word about lights where they are free
    rerender(stage([], 40));
    expect(screen.getByText(/^Court 1 is free until \d\d:\d\d\. You pay only for the lights you use\.$/)).toBeVisible();
    for (const [fee, role] of [[0, "member"], [40, "visitor"]] as const) {
      member.role = role;
      rerender(stage([], fee));
      expect(screen.getByText(/^Court 1 is free until \d\d:\d\d\.$/)).toBeVisible();
    }
    member.role = "member";
    rerender(stage([{ id: "d", court_id: 1, start_time: "12:00", end_time: "12:30", club_member_id: "me" }]));
    expect(screen.queryByRole("link", { name: "Play now" })).toBeNull();
  });

  it("says until when you play, also when you booked more than one time", () => {
    render(<MemoryRouter><MemberCourtStageView club={{ booking_slot_minutes: 30 }} memberId="me" startAt="12:00:00" courts={[{ id: 1, name: "Court 1" }]}
      bookings={[{ id: "d", court_id: 1, start_time: "12:00:00", end_time: "13:00:00", club_member_id: "me", player_name: "Me" }]} dayOffset={0} onDayOffsetChange={() => {}} /></MemoryRouter>);
    expect(screen.getByText("Until 13:00")).toBeVisible();
  });

  it("frees the court once a game was ended early, but not where bookings are kept in another system", () => {
    vi.setSystemTime(new Date("2026-12-23T10:20:00Z")); // 12:20 in Johannesburg
    const stage = (club = {}) => <MemoryRouter><MemberCourtStageView club={{ booking_slot_minutes: 30, ...club }} memberId="me" startAt="12:00:00" courts={[1, 2].map((id) => ({ id, name: `Court ${id}` }))}
      bookings={[{ id: "d", court_id: 1, start_time: "12:00", end_time: "12:18", club_member_id: "me", player_name: "Me" }]} dayOffset={0} onDayOffsetChange={() => {}} /></MemoryRouter>;
    const { rerender } = render(stage());
    expect(screen.queryByText("Game ended")).toBeNull();
    expect(screen.getByText("2 courts free")).toBeVisible();
    rerender(stage({ uses_gobook: true }));
    expect(screen.getByText("Game ended")).toBeVisible();
    expect(screen.getByText("1 court free")).toBeVisible();
    expect(screen.getByRole("link", { name: "View Court 1 at 12:00" }).querySelector(".court-player")).toBeNull();
    expect(screen.getByRole("link", { name: "Play now" })).toHaveAttribute("href", "/bookings?date=2026-12-23&court=2&time=12:00");
  });

  it("shows plain courts without players when the member chose that", () => {
    const { container } = render(<MemoryRouter><MemberCourtStageView simple club={{ booking_slot_minutes: 30 }} memberId="me" startAt="18:00:00" courts={[{ id: 1, name: "Court 1" }, { id: 2, name: "Court 2" }]}
      bookings={[{ id: "a", court_id: 1, start_time: "18:00", end_time: "18:30", club_member_id: "x", player_name: "One", opponent_name: "Two" }]} dayOffset={0} onDayOffsetChange={() => {}} /></MemoryRouter>);
    expect(container.querySelector(".member-pilot-court-art")).toBeNull();
    expect(screen.getByRole("link", { name: "View Court 1 at 18:00" })).toHaveTextContent("Court 1One and Two");
    expect(screen.getByRole("link", { name: "Book Court 2 at 18:00" })).toHaveTextContent("Court 2Free");
  });

  it("opens a tapped court on Home instead of leaving it, and leaves a new tab to the browser", () => {
    const onOpen = vi.fn();
    render(<MemoryRouter><MemberCourtStageView club={{ booking_slot_minutes: 30 }} memberId="me" startAt="18:00:00" courts={[{ id: 1, name: "Court 1" }]} bookings={[]}
      dayOffset={0} onDayOffsetChange={() => {}} onOpen={onOpen} opening={{ date: "2026-12-23", court: 1, time: "18:00" }} /></MemoryRouter>);
    const court = screen.getByRole("link", { name: "Book Court 1 at 18:00" });
    expect(court).toHaveAttribute("aria-busy", "true");
    expect(fireEvent.click(court)).toBe(false); // the link is not followed
    expect(onOpen).toHaveBeenCalledWith({ date: "2026-12-23", court: 1, time: "18:00" });
    fireEvent.click(court, { ctrlKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("scopes the Courts and Account presentation without changing their actions", () => {
    const bookings = source("src/pages/Bookings.tsx");
    const account = source("src/pages/MyAccount.tsx");
    expect(bookings).toContain('memberPilot && "member-pilot-bookings"');
    expect(bookings).toContain("memberPilot ? (\n        <MemberCourtsGrid");
    expect(bookings).toContain("setBookingDialog({");
    expect(account).toContain("if (memberPilot) {");
    expect(account).toContain("setTopUpOpen(true)");
    expect(account).toContain("visibleStatementLines.map");
  });

  it("uses the prototype typography and SquashHub logo palette", () => {
    const css = source("src/index.css");
    expect(css).toContain("family=Barlow");
    expect(css).toContain("'Barlow Semi Condensed'");
    expect(css).toContain("--member-pilot-pink: 342 75% 57%");
    expect(css).toContain("--member-pilot-navy: 223 74% 12%");
    expect(css).toContain("--accent: 44 91% 58%");
  });
});
