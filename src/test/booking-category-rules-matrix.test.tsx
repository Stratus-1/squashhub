import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent, waitFor } from "@testing-library/react";

const saved: any[] = [];
const updateClub = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-club", () => ({
  useFeeCategories: () => ({ data: [
    { id: "premium", name: "Premium", active: true },
    { id: "scholar", name: "Scholar", active: true },
    { id: "pass", name: "Day pass", active: true, visitor_pass_kind: "day" },
  ] }),
  useUpdateClub: () => ({ mutateAsync: updateClub, isPending: false }),
}));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ symbol: "R" }) }));
vi.mock("@/components/club-admin/CreditBookingCrossRef", () => ({ DefaultCreditNote: () => null }));
vi.mock("@/hooks/use-booking-category-rules", () => ({
  useBookingCategoryRules: () => ({ data: saved }),
  useSaveBookingCategoryRules: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { BookingCategoryRulesMatrix } from "@/components/club-admin/BookingCategoryRulesMatrix";

const club: any = {
  id: "c1", max_bookings_per_day: 3, max_peak_bookings_per_day: 1, peak_limit_off_same_day: true, booking_days_ahead: 7,
  block_back_to_back_bookings: false, peak_cancel_restrict_enabled: true, peak_penalties_enabled: true, peak_late_cancel_allowed: true,
  peak_late_cancel_fee: 50, peak_no_show_fee: 50, lights_integration_enabled: true, light_fee_per_hour: 42, booking_slot_minutes: 45, uses_gobook: false,
  min_booking_balance: 20, allow_solo_bookings: false, require_visitor_for_member_booking: false,
  allow_simultaneous_court_bookings: false,
};
afterEach(() => { cleanup(); saved.length = 0; updateClub.mockClear(); });

describe("Rules per membership type table", () => {
  it("shows the club's saved settings as the Club standard and one row per playing membership type", () => {
    render(<BookingCategoryRulesMatrix club={club} />);
    const peak = within(screen.getByTestId("peak-rules-table"));
    expect(peak.getByText("Club standard")).toBeInTheDocument();
    expect((peak.getByLabelText("Club standard: peak games per day") as HTMLInputElement).value).toBe("1");
    expect((peak.getByLabelText("Club standard: peak hours: no limit same day") as HTMLSelectElement).value).toBe("y");
    expect(peak.getAllByText("With penalty").length).toBeGreaterThan(0);
    expect(peak.getByText("Premium")).toBeInTheDocument();
    expect(peak.getByText("Scholar")).toBeInTheDocument();
    expect(peak.queryByText("Day pass")).toBeNull();
    // Nothing changed yet: every membership type follows the standard.
    expect((peak.getByLabelText("Scholar: may book in peak") as HTMLSelectElement).value).toBe("");
    expect((peak.getByLabelText("Scholar: no-show penalty") as HTMLInputElement).placeholder).toBe("= R50");
    expect((peak.getByLabelText("Scholar: peak light fee per slot") as HTMLInputElement).placeholder).toBe("= R31.5");
    expect((peak.getByLabelText("Club standard: peak light fee per slot") as HTMLInputElement).value).toBe("31.5");
    const normal = within(screen.getByTestId("normal-rules-table"));
    expect((normal.getByLabelText("Scholar: normal light fee per slot") as HTMLInputElement).placeholder).toBe("= R31.5");
    expect((normal.getByLabelText("Club standard: games per day") as HTMLInputElement).value).toBe("3");
    expect((normal.getByLabelText("Club standard: normal hours: no limit same day") as HTMLSelectElement).value).toBe("n");
    expect((normal.getByLabelText("Scholar: normal hours: no limit same day") as HTMLSelectElement).value).toBe("");
    expect((normal.getByLabelText("Club standard: days ahead") as HTMLInputElement).value).toBe("7");
    expect((within(screen.getByTestId("same-time-court-rule")).getByLabelText("Club standard: minimum balance amount") as HTMLInputElement).value).toBe("20");
    expect((normal.getByLabelText("Club standard: solo bookings allowed") as HTMLSelectElement).value).toBe("n");
    expect((normal.getByLabelText("Scholar: minimum balance choice") as HTMLSelectElement).value).toBe("");
    expect((normal.getByLabelText("Scholar: solo bookings allowed") as HTMLSelectElement).value).toBe("");
    expect((peak.getByLabelText("Scholar: solo bookings allowed") as HTMLSelectElement).value).toBe("");
  });

  it("shows a membership type's saved changes", () => {
    saved.push({ fee_category_id: "scholar", peak_allowed: false, no_show_penalty: 20, book_allowed: null, max_per_day: null, max_peak_per_day: null,
      peak_limit_off_same_day: null, booking_limit_off_same_day: true, advance_days: null, back_to_back_blocked: null, late_cancel_mode: null, late_cancel_penalty: null,
      peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25, allow_solo_bookings: true, min_booking_balance: 10, min_booking_balance_disabled: null });
    render(<BookingCategoryRulesMatrix club={club} />);
    expect((screen.getByLabelText("Scholar: may book in peak") as HTMLSelectElement).value).toBe("n");
    expect((screen.getByLabelText("Scholar: no-show penalty") as HTMLInputElement).value).toBe("20");
    expect((screen.getByLabelText("Scholar: peak light fee per slot") as HTMLInputElement).value).toBe("45");
    expect((screen.getByLabelText("Scholar: normal light fee per slot") as HTMLInputElement).value).toBe("18.75");
    expect((screen.getByLabelText("Scholar: minimum balance choice") as HTMLSelectElement).value).toBe("amount");
    expect((screen.getByLabelText("Scholar: minimum balance amount") as HTMLInputElement).value).toBe("10");
    expect((within(screen.getByTestId("normal-rules-table")).getByLabelText("Scholar: solo bookings allowed") as HTMLSelectElement).value).toBe("y");
    expect((within(screen.getByTestId("normal-rules-table")).getByLabelText("Scholar: normal hours: no limit same day") as HTMLSelectElement).value).toBe("y");
    expect((screen.getByLabelText("Premium: peak light fee per slot") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Premium: may book in peak") as HTMLSelectElement).value).toBe("");
  });

  it("a GoBook club gets the Apply GoBook rules tick and no membership-type rows", () => {
    render(<BookingCategoryRulesMatrix club={{ ...club, uses_gobook: true }} />);
    expect(screen.getByLabelText("Apply GoBook rules")).toBeChecked();
    expect(screen.queryByLabelText("Scholar: may book in peak")).toBeNull();
    expect(screen.getByLabelText("Club standard: games per day")).toBeInTheDocument();
  });

  it("shares one solo choice across both periods and supports an explicit no-minimum override", () => {
    render(<BookingCategoryRulesMatrix club={club} />);
    const peak = within(screen.getByTestId("peak-rules-table"));
    const normal = within(screen.getByTestId("normal-rules-table"));
    fireEvent.change(peak.getByLabelText("Scholar: solo bookings allowed"), { target: { value: "y" } });
    expect((normal.getByLabelText("Scholar: solo bookings allowed") as HTMLSelectElement).value).toBe("y");
    fireEvent.change(normal.getByLabelText("Scholar: minimum balance choice"), { target: { value: "off" } });
    expect((normal.getByLabelText("Scholar: minimum balance choice") as HTMLSelectElement).value).toBe("off");
    expect(normal.queryByLabelText("Scholar: minimum balance amount")).toBeNull();
  });

  it("saves club defaults from the matrix and updates inherited amounts without touching type overrides", async () => {
    saved.push({ fee_category_id: "scholar", no_show_penalty: 20 });
    render(<BookingCategoryRulesMatrix club={club} />);
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
    fireEvent.change(screen.getByLabelText("Club standard: no-show penalty"), { target: { value: "75" } });
    expect((screen.getByLabelText("Premium: no-show penalty") as HTMLInputElement).placeholder).toBe("= R75");
    expect((screen.getByLabelText("Scholar: no-show penalty") as HTMLInputElement).value).toBe("20");
    fireEvent.change(screen.getByLabelText("Club standard: cancel in the last slot before"), { target: { value: "not_allowed" } });
    fireEvent.change(screen.getByLabelText("Club standard: normal hours: no limit same day"), { target: { value: "n" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(updateClub).toHaveBeenCalledWith(expect.objectContaining({
      peak_cancel_restrict_enabled: true, peak_penalties_enabled: true, peak_late_cancel_allowed: false,
      peak_late_cancel_fee: 50, peak_no_show_fee: 75, booking_limit_off_same_day: false,
    })));
  });

  it("keeps same-time court bookings with the booking rules and saves the club switch", async () => {
    render(<BookingCategoryRulesMatrix club={club} />);
    const choice = screen.getByLabelText("Allow same-time bookings on different courts");
    expect(choice).toBeDisabled();
    expect(choice).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
    expect(choice).toBeEnabled();
    fireEvent.click(choice);
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(updateClub).toHaveBeenCalledWith(expect.objectContaining({
      allow_simultaneous_court_bookings: true,
    })));
  });

  it("saves the shared minimum above the tables without replacing membership overrides", async () => {
    saved.push({ fee_category_id: "scholar", min_booking_balance: 10 });
    render(<BookingCategoryRulesMatrix club={club} />);
    const shared = within(screen.getByTestId("same-time-court-rule"));
    expect(shared.getByLabelText("Club standard: minimum balance amount")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
    fireEvent.change(shared.getByLabelText("Club standard: minimum balance amount"), { target: { value: "30" } });
    expect((screen.getByLabelText("Scholar: minimum balance amount") as HTMLInputElement).value).toBe("10");
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(updateClub).toHaveBeenCalledWith(expect.objectContaining({ min_booking_balance: 30 })));
  });

  it("does not turn on charging when only a standard amount changes", async () => {
    render(<BookingCategoryRulesMatrix club={{ ...club, peak_penalties_enabled: false }} />);
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
    fireEvent.change(screen.getByLabelText("Club standard: no-show penalty"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(updateClub).toHaveBeenCalledWith(expect.objectContaining({ peak_penalties_enabled: false, peak_no_show_fee: 60 })));
  });

  it("saves a 45-minute R30 slot fee as the existing R40 hourly rate", async () => {
    render(<BookingCategoryRulesMatrix club={club} />);
    expect((screen.getByLabelText("Club standard: peak light fee per slot") as HTMLInputElement).value).toBe("31.5");
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
    fireEvent.change(screen.getByLabelText("Club standard: peak light fee per slot"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(updateClub).toHaveBeenCalledWith(expect.objectContaining({ light_fee_per_hour: 40 })));
  });

  it("hides penalty amounts where the club has no SquashHub court lights", () => {
    render(<BookingCategoryRulesMatrix club={{ ...club, lights_integration_enabled: false }} />);
    expect(screen.queryByLabelText("Scholar: no-show penalty")).toBeNull();
    expect(screen.getByLabelText("Scholar: cancel in the last slot before")).toBeInTheDocument();
  });
});
