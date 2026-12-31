import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CourtQrBooking from "@/pages/CourtQrBooking";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), solo: true, account: null as any, bookResponse: null as any }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: mock.rpc }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
beforeEach(() => {
  mock.solo = true;
  mock.account = null;
  mock.bookResponse = null;
  mock.rpc.mockReset().mockImplementation(async (name: string) => ({ error: null, data: {
    court_display_board: null,
    court_qr_booking_state: { enabled: true },
    court_qr_booking_sign_in: { ok: true, token: "session", name: "Test member", today: "2026-12-22", daysAhead: 0 },
    booking_message_options: { confirmationEnabled: true, reminderEnabled: true, confirmation: ["inapp"], reminder: [], hours: 3, smsEnabled: true, whatsappEnabled: true, smsPayer: "member", whatsappPayer: "member", smsRate: .3, whatsappRate: .45, currency: "ZAR" },
    court_qr_booking_mine: [],
    court_qr_booking_day: { rules: { soloAllowed: mock.solo }, courts: [{ courtId: 1, slots: [{ startTime: "18:00", available: true }] }], courtNames: { "1": "Court 1" }, account: mock.account ?? undefined },
    court_qr_booking_search: [{ id: "partner", display_name: "Test partner" }],
    court_qr_booking_book: mock.bookResponse ?? { bookingId: "saved" },
  }[name] }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
async function open(path = "/courts-display/display/book") {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}><Routes><Route path="/courts-display/:token/book" element={<CourtQrBooking />} /></Routes></MemoryRouter></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("Member number"), { target: { value: "123" } });
  fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: "1234" } });
  fireEvent.click(screen.getByRole("button", { name: /^Log in$/ }));
  await screen.findByTestId("booking-open-slot-1-18:00");
}
async function partner() {
  fireEvent.change(screen.getByPlaceholderText("Search for your partner"), { target: { value: "Test" } });
  fireEvent.click(await screen.findByRole("button", { name: /^Test partner$/ }));
}
async function book() {
  fireEvent.click(screen.getByTestId("booking-open-slot-1-18:00"));
  fireEvent.click(await screen.findByRole("button", { name: /^Confirm booking$/ }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith("court_qr_booking_book", expect.any(Object)));
  return mock.rpc.mock.calls.find(([name]) => name === "court_qr_booking_book")![1];
}
describe("external booking fee choice", () => {
  it("hides messages for a tapped slot within three slots and saves no channels", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T17:00:00+02:00"));
    await open("/courts-display/display/book?court=1&time=18:00");
    expect(screen.queryByRole("region", { name: "Booking messages" })).not.toBeInTheDocument();
    expect(await book()).toMatchObject({ _message_choices: { confirmation: [], reminder: [] } });
  });
  it("keeps message choices for a later tapped slot", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T16:00:00+02:00"));
    await open("/courts-display/display/book?court=1&time=18:00");
    expect(await screen.findByRole("region", { name: "Booking messages" })).toBeInTheDocument();
  });
  it("shares by default after selecting a member partner", async () => {
    await open(); await partner();
    expect(screen.getByRole("checkbox", { name: "Share light fees" })).toBeChecked();
    expect(await book()).toMatchObject({ _opponent_member_id: "partner", _share_light_fees: true });
  });
  it("allows the booker to untick sharing", async () => {
    await open(); await partner();
    fireEvent.click(screen.getByRole("checkbox", { name: "Share light fees" }));
    expect(await book()).toMatchObject({ _share_light_fees: false });
  });
  it("solo bookings have no shared fees", async () => {
    await open();
    expect(screen.getByRole("checkbox", { name: "Share light fees" })).toBeDisabled();
    expect(await book()).toMatchObject({ _opponent_member_id: null, _share_light_fees: false });
  });
  it("passes independent paid-message choices to the QR writer", async () => {
    await open(); await partner();
    fireEvent.click(screen.getAllByRole("checkbox", { name: "SMS — R0.30 per SMS segment" })[0]);
    fireEvent.click(screen.getAllByRole("checkbox", { name: "WhatsApp — R0.45 per message" })[1]);
    expect(await book()).toMatchObject({ _message_choices: { confirmation: ["inapp", "sms"], reminder: ["whatsapp"] } });
  });
  it("disables the Book button and free slots when available credit is too low", async () => {
    mock.account = { balance: -50, availableToSpend: -50, bookingAllowed: false, currency: "ZAR", creditRequired: true, freeLights: false };
    await open("/courts-display/display/book?court=1&time=18:00");
    expect(screen.getByText("Your available credit is too low to book. Please go to My Account in the SquashHub app and top up.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Book Court 1 at 18:00" })).toBeDisabled();
    expect(screen.getByTestId("booking-open-slot-1-18:00")).toBeDisabled();
    expect(mock.rpc.mock.calls.some(([name]) => name === "court_qr_booking_book")).toBe(false);
  });
  it("offers one clearly warned grace booking when credit is too low", async () => {
    mock.account = { balance: -50, availableToSpend: -50, bookingAllowed: false, currency: "ZAR", creditRequired: true, freeLights: false, graceAvailable: true, graceUsed: false };
    mock.bookResponse = { bookingId: "saved", graceUsed: true };
    await open();
    expect(screen.getByText("Your credit is too low to make a booking. We will allow it this time, but please top up your account for future bookings. This is your first and last grace booking.")).toBeVisible();
    expect(screen.getByTestId("booking-open-slot-1-18:00")).toBeEnabled();
    fireEvent.click(screen.getByTestId("booking-open-slot-1-18:00"));
    expect(await screen.findByRole("button", { name: "Confirm booking" })).toBeVisible();
    expect(screen.getByText(/Your credit is too low to make a booking\. We will allow it this time, but please top up your account for future bookings\. This is your first and last grace booking\./)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Confirm booking" }));
    expect(await screen.findByText("Booking made")).toBeVisible();
    expect(screen.getByText("Your one-time grace booking has been used. Please top up your account before making another booking.")).toBeVisible();
  });
  it("blocks further low-credit bookings after the grace has been used", async () => {
    mock.account = { balance: -50, availableToSpend: -50, bookingAllowed: false, currency: "ZAR", creditRequired: true, freeLights: false, graceAvailable: false, graceUsed: true };
    await open("/courts-display/display/book?court=1&time=18:00");
    expect(screen.getByText("Your one-time grace booking has been used. Please top up your account before making another booking. Your available credit is too low to book. Please go to My Account in the SquashHub app and top up.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Book Court 1 at 18:00" })).toBeDisabled();
    expect(screen.getByTestId("booking-open-slot-1-18:00")).toBeDisabled();
  });
  it("still lets a free-lights member book with a negative balance", async () => {
    mock.account = { balance: -50, availableToSpend: -50, bookingAllowed: true, currency: "ZAR", creditRequired: false, freeLights: true };
    await open();
    expect(screen.getByText("Your court lights are free, so you can book without credit.")).toBeVisible();
    expect(screen.getByTestId("booking-open-slot-1-18:00")).toBeEnabled();
    expect(await book()).toMatchObject({ _court_id: 1, _start_time: "18:00" });
  });
  it("requires a partner when the effective solo rule says no", async () => {
    mock.solo = false; await open();
    fireEvent.click(screen.getByTestId("booking-open-slot-1-18:00"));
    expect(screen.queryByRole("button", { name: "Confirm booking" })).not.toBeInTheDocument();
    expect(mock.rpc.mock.calls.some(([name]) => name === "court_qr_booking_book")).toBe(false);
  });
});