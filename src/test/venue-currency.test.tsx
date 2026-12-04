import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { ClubCurrencyScope } from "@/contexts/ClubCurrencyScope";
import { payrollMoney } from "@/lib/bar/payroll-report";
import { useClubCurrency } from "@/hooks/use-currency";

vi.unmock("@/hooks/use-currency");
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: { currency_code: "ZAR" } } }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: null }) }));

describe("venue currency applies to every bar amount", () => {
  it("uses St John's USD venue over the login's rand club for nested counter and QR dialogs", () => {
    const { result } = renderHook(() => useClubCurrency(), {
      wrapper: ({ children }) => <ClubCurrencyScope.Provider value={{ currency_code: "USD" }}>{children}</ClubCurrencyScope.Provider>,
    });
    expect(result.current.code).toBe("USD");
    expect(result.current.format(2)).toBe("$2.00");
    expect(result.current.format(4)).toBe("$4.00");
  });
  it("keeps South African club amounts in rand outside a venue scope", () => {
    const { result } = renderHook(() => useClubCurrency());
    expect(result.current.format(2)).toBe("R2.00");
  });
  it("formats staff report values in the chosen currency without converting amounts", () => {
    expect(payrollMoney(690, "USD")).toBe("$690.00");
    expect(payrollMoney(690, "ZAR")).toBe("R690.00");
  });
});