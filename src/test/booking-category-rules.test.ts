import { describe, expect, it } from "vitest";
import {
  clubForMember, clubLateCancelMode, dailyBookingLimitApplies, emptyRule, membershipTypeBlock, ruleFollowsStandard, rulesForCategory, standardRules,
} from "@/lib/bookings/category-rules";

// Uitsig as saved on 15 Dec 2026: 3 games a day, 1 in peak, no peak limit on the day for everyone.
const uitsig = {
  max_bookings_per_day: 3, max_peak_bookings_per_day: 1, peak_limit_off_same_day: true, booking_days_ahead: 7,
  block_back_to_back_bookings: false, peak_cancel_restrict_enabled: true, peak_penalties_enabled: true,
  peak_late_cancel_allowed: true, peak_late_cancel_fee: 50, peak_no_show_fee: 50, uses_gobook: false,
};

describe("booking rules per membership type", () => {
  it("keeps the club's existing settings as the club standard", () => {
    expect(standardRules(uitsig)).toEqual({
      book_allowed: true, peak_allowed: true, max_per_day: 3, max_peak_per_day: 1, peak_limit_off_same_day: true, booking_limit_off_same_day: false,
      advance_days: 7, back_to_back_blocked: false, late_cancel_mode: "penalty", late_cancel_penalty: 50, no_show_penalty: 50,
      peak_light_fee_per_hour: 0, normal_light_fee_per_hour: 0, min_booking_balance: null, solo_allowed: true,
    });
  });

  it("a membership type with nothing changed follows the club standard exactly", () => {
    expect(ruleFollowsStandard(emptyRule("premium"))).toBe(true);
    expect(rulesForCategory(uitsig, emptyRule("premium"))).toEqual(standardRules(uitsig));
    expect(rulesForCategory(uitsig, null)).toEqual(standardRules(uitsig));
  });

  it("Uitsig: only Premium keeps several peak bookings on the same day", () => {
    const club = { ...uitsig, peak_limit_off_same_day: false };
    const premium = { ...emptyRule("premium"), peak_limit_off_same_day: true };
    expect(rulesForCategory(club, premium).peak_limit_off_same_day).toBe(true);
    expect(rulesForCategory(club, emptyRule("scholar")).peak_limit_off_same_day).toBe(false);
  });

  it("normal-hours same-day exception is inherited per type and applies only today", () => {
    const club = { ...uitsig, booking_limit_off_same_day: false };
    const premium = { ...emptyRule("premium"), booking_limit_off_same_day: true };
    expect(rulesForCategory(club, premium).booking_limit_off_same_day).toBe(true);
    expect(rulesForCategory(club, emptyRule("scholar")).booking_limit_off_same_day).toBe(false);
    expect(dailyBookingLimitApplies(clubForMember(club, { booking_limit_off_same_day: true }), true)).toBe(false);
    expect(dailyBookingLimitApplies(clubForMember(club, { booking_limit_off_same_day: true }), false)).toBe(true);
    expect(dailyBookingLimitApplies(club, true)).toBe(true);
  });

  it("each membership type has its own penalty amounts; an amount on the standard applies until changed", () => {
    const scholar = { ...emptyRule("scholar"), late_cancel_penalty: 20, no_show_penalty: 20 };
    const honorary = { ...emptyRule("honorary"), late_cancel_mode: "allowed" as const, late_cancel_penalty: 0, no_show_penalty: 0 };
    expect(rulesForCategory(uitsig, scholar)).toMatchObject({ late_cancel_penalty: 20, no_show_penalty: 20, late_cancel_mode: "penalty" });
    expect(rulesForCategory(uitsig, honorary)).toMatchObject({ late_cancel_penalty: 0, no_show_penalty: 0, late_cancel_mode: "allowed" });
    expect(rulesForCategory({ ...uitsig, peak_no_show_fee: 80 }, scholar).no_show_penalty).toBe(20);
    expect(rulesForCategory({ ...uitsig, peak_no_show_fee: 80 }, emptyRule("premium")).no_show_penalty).toBe(80);
  });

  it("each membership type can allow solo bookings and set or disable its minimum balance", () => {
    const club = { ...uitsig, allow_solo_bookings: false, require_visitor_for_member_booking: true, min_booking_balance: 50 };
    expect(standardRules(club)).toMatchObject({ solo_allowed: false, min_booking_balance: 50 });
    const temporary = { ...emptyRule("temporary"), allow_solo_bookings: true, min_booking_balance: 10 };
    const honorary = { ...emptyRule("honorary"), allow_solo_bookings: false, min_booking_balance_disabled: true };
    expect(rulesForCategory(club, temporary)).toMatchObject({ solo_allowed: true, min_booking_balance: 10 });
    expect(rulesForCategory(club, honorary)).toMatchObject({ solo_allowed: false, min_booking_balance: null });
    expect(rulesForCategory(club, emptyRule("premium"))).toMatchObject({ solo_allowed: false, min_booking_balance: 50 });
  });

  it("a club that books through GoBook ignores membership-type changes", () => {
    const junior = { ...emptyRule("junior"), peak_allowed: false, max_per_day: 1 };
    const durbanville = { ...uitsig, uses_gobook: true };
    expect(rulesForCategory(durbanville, junior)).toEqual(standardRules(durbanville));
    expect(rulesForCategory({ ...uitsig, external_booking_provider: "gobook" }, junior).peak_allowed).toBe(true);
  });

  it("the club's late-cancel choice is read from its existing switches", () => {
    expect(clubLateCancelMode({ peak_cancel_restrict_enabled: false })).toBe("allowed");
    expect(clubLateCancelMode({ peak_cancel_restrict_enabled: true, peak_penalties_enabled: true, peak_late_cancel_allowed: true })).toBe("penalty");
    expect(clubLateCancelMode({ peak_cancel_restrict_enabled: true, peak_penalties_enabled: false, peak_late_cancel_allowed: true })).toBe("not_allowed");
  });

  it("a type that may not book in peak is stopped as the booker in peak only", () => {
    const junior = { peak_allowed: false, book_allowed: true };
    expect(membershipTypeBlock(junior, true)).toMatch(/can't book a court in peak time/);
    expect(membershipTypeBlock(junior, false)).toBeNull();
    // The Premium booker's own rules are checked, never the junior opponent's.
    expect(membershipTypeBlock({ peak_allowed: true, book_allowed: true }, true)).toBeNull();
    expect(membershipTypeBlock(null, true)).toBeNull();
  });

  it("the booking screen uses the member's limits and falls back to the club standard", () => {
    const club = { id: "c", max_bookings_per_day: 3, max_peak_bookings_per_day: 1, booking_days_ahead: 7, peak_limit_off_same_day: false, block_back_to_back_bookings: false };
    expect(clubForMember(club, null)).toBe(club);
    expect(clubForMember(club, { max_bookings_per_day: 1, booking_days_ahead: 3, peak_limit_off_same_day: true })).toMatchObject({
      id: "c", max_bookings_per_day: 1, max_peak_bookings_per_day: 1, booking_days_ahead: 3, peak_limit_off_same_day: true,
    });
    expect(clubForMember(club, { max_bookings_per_day: null }).max_bookings_per_day).toBe(3);
    expect(clubForMember({ ...club, min_booking_balance: 50, allow_solo_bookings: false, require_visitor_for_member_booking: true }, {
      min_booking_balance: null, allow_solo_bookings: true, require_visitor_for_member_booking: false,
    })).toMatchObject({ min_booking_balance: null, allow_solo_bookings: true, require_visitor_for_member_booking: false });
  });
});
