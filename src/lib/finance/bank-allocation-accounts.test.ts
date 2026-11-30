import { describe, expect, it } from "vitest";
import { bankAllocationOptions, resolveBankAllocation } from "./bank-allocation-accounts";
import type { ClubGLAccount } from "@/hooks/use-club-gl-accounts";

const sponsored: ClubGLAccount = {
  id: "aabb6a1a-bcd7-469d-a2fa-b14d481d7312", club_id: "nelspruit",
  name: "Club sponsored expenses", category: "Expense", base_account: null,
  description: null, is_active: true,
};

describe("bank allocation club accounts", () => {
  it("includes Nelspruit's active club-sponsored expense account", () => {
    expect(bankAllocationOptions({}, [sponsored]).map((a) => a.code))
      .toContain(`custom:${sponsored.id}`);
  });
  it("preserves the custom expense identity while using its general expense carrier", () => {
    expect(resolveBankAllocation(`custom:${sponsored.id}`, [sponsored]))
      .toEqual({ account: "general_expense", custom_account_id: sponsored.id });
  });
  it("uses a custom account's configured parent", () => {
    expect(resolveBankAllocation(`custom:${sponsored.id}`, [{ ...sponsored, base_account: "maintenance" }]).account)
      .toBe("maintenance");
  });
  it("does not offer archived accounts or resolve another club's account", () => {
    expect(bankAllocationOptions({}, [{ ...sponsored, is_active: false }])).toEqual([]);
    expect(() => resolveBankAllocation(`custom:${sponsored.id}`, [])).toThrow();
  });
});