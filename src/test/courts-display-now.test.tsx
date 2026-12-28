import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CourtsDisplay from "@/pages/CourtsDisplay";
import { SW_UPDATE_EVENT } from "@/lib/pwa-update";

const state = vi.hoisted(() => ({
  clubName: "Riverside Squash Club",
  bookingEnabled: true,
  pendingUpdate: false,
  applyUpdate: vi.fn(),
  refetchBoard: vi.fn(),
  refetchBookingState: vi.fn(),
}));

vi.mock("@/lib/pwa-update", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/pwa-update")>();
  return {
    ...actual,
    hasPendingUpdate: () => state.pendingUpdate,
    applyPendingUpdate: () => state.applyUpdate(),
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => queryKey[0] === "courts-display"
    ? {
        data: {
          club: {
            name: state.clubName,
            logo_url: null,
            slot_minutes: 60,
            open_time: "17:00",
            last_slot_time: "19:00",
          },
          date: queryKey[2] ?? "2026-12-22",
          today: "2026-12-22",
          courts: [{ id: 1, name: "Court 1" }, { id: 2, name: "Court 2" }],
          bookings: queryKey[2] ? [] : [{ court_id: 1, start: "18:00", end: "19:00", type: null, label: "Riaan Jacobs vs Pieter van Wyk" }],
        },
        isLoading: false,
        refetch: state.refetchBoard,
      }
    : queryKey[0] === "bookings" ? { data: undefined, isLoading: false } : { data: { enabled: state.bookingEnabled }, isLoading: false, refetch: state.refetchBookingState },
}));

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
Object.defineProperty(Element.prototype, "scrollTo", { value: vi.fn(), writable: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T16:00:00Z"));
  state.clubName = "Riverside Squash Club";
  state.bookingEnabled = true;
  state.pendingUpdate = false;
  state.applyUpdate.mockReset();
  state.refetchBoard.mockReset();
  state.refetchBookingState.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderDisplay(path = "/courts-display/test-token?view=now") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/courts-display/:token" element={<CourtsDisplay />} /></Routes>
    </MemoryRouter>,
  );
}

describe("court display Now view", () => {
  it("opens the shared member day layout by default without offering a private waiting list", () => {
    renderDisplay("/courts-display/test-token");
    expect(screen.getByRole("region", { name: "Court schedule grid" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Court 2, 19:00, free" })).toBeVisible();
    expect(screen.queryByText(/we can email you if it opens/)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Choose a day" }).querySelectorAll("button")).toHaveLength(8);
  });
  it("shows full booking names and preserves free-court and manage-booking destinations", () => {
    renderDisplay();
    const region = screen.getByRole("region", { name: "Courts at 18:00" });
    expect(within(region).getByText("Riaan Jacobs vs Pieter van Wyk", { exact: true })).toBeVisible();
    expect(within(region).getByRole("link", { name: "Book Court 2 at 18:00" }))
      .toHaveAttribute("href", "/courts-display/test-token/book?court=2&time=18:00");
    expect(within(region).getByRole("link", { name: "Move or cancel the 18:00 booking on Court 1" }))
      .toHaveAttribute("href", "/courts-display/test-token/book?manage=1&court=1&time=18:00");
  });

  it("changes the selected time and switches to and from the whole-day grid", () => {
    renderDisplay();
    fireEvent.click(screen.getByRole("button", { name: "Show courts at 19:00" }));
    expect(screen.getByRole("region", { name: "Courts at 19:00" })).toBeVisible();
    expect(screen.getByText("2 courts free", { exact: true })).toBeVisible();
    expect(screen.getByRole("link", { name: "Book Court 1 at 19:00" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    expect(screen.getByRole("region", { name: "Court schedule grid" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Courts at 19:00" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Now view" }));
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();
  });

  it("returns a view-only club from the whole-day grid to Now", () => {
    state.bookingEnabled = false;
    renderDisplay();
    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    expect(screen.getByRole("region", { name: "Court schedule grid" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Now view" }));
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();
  });

  it("returns to Now after a minute untouched, and activity restarts the minute", () => {
    renderDisplay();
    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    act(() => { vi.advanceTimersByTime(50_000); });
    fireEvent.pointerDown(window);
    act(() => { vi.advanceTimersByTime(50_000); });
    expect(screen.getByRole("region", { name: "Court schedule grid" })).toBeVisible();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Show courts at 19:00" }));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();
  });

  it("offers today plus seven days, carries the chosen day into booking links and returns to today when idle", () => {
    renderDisplay();
    const days = within(screen.getByRole("group", { name: "Choose a day" })).getAllByRole("button");
    expect(days).toHaveLength(2);
    // Arrows step one day at a time and stop at either end of the week.
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByRole("link", { name: "Book Court 1 at 18:00" })).toHaveAttribute("href", "/courts-display/test-token/book?court=1&time=18:00&date=2026-12-23");
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    // Another day: nothing has ended, so the 17:00 slot that is over today can be booked there.
    fireEvent.click(screen.getByRole("button", { name: "Show courts at 17:00" }));
    expect(screen.getByRole("link", { name: "Book Court 1 at 17:00" }))
      .toHaveAttribute("href", "/courts-display/test-token/book?court=1&time=17:00&date=2026-12-24");

    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    expect(screen.getByRole("button", { name: "Court 2, 19:00, free" })).toBeVisible();

    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole("button", { name: "Previous day" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Move or cancel the 18:00 booking on Court 1" }))
      .toHaveAttribute("href", "/courts-display/test-token/book?manage=1&court=1&time=18:00");
  });

  it("opens the Now view for every club", () => {
    state.clubName = "Uitsig Squash Club";
    renderDisplay();
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();
    expect(screen.getByRole("button", { name: "See whole day" })).toBeVisible();
  });

  it("applies a waiting app update automatically once resting on Now, not mid-browse", () => {
    renderDisplay();
    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    state.pendingUpdate = true;
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
    expect(state.applyUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Now view" }));
    expect(state.applyUpdate).toHaveBeenCalledTimes(1);
  });

  it("refreshes board and booking state immediately when the tab wakes up", () => {
    renderDisplay();
    fireEvent(window, new Event("focus"));
    expect(state.refetchBoard).toHaveBeenCalledTimes(1);
    expect(state.refetchBookingState).toHaveBeenCalledTimes(1);
  });

  it("refreshes bookings in either view without changing the selected day", () => {
    renderDisplay();
    fireEvent.click(screen.getByRole("button", { name: "Refresh court bookings" }));
    expect(state.refetchBoard).toHaveBeenCalledTimes(1);
    expect(state.refetchBookingState).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    fireEvent.click(screen.getByRole("button", { name: "See whole day" }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh court bookings" }));
    expect(state.refetchBoard).toHaveBeenCalledTimes(2);
    expect(state.refetchBookingState).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("region", { name: "Court schedule grid" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Choose a day" })).toBeVisible();
  });
});
