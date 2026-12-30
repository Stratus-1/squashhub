import { describe, expect, it } from "vitest";
import { accountAfterMemberRemoval, bankContraPosting, isLightsOnlyReceipt, nameOnlyDescription, suggestAccount } from "@/lib/finance/bank-statement";

const allocation = { account: "debtors", custom_account_id: null };

describe("bank receipt recorded by name only", () => {
  const receipt = (description: string, amount = 300) => ({ description, amount, txn_date: "2026-10-22", reference: null, balance: null, fingerprint: description });

  it.each(["3557 Ligte", "2161 Lights Brandon", "Absa Bank 3122lights"])("defaults unlinked %s to Accounts Receivable", (description) => {
    const row = receipt(description);
    const guess = suggestAccount(row, { memberMatched: false });
    expect(guess).toEqual({ account: "debtors", confidence: "high" });
    expect(bankContraPosting({ amount: row.amount, memberId: null, allocation: { account: guess.account, custom_account_id: null } }).club_member_id).toBeNull();
  });

  it("defaults to receivables after removing a member, preserving explicit account choices", () => {
    const row = receipt("3122lights");
    expect(accountAfterMemberRemoval(row, "light_fees_income", false)).toBe("debtors");
    expect(accountAfterMemberRemoval(row, "light_fees_income", true)).toBe("light_fees_income");
    expect(accountAfterMemberRemoval(receipt("Subs & Lights"), "membership_income", false)).toBe("membership_income");
  });

  it("keeps linked receipts, mixed subs and lights, and money-out suggestions unchanged", () => {
    expect(suggestAccount(receipt("3122lights"), { memberMatched: true }).account).toBe("light_fees_income");
    expect(suggestAccount(receipt("3404 Subs & Lights")).account).toBe("membership_income");
    expect(suggestAccount(receipt("Ligte", -300)).account).toBe("electricity");
  });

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
