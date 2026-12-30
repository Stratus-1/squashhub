import { describe, expect, it } from "vitest";
import { bankContraPosting, isLightsOnlyReceipt, nameOnlyDescription } from "@/lib/finance/bank-statement";

const allocation = { account: "debtors", custom_account_id: null };

describe("bank receipt recorded by name only", () => {
  it("posts to Accounts Receivable without touching the member's account", () => {
    expect(bankContraPosting({ amount: 1000, memberId: "m1", nameOnly: true, allocation }))
      .toEqual({ account: "debtors", custom_account_id: null, club_member_id: null });
  });

  it("still credits the member's account for an ordinary member receipt", () => {
    expect(bankContraPosting({ amount: 500, memberId: "m1", allocation: { account: "membership_income", custom_account_id: null } }))
      .toEqual({ account: "debtors", custom_account_id: null, club_member_id: "m1" });
  });

  it("puts the member's name and number in the description", () => {
    expect(nameOnlyDescription("Absa Bank 3122lights", { name: "Piet Nel", member_number: "3122" }))
      .toBe("Absa Bank 3122lights — Piet Nel (3122)");
  });

  it("offers lights-only receipts, never mixed subs and lights or money out", () => {
    expect(isLightsOnlyReceipt({ description: "3557 Ligte", amount: 150 })).toBe(true);
    expect(isLightsOnlyReceipt({ description: "Absa Bank 3122lights", amount: 1000 })).toBe(true);
    expect(isLightsOnlyReceipt({ description: "3404 Subs & Lights", amount: 500 })).toBe(false);
    expect(isLightsOnlyReceipt({ description: "2975 Lights", amount: -300 })).toBe(false);
  });
});
