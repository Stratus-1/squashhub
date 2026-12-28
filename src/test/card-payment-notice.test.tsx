import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import DebitOrderPromptCard from "@/components/DebitOrderPromptCard";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";

vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (amount: number) => `R${amount.toFixed(2)}` }) }));
const home = () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["debit-prompt", "me"], { eligible: true, outstanding: 650 });
  return render(<QueryClientProvider client={client}><MemoryRouter><MemberHomeNotices memberId="me"><DebitOrderPromptCard notice clubMemberId="me" /></MemberHomeNotices></MemoryRouter></QueryClientProvider>);
};
beforeEach(() => localStorage.clear());

it("is one notice, put away for 30 days with one tap, and can come back after that", () => {
  const { unmount } = home();
  expect(screen.getByText("R650.00 is due. Set it up once.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Set up" })).toHaveAttribute("href", "/my-account#recurring-payments");
  fireEvent.click(screen.getByRole("button", { name: "Hide: Pay monthly by card?" }));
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
