import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { format } from "date-fns";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveSessionBanner } from "@/components/LiveSessionBanner";
import { PlayingCardPlace } from "@/components/PlayingCard";

const { answers, asked, bookings, club, door, updates } = vi.hoisted(() => ({ updates: vi.fn(), door: { on: false }, club: { id: "c1", lights_integration_enabled: true, light_fee_per_hour: 40, tenant_type: "club" }, answers: {} as Record<string, unknown>, asked: [] as string[], bookings: [] as object[] }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: vi.fn(), fromExt: (table: string) => {
  asked.push(table);
  const query: object = new Proxy({}, { get: (_, key) => (key === "then" ? (done: (answer: unknown) => void) => done(answers[table]) : () => query) });
  return query;
} }));
vi.mock("@/integrations/supabase/client", () => {
  const query: object = new Proxy({}, { get: (_, key) => (key === "then" ? (done: (answer: unknown) => void) => done({ data: [{ id: 1, name: "Court 1", relay_device_id: "r1" }, { id: 2, name: "Court 2", relay_device_id: "r2" }], error: null }) : (...args: unknown[]) => { if (key === "update") updates(...args); return query; }) });
  return { supabase: { from: () => query, functions: { invoke: async () => ({ data: { fee_charged: 0, duration_minutes: 1 }, error: null }) } } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "me" } }) }));
vi.mock("@/hooks/use-data", () => ({ useMyBookings: () => ({ data: bookings }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club } }), useIsClubAdmin: () => false }));
vi.mock("@/hooks/use-offline-devices", () => ({ useOfflineDevices: () => ({ data: [] }) }));
vi.mock("@/hooks/use-door-proximity", () => ({ useDoorProximity: () => ({ allowed: door.on }) }));
vi.mock("@/hooks/use-club-secrets", () => ({ useClubSecrets: () => ({ data: door.on ? { access_control_type: "shelly_relay" } : null }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ isBlocked: () => false }) }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useHasCapability: () => door.on }));
vi.mock("@/lib/shelly-door", async (original) => ({ ...(await original<object>()), triggerShellyDoor: async () => ({ message: "Opening" }) }));
vi.mock("@/hooks/use-booking-category-rules", () => ({ useMemberBookingRules: () => ({ data: null }) }));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (amount: number) => `R${amount.toFixed(2)}` }) }));
vi.mock("@/components/EndGameSheet", () => ({ EndGameSheet: () => null }));

const show = (place = true) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LiveSessionBanner />{place && <main><PlayingCardPlace /></main>}</QueryClientProvider>);
const startedAgo = (minutes: number) => Object.assign(bookings[0], { start_time: format(Date.now() - minutes * 6e4, "HH:mm:ss") });

beforeEach(() => {
  // The bar uses the clock of the device, "End game" uses South African time. The booking takes the whole day, so it is on in both.
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-28T12:20:00+02:00"));
  const day = format(new Date(), "yyyy-MM-dd");
  bookings.splice(0, bookings.length, { id: "b1", court_id: 1, date: day, start_time: "00:00:00", end_time: "23:59:00", status: "active", source: "squashhub", booking_type: "match" });
  answers.light_sessions = { data: [{ id: "l1", booking_id: "b1", court_id: 1, started_at: new Date().toISOString(), fee_per_hour: 40, status: "active" }], error: null };
  club.tenant_type = "club";
  door.on = false;
  localStorage.clear();
  updates.mockClear();
  asked.length = 0;
  return () => vi.useRealTimers();
});

it("ends an ordinary game", async () => {
  answers.club_champs_matches = { data: [], error: null };
  show();
  expect(await screen.findByRole("button", { name: "End game" })).toBeVisible();
});

it.each([["linked to a tournament game", { data: [{ id: "m1" }], error: null }], ["that can't be checked", { data: null, error: { message: "offline" } }]])("only switches the lights off for a booking %s", async (_, answer) => {
  answers.club_champs_matches = answer;
  show();
  expect(await screen.findByRole("button", { name: "Lights off" })).toBeVisible();
  await vi.waitFor(() => expect(asked).toContain("club_champs_matches"));
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.queryByRole("button", { name: "End game" })).toBeNull();
});

it("is part of the page, and stays away from a page without a place for it", async () => {
  answers.club_champs_matches = { data: [], error: null };
  const { unmount } = show();
  expect(screen.getByRole("main")).toContainElement(await screen.findByRole("heading", { name: "Your lights are on" }));
  expect(screen.queryByRole("button", { name: "Hide your game" })).toBeNull(); // they cost money
  unmount();
  show(false);
  await vi.waitFor(() => expect(asked).toContain("light_sessions"));
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.queryByText(/lights/i)).toBeNull();
});

it("keeps the bar on every page for an association", async () => {
  club.tenant_type = "association";
  show(false);
  expect(await screen.findByText("Lights Active")).toBeInTheDocument();
});

it("says the lights are off only after they had time to go on by themselves", async () => {
  answers.light_sessions = { data: [], error: null };
  startedAgo(1);
  const { unmount } = show();
  await new Promise((done) => setTimeout(done, 80));
  expect(screen.queryByText("Your lights are off")).toBeNull();
  unmount();
  startedAgo(3);
  show();
  expect(await screen.findByRole("button", { name: "Lights on" })).toBeVisible();
  expect(screen.getByText("R40.00 an hour, only while they’re on")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Hide your game" }));
  expect(screen.queryByText("Your lights are off")).toBeNull();
});

it("offers the other courts", async () => {
  answers.club_champs_matches = { data: [], error: null };
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Change court" }));
  expect(await screen.findByRole("button", { name: "Court 2" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Court 1" })).toBeNull();
});

it("keeps the lights and End game after the door was opened from the card", async () => {
  answers.club_champs_matches = { data: [], error: null };
  door.on = true;
  startedAgo(3);
  show();
  await screen.findByRole("button", { name: "End game" });
  fireEvent.click(screen.getByRole("button", { name: "Open door" }));
  await vi.waitFor(() => expect(screen.queryByRole("button", { name: /door|opening/i })).toBeNull());
  expect(screen.getByRole("button", { name: "End game" })).toBeVisible();
});

it.each([true, false])("only shortens the current booking when its own lights are switched off: %s", async (ownLights) => {
  answers.club_champs_matches = { data: [{ id: "m1" }], error: null };
  if (!ownLights) answers.light_sessions = { data: [{ id: "l2", booking_id: "other", court_id: 2, started_at: new Date().toISOString(), fee_per_hour: 40, status: "active" }], error: null };
  show();
  fireEvent.click(await screen.findByRole("button", { name: /^Lights off$/ }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Lights off?" })).getByRole("button", { name: /^Lights off$/ }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(updates).toHaveBeenCalledTimes(ownLights ? 1 : 0);
});
