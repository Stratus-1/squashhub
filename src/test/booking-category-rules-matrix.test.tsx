import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

const saved: any[] = [];
vi.mock("@/hooks/use-club", () => ({
  useFeeCategories: () => ({ data: [
    { id: "premium", name: "Premium", active: true },
    { id: "scholar", name: "Scholar", active: true },
    { id: "pass", name: "Day pass", active: true, visitor_pass_kind: "day" },
  ] }),
  useUpdateClub: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ symbol: "R" }) }));
vi.mock("@/hooks/use-booking-category-rules", () => ({
  useBookingCategoryRules: () => ({ data: saved }),
  useSaveBookingCategoryRules: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { BookingCategoryRulesMatrix } from "@/components/club-admin/BookingCategoryRulesMatrix";

const club: any = {
  id: "c1", max_bookings_per_day: 3, max_peak_bookings_per_day: 1, peak_limit_off_same_day: true, booking_days_ahead: 7,
  block_back_to_back_bookings: false, peak_cancel_restrict_enabled: true, peak_penalties_enabled: true, peak_late_cancel_allowed: true,
  peak_late_cancel_fee: 50, peak_no_show_fee: 50, lights_integration_enabled: true, light_fee_per_hour: 42, uses_gobook: false,
};
afterEach(() => { cleanup(); saved.length = 0; });

describe("Rules per membership type table", () => {
  it("shows the club's saved settings as the Club standard and one row per playing membership type", () => {
    render(<BookingCategoryRulesMatrix club={club} />);
    const peak = within(screen.getByTestId("peak-rules-table"));
    expect(peak.getByText("Club standard")).toBeInTheDocument();
    expect((peak.getByLabelText("Club standard: peak games per day") as HTMLInputElement).value).toBe("1");
    expect((peak.getByLabelText("Club standard: no peak limit on the day") as HTMLSelectElement).value).toBe("y");
    expect(peak.getAllByText("With penalty").length).toBeGreaterThan(0);
    expect(peak.getByText("Premium")).toBeInTheDocument();
    expect(peak.getByText("Scholar")).toBeInTheDocument();
    expect(peak.queryByText("Day pass")).toBeNull();
    // Nothing changed yet: every membership type follows the standard.
    expect((peak.getByLabelText("Scholar: may book in peak") as HTMLSelectElement).value).toBe("");
    expect((peak.getByLabelText("Scholar: no-show penalty") as HTMLInputElement).placeholder).toBe("= R50");
    expect((peak.getByLabelText("Scholar: peak light fee per hour") as HTMLInputElement).placeholder).toBe("= R42");
    expect((peak.getByLabelText("Club standard: peak light fee per hour") as HTMLInputElement).value).toBe("42");
    const normal = within(screen.getByTestId("normal-rules-table"));
    expect((normal.getByLabelText("Scholar: normal light fee per hour") as HTMLInputElement).placeholder).toBe("= R42");
    expect((normal.getByLabelText("Club standard: games per day") as HTMLInputElement).value).toBe("3");
    expect((normal.getByLabelText("Club standard: days ahead") as HTMLInputElement).value).toBe("7");
  });

  it("shows a membership type's saved changes", () => {
    saved.push({ fee_category_id: "scholar", peak_allowed: false, no_show_penalty: 20, book_allowed: null, max_per_day: null, max_peak_per_day: null,
      peak_limit_off_same_day: null, advance_days: null, back_to_back_blocked: null, late_cancel_mode: null, late_cancel_penalty: null,
      peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25 });
    render(<BookingCategoryRulesMatrix club={club} />);
    expect((screen.getByLabelText("Scholar: may book in peak") as HTMLSelectElement).value).toBe("n");
    expect((screen.getByLabelText("Scholar: no-show penalty") as HTMLInputElement).value).toBe("20");
    expect((screen.getByLabelText("Scholar: peak light fee per hour") as HTMLInputElement).value).toBe("60");
    expect((screen.getByLabelText("Scholar: normal light fee per hour") as HTMLInputElement).value).toBe("25");
    expect((screen.getByLabelText("Premium: peak light fee per hour") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Premium: may book in peak") as HTMLSelectElement).value).toBe("");
  });

  it("a GoBook club gets the Apply GoBook rules tick and no membership-type rows", () => {
    render(<BookingCategoryRulesMatrix club={{ ...club, uses_gobook: true }} />);
    expect(screen.getByLabelText("Apply GoBook rules")).toBeChecked();
    expect(screen.queryByLabelText("Scholar: may book in peak")).toBeNull();
    expect(screen.getByLabelText("Club standard: games per day")).toBeInTheDocument();
  });

  it("hides penalty amounts where the club has no SquashHub court lights", () => {
    render(<BookingCategoryRulesMatrix club={{ ...club, lights_integration_enabled: false }} />);
    expect(screen.queryByLabelText("Scholar: no-show penalty")).toBeNull();
    expect(screen.getByLabelText("Scholar: cancel in the last slot before")).toBeInTheDocument();
  });
});
