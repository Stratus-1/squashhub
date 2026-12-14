import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext } from "react";

const writes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-ext", () => ({ fromExt: () => {
  const query: any = { select: () => query, eq: () => query,
    maybeSingle: () => Promise.resolve({ data: { family_billing_mode: "each_invoiced" }, error: null }),
    update: (changes: any) => ({ eq: (_: string, id: string) => { writes(id, changes); return Promise.resolve({ error: null }); } }),
  };
  return query;
} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// Native selects exercise the same controlled values and callbacks without portal layout in jsdom.
vi.mock("@/components/ui/select", () => {
  const Context = createContext<any>(null);
  return {
    Select: ({ value, onValueChange, disabled, children }: any) => <Context.Provider value={{ value, onValueChange, disabled }}>{children}</Context.Provider>,
    SelectTrigger: ({ id }: any) => { const c = useContext(Context); return <select id={id} value={c.value} disabled={c.disabled} onChange={(e) => c.onValueChange(e.target.value)}><option value={c.value}>{c.value}</option></select>; },
    SelectValue: () => null,
    SelectContent: ({ children }: any) => { const c = useContext(Context); return <select aria-label="Choices" value={c.value} disabled={c.disabled} onChange={(e) => c.onValueChange(e.target.value)}>{children}</select>; },
    SelectItem: ({ value, disabled, children }: any) => <option value={value} disabled={disabled}>{children}</option>,
  };
});
import { FamilyMemberFees } from "@/components/club-admin/FamilyMemberFees";
const categories = [
  { id: "dual", name: "Dual Principle", annual_fee: 1805, family_role: "primary", family_spouse_category_id: null },
  { id: "second", name: "Dual Second", annual_fee: 1805 },
  { id: "family", name: "Family Principle", annual_fee: 1805, family_role: "primary", family_spouse_category_id: "family-second", family_child_category_id: "junior" },
  { id: "family-second", name: "Family Second", annual_fee: 1805, family_role: "additional" },
  { id: "junior", name: "Family Jnr 1", annual_fee: 910 },
];
function show() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FamilyMemberFees clubId="synthetic" categories={categories} canChange money={(n) => `R${n}`} /></QueryClientProvider>);
}
beforeEach(() => writes.mockClear());
describe("Dual package fee choices", () => {
  it("offers only Dual Second for Dual Principle, not children or the shared Family fallback", () => {
    const view = show();
    const dual = within(view.getByRole("region", { name: "Dual Principle member fees" }));
    const options = within(dual.getByRole("combobox", { name: "Choices" })).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Choose Dual Second", "Dual Second — R1805"]);
    expect(options[0]).toBeDisabled();
    expect(dual.queryByLabelText("Child / dependent")).toBeNull();
  });
  it("saves the selected Dual partner without writing or changing the Family package", async () => {
    const view = show();
    await waitFor(() => expect(view.getByLabelText("Who pays for family members")).toHaveValue("each_invoiced"));
    const dual = within(view.getByRole("region", { name: "Dual Principle member fees" }));
    const family = within(view.getByRole("region", { name: "Family Principle member fees" }));
    fireEvent.change(dual.getByRole("combobox", { name: "Choices" }), { target: { value: "second" } });
    expect(family.getByLabelText("Spouse / partner")).toHaveValue("family-second");
    expect(family.getByLabelText("Child / dependent")).toHaveValue("junior");
    fireEvent.click(view.getByRole("button", { name: "Save family member fees" }));
    await waitFor(() => expect(writes).toHaveBeenCalledExactlyOnceWith("dual", { family_spouse_category_id: "second" }));
  });
});
