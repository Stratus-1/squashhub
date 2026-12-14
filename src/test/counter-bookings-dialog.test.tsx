import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CounterBookingsButton } from "@/components/bar/CounterBookingsDialog";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));

const answers: Record<string, unknown> = {
  bar_counter_bookings_state: { enabled: true, daysAhead: 2, today: "2026-12-15" },
  bar_counter_search_members: [{ id: "m1", display_name: "Jan Goosen", member_number: 12 }],
  bar_counter_member_bookings: [{ id: "b1", date: "2026-12-16", start_time: "17:15", end_time: "18:00", court: "Court 2", with: null, late_fee: 0, locked: false }],
  bar_counter_booking_day: { courtNames: { "1": "Court 1" }, courts: [{ courtId: 1, slots: [{ startTime: "18:00", available: true }, { startTime: "18:45", available: false, reason: "Court already booked" }] }] },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation(async (name: string) => ({ error: null, data: answers[name] ?? { ok: true } }));
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CounterBookingsButton token="pin-token" operator="Thabo" /></QueryClientProvider>);

async function pickMember() {
  fireEvent.click(await screen.findByRole("button", { name: "Court bookings" }));
  fireEvent.change(screen.getByLabelText("Find the member (name or number)"), { target: { value: "goo" } });
  fireEvent.click(await screen.findByRole("button", { name: /Jan Goosen/ }));
}

describe("court bookings in Counter mode", () => {
  it("shows no button while the club has the switch off", async () => {
    mocks.rpc.mockImplementation(async () => ({ error: null, data: { enabled: false } }));
    mount();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("bar_counter_bookings_state", { _token: "pin-token" }));
    expect(screen.queryByRole("button", { name: "Court bookings" })).toBeNull();
  });

  it("books an open slot for the chosen member under the barman's PIN session", async () => {
    mount();
    await pickMember();
    fireEvent.click(await screen.findByRole("button", { name: "18:00" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("bar_counter_book_for_member", {
      _token: "pin-token", _member_id: "m1", _court_id: 1, _date: "2026-12-15", _start_time: "18:00", _opponent_member_id: null,
    }));
    expect(screen.queryByRole("button", { name: "18:45" })).toBeNull();
  });

  it("cancels the member's own upcoming booking only after the barman confirms", async () => {
    mount();
    await pickMember();
    await screen.findByText(/Court 2/);
    (window.confirm as any).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.rpc).not.toHaveBeenCalledWith("bar_counter_cancel_member_booking", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("bar_counter_cancel_member_booking", { _token: "pin-token", _member_id: "m1", _booking_id: "b1" }));
  });
});
