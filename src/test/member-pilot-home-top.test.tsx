import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { StageBooking } from "@/components/MemberCourtStage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const useBookings = vi.hoisted(() => vi.fn((_date: string, _clubId?: string) => ({ data: [] as StageBooking[] | undefined, isLoading: false, isError: false, isPaused: false, refetch: vi.fn() })));
vi.mock("@/hooks/use-data", () => ({ useBookings }));

const { MemberCourtStage } = await import("@/components/MemberCourtStage");
const { MemberPilotTopBarSlot } = await import("@/components/MemberPilotTopNav");

describe("Top of the member pilot's Home", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
    useBookings.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  const stage = (today: Partial<StageBooking>[], otherDays: Partial<StageBooking>[] = []) => {
    useBookings.mockImplementation((date: string) => ({ data: (date === "2026-12-23" ? today : otherDays) as StageBooking[], isLoading: false, isError: false, isPaused: false, refetch: vi.fn() }));
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["courts-list", "riverside"], [{ id: 1, name: "Court 1" }]);
    render(<QueryClientProvider client={client}><MemoryRouter>
      <MemberCourtStage club={{ booking_slot_minutes: 30 }} clubId="riverside" memberId="me" />
    </MemoryRouter></QueryClientProvider>);
  };

  it.each([["the member booked it", { club_member_id: "me", opponent_member_id: "alex" }], ["their partner booked it", { club_member_id: "alex", opponent_member_id: "me" }]])(
    "opens on today at the member's next game when %s", (_how, players) => {
      stage([
        { id: "late", court_id: 1, start_time: "20:00:00", end_time: "20:30:00", ...players },
        { id: "next", court_id: 1, start_time: "17:30:00", end_time: "18:00:00", ...players },
        { id: "over", court_id: 1, start_time: "08:00:00", end_time: "08:30:00", ...players },
        { id: "others", court_id: 1, start_time: "16:00:00", end_time: "16:30:00", club_member_id: "alex", opponent_member_id: "pat" },
      ]);
      expect(screen.getByRole("heading", { level: 1, name: "17:30" })).toBeVisible();
      expect(screen.getByText("Today", { selector: "span" })).toBeVisible();
    });

  it("calls no court free when the bookings can't be fetched, and tries again", () => {
    stage([]);
    expect(screen.getByRole("link", { name: "Play now" })).toBeVisible();
    cleanup();
    const refetch = vi.fn();
    useBookings.mockImplementation(() => ({ data: undefined, isLoading: false, isError: true, isPaused: false, refetch }));
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["courts-list", "riverside"], [{ id: 1, name: "Court 1" }]);
    render(<QueryClientProvider client={client}><MemoryRouter><MemberCourtStage club={{ booking_slot_minutes: 30 }} clubId="riverside" memberId="me" /></MemoryRouter></QueryClientProvider>);
    expect(screen.queryByText("Free")).toBeNull();
    expect(screen.queryByRole("link", { name: "Play now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("calls no court free when the phone is offline and the bookings were never asked for", () => {
    useBookings.mockImplementation(() => ({ data: undefined, isLoading: false, isError: false, isPaused: true, refetch: vi.fn() }));
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["courts-list", "riverside"], [{ id: 1, name: "Court 1" }]);
    render(<QueryClientProvider client={client}><MemoryRouter><MemberCourtStage club={{ booking_slot_minutes: 30 }} clubId="riverside" memberId="me" /></MemoryRouter></QueryClientProvider>);
    expect(screen.queryByText("Free")).toBeNull();
    expect(screen.getByText("No connection")).toBeVisible();
  });

  it("opens on this evening when the next booking is another day, and loads only the days beside it", () => {
    stage([], [{ id: "later", court_id: 1, start_time: "17:30:00", end_time: "18:00:00", club_member_id: "me" }]);
    expect(screen.getByRole("heading", { level: 1, name: "18:00" })).toBeVisible();
    expect(screen.getByText("Today", { selector: "span" })).toBeVisible();
    expect([...new Set(useBookings.mock.calls.map(([date]) => date))].sort()).toEqual(["2026-12-23", "2026-12-24"]);
  });

  it("opens on tomorrow evening once today has no times left", () => {
    vi.setSystemTime(new Date("2026-12-23T20:30:00Z"));
    stage([]);
    expect(screen.getByRole("heading", { level: 1, name: "18:00" })).toBeVisible();
    expect(screen.getByText("Tomorrow", { selector: "span" })).toBeVisible();
  });

  it("slides the strip to the chosen time once the strip has its size", () => {
    let sized = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { sized = callback; } observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    stage([]);
    const strip = screen.getByRole("group", { name: "Choose a court time" });
    expect(strip.scrollLeft).toBe(0);
    Object.defineProperty(strip, "clientWidth", { value: 400 });
    Object.defineProperty(strip.querySelector("[aria-pressed=true]"), "offsetLeft", { value: 2000 });
    sized();
    expect(strip.scrollLeft).toBe(1800);
    vi.unstubAllGlobals();
  });

  it("puts the door in the top bar once, and in the page when there is no top bar", async () => {
    const door = <MemberPilotTopBarSlot><button>Door</button></MemberPilotTopBarSlot>;
    const { unmount } = render(<><header><div id="member-pilot-top-bar-slot" /></header><main>{door}</main></>);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Door" })).toHaveLength(1));
    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Door" }));
    unmount();
    render(<main>{door}</main>);
    expect(screen.getByRole("main")).toContainElement(await screen.findByRole("button", { name: "Door" }));
  });
});
