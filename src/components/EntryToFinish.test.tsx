import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { EntryToFinish, useEntryToFinish } from "@/components/EntryToFinish";
import { getPendingYocoSession, rememberPendingYocoSession } from "@/lib/yoco-native-checkout";

vi.mock("@/components/TournamentInviteActions", () => ({ TournamentInviteActions: ({ registrationId }: { registrationId: string }) => <p>entry {registrationId}</p> }));

function Home() {
  const [open, setOpen] = useEntryToFinish();
  const entries = ["a", "b"].map((id) => ({ id, champId: id, name: id, start: null, action: "Pay" }));
  return <><EntryToFinish entries={entries} open={open} onOpen={setOpen} /><output>{useLocation().search}</output></>;
}

it("leaves nothing of a payment behind that would call the next entry paid", () => {
  rememberPendingYocoSession("s1", "/");
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/?ctx=tournament&yoco_registration=b&yoco_session=s1&yoco_status=success&club=x"]}><Home /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByText("entry b")).toBeTruthy();
  expect(getPendingYocoSession()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("entry b")).toBeNull();
  expect(screen.getByRole("status", { hidden: true }).textContent).toBe("?club=x");
});
