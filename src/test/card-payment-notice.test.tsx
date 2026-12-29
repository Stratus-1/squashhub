import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import DebitOrderPromptCard from "@/components/DebitOrderPromptCard";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";

const server = vi.hoisted(() => ({ balance: { currentOwing: 0, planAllowedDebt: 0 } as object | null, fee: { amount: 650, fee_label: "Full member" } as object }));
vi.mock("@/integrations/supabase/client", () => {
  const rows: Record<string, unknown> = {
    club_members: { club_id: "club" }, clubs: { payment_gateway: "payfast", payment_gateways: ["payfast"] }, club_recurring_settings: null,
    member_fee_categories: [{ name: "Full member" }],
  };
  const from = (table: string) => {
    const query: any = { then: (done: any) => Promise.resolve({ data: table === "club_member_fee_payments" ? [server.fee] : rows[table] ?? [], error: null }).then(done) };
    for (const step of ["select", "eq", "in", "limit", "maybeSingle"]) query[step] = () => query;
    return query;
  };
  return { supabase: { from, rpc: async () => server.balance ? { data: server.balance, error: null } : { data: null, error: new Error("No connection") } } };
});

vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (amount: number) => `R${amount.toFixed(2)}` }) }));
const home = () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["debit-prompt", "me"], { eligible: true, outstanding: 650 });
  return render(<QueryClientProvider client={client}><MemoryRouter><MemberHomeNotices memberId="me"><DebitOrderPromptCard notice clubMemberId="me" /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
};
beforeEach(() => localStorage.clear());

it("is one notice, put away for 30 days with one tap, and can come back after that", () => {
  const { unmount } = home();
  expect(screen.getByText("R650.00. Pay it all, or monthly.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Top up" })).toHaveAttribute("href", "/my-account");
  fireEvent.click(screen.getByRole("button", { name: "Hide: Your club fee is due" }));
  expect(screen.queryByTestId("home-notice")).toBeNull();
  unmount();
  home().unmount();
  const until = Number(localStorage.getItem("sh.debit.prompt.dismissedUntil"));
  expect(until).toBeGreaterThan(Date.now() + 29 * 864e5);
  const later = vi.spyOn(Date, "now").mockReturnValue(until + 1);
  home();
  expect(screen.getByTestId("home-notice")).toBeVisible();
  later.mockRestore();
});

it.each([
  ["what is owed", { currentOwing: 650, planAllowedDebt: 0 }, "R650.00. Pay it all, or monthly."],
  ["only the part that the account doesn't cover", { currentOwing: 150, planAllowedDebt: 0 }, "R150.00. Pay it all, or monthly."],
  ["never more than the fees, when there is a bar tab too", { currentOwing: 780, planAllowedDebt: 0 }, "R650.00. Pay it all, or monthly."],
  ["nothing when the account covers the fee", { currentOwing: -340, planAllowedDebt: 0 }, null],
  ["nothing before the fee is due", { currentOwing: 650, planAllowedDebt: 650 }, null],
  ["nothing when the amount is unknown", null, null],
  ["nothing for a bar tab while the fee is not due yet", { currentOwing: 750, planAllowedDebt: 650 }, null, { invoice_issued_at: "2020-01-01T00:00:00Z", invoice_due_date: "2999-01-01" }],
])("asks for %s", async (_, balance, text, dates?: object) => {
  server.balance = balance;
  server.fee = { amount: 650, fee_label: "Full member", ...dates };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><MemberHomeNotices memberId="me"><DebitOrderPromptCard notice clubMemberId="me" /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(client.getQueryState(["debit-prompt", "me"])?.fetchStatus).toBe("idle"));
  if (text) expect(await screen.findByText(text)).toBeVisible();
  else expect(screen.queryByTestId("home-notice")).toBeNull();
});
