import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PaymentMethodsCard from "@/components/PaymentMethodsCard";

const state = vi.hoisted(() => ({ annual: 2580, enabled: true }));
vi.mock("@/hooks/use-currency", () => ({
  useClubCurrency: () => ({ format: (n: number) => `R${n.toFixed(2)}` }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tanstack/react-query")>(),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => {
    const key = queryKey[0];
    const data = key === "club-recurring-settings" ? { recurring_enabled: state.enabled }
      : key === "my-fee-category" ? { id: "own", name: "Own membership", annual_fee: state.annual }
      : key === "debit-order-fallback-annual" ? 500
      : key === "family-mandate-annual" ? 0
      : key === "member-outstanding" ? { uncovered: 500, fee_plan_covered: 0 }
      : [];
    return { data, isLoading: false };
  },
}));

afterEach(() => { cleanup(); state.annual = 2580; state.enabled = true; });
const show = (gateway = "stitch") => render(<PaymentMethodsCard
  clubId="club" clubMemberId="member" memberFeeCategoryId="own" paymentGateway={gateway}
/>);

describe("monthly payment availability", () => {
  it("offers setup for a payable membership", () => {
    show();
    expect(screen.getByRole("button", { name: /^Set up$/ })).toBeInTheDocument();
  });
  it("hides the entire section for a zero-fee member despite unrelated debt", () => {
    state.annual = 0;
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });
  it("hides the section when the club disables monthly payments", () => {
    state.enabled = false;
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });
  it("hides the section when the club has no recurring-capable payment method", () => {
    const { container } = show("yoco");
    expect(container).toBeEmptyDOMElement();
  });
});