import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECURRING_SETTINGS, allowedPeriods, arrearsOfferOpen, clubRecurringAvailable,
  hasMonthlyMembershipFee, membershipPaidInFull, monthlyInstalment, nextDebitDate, firstDebitDay, planChargeExtra, recurringGatewayFor, supportsRecurring,
} from "@/lib/recurring-payments";

const s = { ...DEFAULT_RECURRING_SETTINGS("c"), allowed_months: [3, 6, 12], arrears_enabled: true,
  arrears_from: "2026-10-01", arrears_until: "2026-12-31", arrears_max_months: 6, arrears_min_amount: 200 };

describe("recurring payments", () => {
  it("hides zero-fee memberships even when unrelated charges are outstanding", () => {
    expect(hasMonthlyMembershipFee({ annual_fee: 0, monthly_fee: null }, 500)).toBe(false);
  });
  it("offers monthly setup for payable memberships before invoicing", () => {
    expect(hasMonthlyMembershipFee({ annual_fee: 2580, monthly_fee: 235 }, 0)).toBe(true);
  });
  it("recognises a monthly-only membership fee", () => {
    expect(hasMonthlyMembershipFee({ annual_fee: 0, monthly_fee: 95 }, 0)).toBe(true);
  });
  it("does not offer generic setup without payable fees", () => {
    expect(hasMonthlyMembershipFee(null, 0)).toBe(false);
    expect(hasMonthlyMembershipFee(null, 1200)).toBe(true);
  });
  it("stops offering monthly setup once the membership fee is paid in full", () => {
    const paid2027 = { fee_type: "renewal", amount: 2650, paid: true, season_year: 2027, invoice_renewal_date: "2027-01-01" };
    expect(membershipPaidInFull([paid2027], "2026-12-29")).toBe(true);
    expect(membershipPaidInFull([paid2027], "2027-06-15")).toBe(true);
  });
  it("keeps offering monthly setup while a membership fee is unpaid or before any invoice", () => {
    expect(membershipPaidInFull([], "2026-12-29")).toBe(false);
    expect(membershipPaidInFull([{ fee_type: "renewal", amount: 2650, paid: false, season_year: 2027, invoice_renewal_date: "2027-01-01" }], "2026-12-29")).toBe(false);
    // Last year paid, the new year's invoice not out yet: still offered.
    expect(membershipPaidInFull([{ fee_type: "renewal", amount: 2500, paid: true, season_year: 2026, invoice_renewal_date: "2026-01-01" }], "2026-12-29")).toBe(false);
    // Paid court lights or tournament entries are not the membership fee.
    expect(membershipPaidInFull([{ fee_type: "tournament_entry", amount: 310, paid: true, season_year: 2027 }], "2026-12-29")).toBe(false);
  });
  it("offers monthly setup again three months before the next renewal", () => {
    const paid2027 = { fee_type: "renewal", amount: 2650, paid: true, season_year: 2027, invoice_renewal_date: "2027-01-01" };
    expect(membershipPaidInFull([paid2027], "2027-09-30")).toBe(true);
    expect(membershipPaidInFull([paid2027], "2027-10-01")).toBe(false);
  });
  it("gateway capability comes from one list", () => {
    expect(supportsRecurring("payfast")).toBe(true);
    expect(supportsRecurring("yoco")).toBe(false);
    expect(recurringGatewayFor({ payment_gateway: "yoco", payment_gateways: ["stitch"] })).toBe("stitch");
  });
  it("club switch hides recurring", () => {
    expect(clubRecurringAvailable("payfast", { ...s, recurring_enabled: false })).toBe(false);
    expect(clubRecurringAvailable("payfast", s)).toBe(true);
  });
  it("periods filtered and capped for balances", () => {
    expect(allowedPeriods(s)).toEqual([3, 6, 12]);
    expect(allowedPeriods(s, true)).toEqual([3, 6]);
  });
  it("offer window and minimum", () => {
    expect(arrearsOfferOpen(s, 500, "2026-09-30")).toBe(false);
    expect(arrearsOfferOpen(s, 500, "2026-10-01")).toBe(true);
    expect(arrearsOfferOpen(s, 150, "2026-11-01")).toBe(false);
    expect(arrearsOfferOpen(s, 500, "2027-01-01")).toBe(false);
  });
  it("instalments cover the balance and never over-collect", () => {
    expect(monthlyInstalment(1000, 3)).toBe(333.34);
    expect(planChargeExtra({ total_amount: 1000, monthly_extra: 333.34, amount_collected: 666.68 }, 900)).toBe(333.32);
    expect(planChargeExtra({ total_amount: 1000, monthly_extra: 333.34, amount_collected: 0 }, 100)).toBe(100);
    expect(planChargeExtra({ total_amount: 1000, monthly_extra: 333.34, amount_collected: 0 }, 0)).toBe(0);
  });
});

it("names the next day the card is charged, also from December into January", () => {
  const next = (day: number, today: Date) => nextDebitDate(day, today).toDateString();
  expect(next(1, new Date(2026, 11, 29, 17))).toBe("Fri Jan 01 2027");
  expect(next(29, new Date(2026, 11, 29, 17))).toBe("Fri Jan 29 2027");
  expect(next(31, new Date(2026, 11, 29, 17))).toBe("Thu Dec 31 2026");
  expect(next(30, new Date(2027, 0, 31))).toBe("Sun Feb 28 2027");
  expect(next(31, new Date(2027, 3, 10))).toBe("Fri Apr 30 2027");
});

it("counts the days as the server does, also just after midnight in South Africa", () => {
  expect(nextDebitDate(1, new Date("2026-12-31T22:30:00Z")).toDateString()).toBe("Fri Jan 01 2027");
  expect(nextDebitDate(31, new Date("2026-12-31T22:30:00Z")).toDateString()).toBe("Sun Jan 31 2027");
});

it("starts with a charge day that leaves a month between the first two payments, on every day of the year", () => {
  for (let day = 0; day < 731; day++) {
    const today = new Date(2027, 0, 1 + day, 12);
    const gap = Math.round((nextDebitDate(firstDebitDay("payfast", today), today).getTime() - new Date(2027, 0, 1 + day).getTime()) / 864e5);
    expect(gap, today.toDateString()).toBeGreaterThanOrEqual(28);
    expect(gap, today.toDateString()).toBeLessThanOrEqual(31);
  }
  expect(firstDebitDay("stitch", new Date(2026, 11, 29))).toBe(1);
});
