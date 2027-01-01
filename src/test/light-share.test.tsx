import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

const { rpc, club } = vi.hoisted(() => ({ rpc: vi.fn(), club: vi.fn(() => ({ data: null, club: null })) }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: rpc, fromExt: vi.fn() }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: club }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: club }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
import { BookingLightShare } from "@/components/LightShare";
import type { LightShare } from "@/hooks/use-light-share";
import { lightShareInvite } from "@/lib/member-invites";
import ShareLights from "@/pages/ShareLights";

const ask: LightShare = { booking_id: "b", game: "seen", state: "asked", club: "Example", booker: "Sam", partner: "Alex", court: "Court 1", date: "2027-01-05", start_time: "18:00", end_time: "18:45", over: false, charged: false, half: 15, last_day: "2027-01-12", currency: { currency_symbol: "R", currency_code: "ZAR" } };
const money = (amount: number) => `R${amount}`;
const show = (what: JSX.Element) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{what}</QueryClientProvider>);
const page = () => show(<MemoryRouter initialEntries={["/share-lights/key"]}><Routes><Route path="/share-lights/:token" element={<ShareLights />} /></Routes></MemoryRouter>);
const details = (booker: boolean, viewing = false) => show(<MemoryRouter><BookingLightShare bookingId="b" booker={booker} viewing={viewing} money={money} /></MemoryRouter>);
beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: ask, error: null }); });

it("asks who pays before the game, and says what was paid after it", () => {
  expect(lightShareInvite(ask, money, new Date("2027-01-05T08:00:00Z"))).toMatchObject({ title: "Pay half of the lights with Sam?", when: "Today, 18:00, Court 1", detail: "Your half is about R15. You pay nothing unless you say yes." });
  expect(lightShareInvite({ ...ask, charged: true }, money).detail).toBe("Sam paid for all the lights. Your half is R15. You can answer until Tue 12 Jan.");
});

it("does not answer by opening the page from the email", async () => {
  page();
  const yes = await screen.findByRole("button", { name: "Yes, pay half" });
  expect(rpc.mock.calls).toEqual([["light_share_link", { _token: "key" }]]);
  fireEvent.click(screen.getByRole("checkbox"));
  rpc.mockResolvedValue({ data: { ...ask, state: "yes" }, error: null });
  fireEvent.click(yes);
  await screen.findByText(/each pay half/);
  expect(rpc).toHaveBeenLastCalledWith("light_share_link", { _token: "key", _game: "seen", _yes: true, _always: true });
});

it("shows the new time instead of taking an answer about the old one", async () => {
  page();
  const yes = await screen.findByRole("button", { name: "Yes, pay half" });
  rpc.mockResolvedValue({ data: { ...ask, game: "moved", start_time: "19:00", end_time: "20:30" }, error: null });
  fireEvent.click(yes);
  expect(await screen.findByRole("alert")).toHaveTextContent("This booking has just changed");
  expect(screen.getByText(/19:00 to 20:30/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Yes, pay half" })).toBeEnabled();
});

it("keeps the question when the answer was not saved", async () => {
  page();
  const no = await screen.findByRole("button", { name: "No" });
  rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
  fireEvent.click(no);
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Yes, pay half" })).toBeEnabled();
});

it("shows the booker where it stands, and lets only the other player answer", async () => {
  const booked = details(true);
  await screen.findByText(/Alex has not answered yet/);
  expect(screen.queryByRole("button")).toBeNull();
  booked.unmount();
  const looking = details(false, true); // an administrator who is looking on
  await screen.findByText("Pay half of the lights?");
  expect(screen.queryByRole("button")).toBeNull();
  looking.unmount();
  details(false);
  fireEvent.click(await screen.findByRole("button", { name: "Yes, pay half" }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("answer_light_share", { _booking_id: "b", _game: "seen", _yes: true, _always: false }));
});

it("shows nothing where the database does not know this yet", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "no function" } });
  const { container } = details(true);
  await act(async () => { await Promise.resolve(); });
  await waitFor(() => expect(rpc).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

it("asks nothing after a game without lights", async () => {
  rpc.mockResolvedValue({ data: { ...ask, over: true }, error: null });
  page();
  await screen.findByText("There is nothing to share");
  expect(screen.queryByRole("button")).toBeNull();
});

it("asks to top up first without enough credit, and offers no yes", async () => {
  const short = { ...ask, short: true, short_by: 5 };
  expect(lightShareInvite(short, money).detail).toBe("Your half is about R15, but you are R5 short. Top up first, then say yes. Until then Sam pays.");
  expect(lightShareInvite({ ...short, charged: true }, money).detail).toBe("Sam paid for all the lights. Your half is R15, but you are R5 short. Top up first, then say yes by Tue 12 Jan.");
  rpc.mockResolvedValue({ data: short, error: null });
  const booking = details(false);
  await screen.findByRole("button", { name: "Top up" });
  expect(screen.queryByRole("button", { name: "Yes, pay half" })).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();
  booking.unmount();
  rpc.mockResolvedValue({ data: { ...ask, short: true }, error: null }); // the page from the email does not say how much
  page();
  expect(await screen.findByRole("link", { name: "Top up" })).toHaveAttribute("href", "/my-account");
  expect(screen.getByText(/Top up first, then say yes/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "No" })).toBeEnabled();
});

it("keeps the question when the credit was used up just before the yes", async () => {
  page();
  const yes = await screen.findByRole("button", { name: "Yes, pay half" });
  rpc.mockResolvedValue({ data: { ...ask, short: true }, error: null });
  fireEvent.click(yes);
  await screen.findByRole("link", { name: "Top up" });
  expect(screen.queryByText(/each pay half/)).toBeNull();
});
