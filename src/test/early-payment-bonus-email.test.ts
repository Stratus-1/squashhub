import { describe, expect, it } from "vitest";
import { earlyBonusNote, recurringOffer } from "../../supabase/functions/send-renewal-invoices/renewal-notes";
import { earlyBonusAmount } from "@/hooks/use-early-payment-bonus";

const csir = { early_payment_bonus_enabled: true, early_payment_bonus_percent: 10, early_payment_bonus_pay_by: "2027-01-31", early_payment_bonus_season_year: 2027 };
const fee = { fee_type: "renewal", season_year: 2027, is_pass_through: false, auto_seeded: false, amount: 1560 };

describe("early payment bonus in the annual fee email", () => {
  it("states 10% and 31 January when the club has the bonus on", () => {
    expect(earlyBonusNote(csir, fee, "2026-12-08")).toEqual({ percent: "10", payBy: "31 January 2027", amount: 156 });
    expect(earlyBonusNote(csir, fee, "2027-01-31")).not.toBeNull();
  });
  it("says nothing when the bonus is off, the date has passed, or the fee is not the annual membership fee", () => {
    expect(earlyBonusNote({ ...csir, early_payment_bonus_enabled: false }, fee, "2026-12-08")).toBeNull();
    expect(earlyBonusNote(csir, fee, "2027-02-01")).toBeNull();
    expect(earlyBonusNote(csir, { ...fee, fee_type: "league_affiliation" }, "2026-12-08")).toBeNull();
    expect(earlyBonusNote(csir, { ...fee, is_pass_through: true }, "2026-12-08")).toBeNull();
    expect(earlyBonusNote(csir, { ...fee, season_year: 2026 }, "2026-12-08")).toBeNull();
  });
  it("a R1,000 fee at 10% gives R100", () => {
    expect(earlyBonusAmount(1000, 10)).toBe(100);
  });
});

describe("recurring payment option in the annual fee email", () => {
  const on = { recurring_enabled: true };
  const cat = { debit_order_eligible: true };
  it("is offered where the club's provider supports it and the fee category allows it", () => {
    expect(recurringOffer({ payment_gateway: "stitch" }, null, cat)).toBe("debit order");
    expect(recurringOffer({ payment_gateway: "yoco", payment_gateways: ["payfast"] }, on, cat)).toBe("recurring card payment");
  });
  it("is left out without a recurring provider, when the club switched it off, or the category does not allow it", () => {
    expect(recurringOffer({ payment_gateway: "yoco" }, on, cat)).toBeNull();
    expect(recurringOffer({ payment_gateway: "stitch" }, { recurring_enabled: false }, cat)).toBeNull();
    expect(recurringOffer({ payment_gateway: "stitch" }, on, { debit_order_eligible: false })).toBeNull();
    expect(recurringOffer({ payment_gateway: "stitch" }, on, null)).toBeNull();
  });
});

import { allowedMonths, instalment, linkOpen } from "../../supabase/functions/_shared/recurring-offer";

describe("set up recurring payment link from the invoice email", () => {
  it("offers only the periods the club allows, with the club default when none are saved", () => {
    expect(allowedMonths({ allowed_months: [12, 3, 3, 6] })).toEqual([3, 6, 12]);
    expect(allowedMonths(null)).toEqual([3, 4, 6, 10, 12]);
  });
  it("takes the monthly amount from the invoice, rounded up so the fee is always covered", () => {
    expect(instalment(2100, 6)).toBe(350);
    expect(instalment(1000, 3)).toBe(333.34);
    expect(instalment(2100, 0)).toBe(0);
  });
  it("stops working once the link has expired", () => {
    const now = Date.UTC(2026, 11, 9);
    expect(linkOpen(now / 1000 + 60, now)).toBe(true);
    expect(linkOpen(now / 1000 - 1, now)).toBe(false);
    expect(linkOpen(NaN, now)).toBe(false);
  });
});
