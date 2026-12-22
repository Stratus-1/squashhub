import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CourtsDisplay from "@/pages/CourtsDisplay";

const state = vi.hoisted(() => ({
  clubName: "Riverside Squash Club",
  bookingEnabled: true,
}));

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
          date: "2026-12-22",
          courts: [{ id: 1, name: "Court 1" }, { id: 2, name: "Court 2" }],
          bookings: [{ court_id: 1, start: "18:00", end: "19:00", type: null, label: "Riaan Jacobs vs Pieter van Wyk" }],
        },
        isLoading: false,
      }
    : { data: { enabled: state.bookingEnabled }, isLoading: false },
}));

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
Object.defineProperty(Element.prototype, "scrollTo", { value: vi.fn(), writable: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T16:00:00Z"));
  state.clubName = "Riverside Squash Club";
  state.bookingEnabled = true;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderDisplay() {
  return render(
    <MemoryRouter initialEntries={["/courts-display/test-token"]}>
      <Routes><Route path="/courts-display/:token" element={<CourtsDisplay />} /></Routes>
    </MemoryRouter>,
  );
}

describe("court display Now view", () => {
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

  it("opens the Now view for every club", () => {
    state.clubName = "Uitsig Squash Club";
    renderDisplay();
    expect(screen.getByRole("region", { name: "Courts at 18:00" })).toBeVisible();
    expect(screen.getByRole("button", { name: "See whole day" })).toBeVisible();
  });
});
