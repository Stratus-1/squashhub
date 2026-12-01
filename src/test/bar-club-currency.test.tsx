import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/hooks/use-currency", () => ({
  useClubCurrency: () => ({ code: "USD", symbol: "$", name: "US Dollar", format: (n: number) => `$${Number(n).toFixed(2)}` }),
}));

import { TipEditor } from "@/components/bar/TipEditor";

describe("bar amounts follow the club's currency", () => {
  it("shows dollars, never rands, for a US Dollar club", () => {
    render(<TipEditor subtotal={20} choice={{ mode: "amount", value: "2", staffId: "s1" } as any} onChange={() => {}} staff={[{ id: "s1", name: "George" }]} />);
    expect(screen.getByText("Tip amount ($)")).toBeInTheDocument();
    expect(screen.getByText("$20.00")).toBeInTheDocument();
    expect(screen.getByText("$22.00")).toBeInTheDocument();
    expect(screen.queryByText(/R\d/)).toBeNull();
  });
});
