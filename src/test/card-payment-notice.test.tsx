import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import DebitOrderPromptCard from "@/components/DebitOrderPromptCard";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";

const server = vi.hoisted(() => ({ balance: null as object | null, fees: [] as object[], books: [] as object[] }));
vi.mock("@/integrations/supabase/client", () => {
  const rows: Record<string, unknown> = {
    club_members: { club_id: "club" }, clubs: { payment_gateway: "payfast", payment_gateways: ["payfast"] }, club_recurring_settings: null,
    member_fee_categories: [{ name: "Full member" }],
  };
  const from = (table: string) => {
    const query: any = { then: (done: any) => Promise.resolve({ data: table === "club_member_fee_payments" ? server.fees : table === "club_journal_entries" ? server.books : rows[table] ?? [], error: null }).then(done) };
    for (const step of ["select", "eq", "not", "in", "limit", "maybeSingle"]) query[step] = () => query;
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
  ["before the last day to pay, until that day", "2027-01-31", true, "2027-01-30T22:00:00Z"],
  ["long before it, for 30 days", "2027-06-30", true, "2027-02-28T10:00:00Z"],
  ["on the day and after it, for a week", "2027-01-29", false, "2027-02-05T10:00:00Z"],
])("is put away %s", (_, by, early, until) => {
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2027-01-29T10:00:00Z"));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["debit-prompt", "me"], { eligible: true, outstanding: 650, by, early });
  render(<QueryClientProvider client={client}><MemoryRouter><MemberHomeNotices memberId="me"><DebitOrderPromptCard notice clubMemberId="me" /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /^Hide/ }));
  expect(Number(localStorage.getItem("sh.debit.prompt.dismissedUntil"))).toBe(Date.parse(until));
  now.mockRestore();
});

const later = "2999-01-31", past = "2020-01-01", sent = "2019-12-01T08:00:00Z";
/** A fee, and what the books hold for it. */
const fee = (id: string, booked = 650, more = {}) => ({ id, booked, fee_label: "Full member", ...more });
it.each([
  ["what is owed", 650, [fee("a")], "R650.00. Pay it all, or monthly."],
  ["only the part that the account doesn't cover", 150, [fee("a")], "R150.00. Pay it all, or monthly."],
  ["never more than the fees, when there is a bar tab too", 780, [fee("a")], "R650.00. Pay it all, or monthly."],
  ["nothing when the account covers the fee", -340, [fee("a")], null],
  ["nothing when the amount is unknown", null, [fee("a")], null],
  ["nothing before the invoice is sent, also with a bar tab", 750, [fee("a", 650, { invoice_due_date: later })], null],
  ["nothing for a bar tab while an invoice isn't in the books", 100, [fee("a", 0, { invoice_due_date: later }), fee("b", 0, { invoice_due_date: past })], null],
  ["nothing when somebody else pays the fee", 750, [fee("a", 650, { paid_by_member_id: "parent" })], null],
  ["what is due now, without what is due later", 1300, [fee("a"), fee("b", 650, { invoice_due_date: later })], "R650.00. Pay it all, or monthly."],
  ["what is due now first, also when next year's invoice is sent", 1300, [fee("a"), fee("b", 650, { invoice_due_date: later, invoice_issued_at: sent })], "R650.00. Pay it all, or monthly."],
  ["an invoice that was sent, before it is due", 650, [fee("a", 650, { invoice_due_date: later, invoice_issued_at: sent })], "R650.00. Pay it all, or monthly.", "Club fee due by 31 Jan 2999"],
  ["the part of it that the account doesn't cover", 490, [fee("a", 650, { invoice_due_date: later, invoice_issued_at: sent })], "R490.00. Pay it all, or monthly.", "Club fee due by 31 Jan 2999"],
  ["nothing before it is due, when the account covers it", -10, [fee("a", 650, { invoice_due_date: later, invoice_issued_at: sent })], null],
  ["a fee after its last day", 650, [fee("a", 650, { invoice_due_date: past })], "R650.00 was due by 1 Jan 2020", "Club fee overdue"],
  ["a fee by its own day, not that of one that is settled in the books", 650, [fee("a", 0, { invoice_due_date: past }), fee("b", 650, { invoice_due_date: "2021-03-31" })], "R650.00 was due by 31 Mar 2021", "Club fee overdue"],
  ["the oldest fee that the account doesn't cover", 650, [fee("a", 650, { invoice_due_date: past }), fee("b", 650, { invoice_due_date: "2021-03-31" })], "R650.00 was due by 31 Mar 2021", "Club fee overdue"],
  ["both fees, by the oldest day", 1000, [fee("a", 650, { invoice_due_date: past }), fee("b", 650, { invoice_due_date: "2021-03-31" })], "R1000.00 was due by 1 Jan 2020", "Club fee overdue"],
  ["what is due now, when next year's invoice isn't in the books", 650, [fee("a"), fee("b", 0, { invoice_due_date: later })], "R650.00. Pay it all, or monthly."],
])("asks for %s", async (_, currentOwing, fees, text, title = "Your club fee is due") => {
  // The server allows for relatives' fees too: that must not hide this member's own.
  server.balance = currentOwing === null ? null : { currentOwing, planAllowedDebt: 650 };
  server.fees = fees;
  server.books = fees.map((f) => ({ fee_payment_id: f.id, debit: f.booked, credit: 0 }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><MemberHomeNotices memberId="me"><DebitOrderPromptCard notice clubMemberId="me" /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(client.getQueryState(["debit-prompt", "me"])?.fetchStatus).toBe("idle"));
  if (text) {
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByText(title)).toBeVisible();
  } else expect(screen.queryByTestId("home-notice")).toBeNull();
});
