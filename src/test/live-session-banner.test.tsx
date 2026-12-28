import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { format } from "date-fns";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveSessionBanner } from "@/components/LiveSessionBanner";

const { answers, asked, bookings } = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, asked: [] as string[], bookings: [] as object[] }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: vi.fn(), fromExt: (table: string) => {
  asked.push(table);
  const query: object = new Proxy({}, { get: (_, key) => (key === "then" ? (done: (answer: unknown) => void) => done(answers[table]) : () => query) });
  return query;
} }));
vi.mock("@/integrations/supabase/client", () => {
  const query: object = new Proxy({}, { get: (_, key) => (key === "then" ? (done: (answer: unknown) => void) => done({ data: [{ id: 1, name: "Court 1" }], error: null }) : () => query) });
  return { supabase: { from: () => query } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "me" } }) }));
vi.mock("@/hooks/use-data", () => ({ useMyBookings: () => ({ data: bookings }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: { id: "c1", lights_integration_enabled: true } } }), useIsClubAdmin: () => false }));
vi.mock("@/hooks/use-offline-devices", () => ({ useOfflineDevices: () => ({ data: [] }) }));
vi.mock("@/hooks/use-door-proximity", () => ({ useDoorProximity: () => ({ allowed: false }) }));
vi.mock("@/hooks/use-club-secrets", () => ({ useClubSecrets: () => ({ data: null }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ isBlocked: () => false }) }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useHasCapability: () => false }));
vi.mock("@/components/EndGameSheet", () => ({ EndGameSheet: () => null }));

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LiveSessionBanner /></QueryClientProvider>);

beforeEach(() => {
  // The bar uses the clock of the device, "End game" uses South African time. The booking takes the whole day, so it is on in both.
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-28T12:20:00+02:00"));
  const day = format(new Date(), "yyyy-MM-dd");
  bookings.splice(0, bookings.length, { id: "b1", court_id: 1, date: day, start_time: "00:00:00", end_time: "23:59:00", status: "active", source: "squashhub", booking_type: "match" });
  answers.light_sessions = { data: [{ id: "l1", booking_id: "b1", court_id: 1, started_at: new Date().toISOString(), fee_per_hour: 40, status: "active" }], error: null };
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
  expect(await screen.findByRole("button", { name: "End Session" })).toBeVisible();
  await vi.waitFor(() => expect(asked).toContain("club_champs_matches"));
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.queryByRole("button", { name: "End game" })).toBeNull();
});
