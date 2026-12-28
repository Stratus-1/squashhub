import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MemberHomeData } from "@/hooks/use-member-home";

const data = { clubId: "c", memberId: "me", matchInfo: undefined, invitations: [], openEvents: [], openTournaments: [], enteredTournaments: [], finishedTournaments: [], clubTournaments: [], invitedTournaments: [], league: { weeks: [] },
  partnerBookings: [
    { id: "over", date: "2026-12-23", start_time: "16:00:00", end_time: "16:30:00", court_name: "Court 1", booked_by_partner: true },
    { id: "busy", date: "2026-12-23", start_time: "17:00:00", end_time: "18:00:00", court_name: "Court 2", booked_by_partner: true },
    { id: "late", date: "2026-12-23", start_time: "23:00:00", end_time: "00:00:00", court_name: "Court 5", booked_by_partner: true },
    { id: "next", date: "2026-12-24", start_time: "08:00:00", end_time: "08:30:00", court_name: "Court 3", booked_by_partner: true },
  ] } as unknown as MemberHomeData;
const useBookings = vi.hoisted(() => vi.fn((_date: string, _clubId?: string) => ({ data: [], isLoading: false })));
vi.mock("@/hooks/use-data", () => ({ useBookings }));
vi.mock("@/hooks/use-member-home", () => ({ useMemberHome: () => data }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ linkedMembers: [{ id: "me" }] }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ suspended: false, blocks: [] }) }));
vi.mock("@/components/FamilyQuestions", () => ({ FamilyQuestions: () => null }));
const { RiversideMemberHomeLive } = await import("@/components/RiversideMemberHome");

const games = () => within(screen.getByRole("region", { name: "Coming up for you" })).queryAllByRole("listitem").map((row) => row.querySelector("strong")!.textContent);
const datesAsked = () => [...new Set(useBookings.mock.calls.map(([date]) => date))].sort();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T15:30:00Z")); // 17:30 at the club
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["courts-list", "c"], [{ id: 1, name: "Court 1" }]);
  render(<QueryClientProvider client={client}><MemoryRouter>
    <RiversideMemberHomeLive club={{ booking_slot_minutes: 30 }} clubId="c" memberId="me" bookingsEnabled fixtures={[]} leaguesEnabled={false} answersEnabled accountSlot={<p>Account</p>}
      bookings={[{ id: "own", date: "2026-12-23", start_time: "19:00:00", end_time: "19:30:00", court_name: "Court 4" }]} />
  </MemoryRouter></QueryClientProvider>);
});
afterEach(() => vi.useRealTimers());

it("lists a game until it ends, whoever booked it", () => {
  expect(games()).toEqual(["Court 2, 17:00", "Court 4, 19:00", "Court 5, 23:00", "Court 3, 08:00"]);
  act(() => { vi.advanceTimersByTime(31 * 60_000); });
  expect(games()).toEqual(["Court 4, 19:00", "Court 5, 23:00", "Court 3, 08:00"]);
  act(() => { vi.advanceTimersByTime(90 * 60_000); });
  expect(games()).toEqual(["Court 5, 23:00", "Court 3, 08:00"]);
  act(() => { vi.advanceTimersByTime(5 * 60 * 60_000); });
  expect(games()).toEqual(["Court 3, 08:00"]);
});

it("goes on to the new day's courts when it stays open overnight", () => {
  expect(datesAsked()).toEqual(["2026-12-23", "2026-12-24"]);
  fireEvent.click(screen.getByRole("button", { name: "Show courts at 19:00, Tomorrow" }));
  useBookings.mockClear();
  // The phone sleeps: the clock moves on without the app running.
  vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(datesAsked()).toEqual(["2026-12-24", "2026-12-25"]);
  expect(screen.getByText("Today", { selector: "span" })).toBeVisible();
});