import { notSaved } from "@/lib/friendly-error";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LeagueQuestion } from "@/components/LeagueQuestion";
import { askFromMessage } from "@/hooks/use-member-invites";
import { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";

// Sunday 27 December: the league week runs from Wednesday 23 to Tuesday 29.
const NOW = "2026-12-27T10:00:00Z", THIS = "2026-12-23", NEXT = "2026-12-30";
const db = vi.hoisted(() => ({ roster: 1, upcoming: 1, any: 1, messages: [] as string[], yes: [] as string[], no: [] as string[], fails: false, gamesFail: false, leaguesFail: false, noClub: false, own: "me", blocked: false, read: [] as string[], saved: [] as unknown[] }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: "me" }, linkedMembers: [{ id: db.own, user_id: "login" }] }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ suspended: db.blocked, blocks: ["league"] }) }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useCapabilities: () => ({ enabled: new Set(["leagues"]) }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: db.noClub ? null : { id: "club", tenant_type: "club", league_week_start_dow: 3 } }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: { id: "club", tenant_type: "club", league_week_start_dow: 3 } } }) }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let update = false, scheduled = false, week = "";
    const weeks = (list: string[]) => (db.fails ? { data: null, error: new Error("offline") } : { data: list.map((week_start_date) => ({ week_start_date })), error: null });
    const result = () => {
      if (update) { db.read.push(week); return { error: null }; }
      if (table === "notifications") return { data: db.messages.map((week_start_date) => ({ data: { week_start_date } })), error: null };
      if (table === "league_week_availability") return weeks(db.yes);
      if (table === "league_week_unavailability") return weeks(db.no);
      if (table === "platform_league_fixtures") return db.gamesFail ? { count: null, error: new Error("offline") } : { count: scheduled ? db.upcoming : db.any, error: null };
      if (table === "member_league_registrations") return { count: db.roster, error: null };
      if (table === "leagues") return db.leaguesFail ? { data: null, error: new Error("offline") } : { data: [{ association_id: "a" }], error: null };
      return { data: [{ id: "a", platform_association_id: "p" }], count: 0, error: null };
    };
    const query: object = new Proxy({}, { get: (_, name) => {
      if (name === "then") return (ok: (value: unknown) => void) => Promise.resolve(result()).then(ok);
      return (...args: unknown[]) => { if (name === "update") update = true; if (name === "in" && args[0] === "status") scheduled = true; if (name === "filter") week = String(args[2]); return query; };
    } });
    return query;
  };
  return { supabase: { from, rpc: async (name: string, args: unknown) => {
    if (name === "member_league_status") return { data: { interest_confirmation_due: false }, error: null };
    if (name === "my_light_shares") return { data: null, error: null };
    db.saved.push(args);
    return { error: null };
  } } };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  Object.assign(db, { roster: 1, upcoming: 1, any: 1, messages: [], yes: [], no: [], fails: false, gamesFail: false, leaguesFail: false, noClub: false, own: "me", blocked: false, read: [], saved: [] });
});
afterEach(() => vi.useRealTimers());

const open = async (settled = true) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLeagueWeekAvailability(), { wrapper });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  if (settled) await waitFor(() => expect(result.current.weeks).toHaveLength(2));
  return result;
};
const asked = (result: Awaited<ReturnType<typeof open>>) => result.current.weeks.filter((week) => week.asked).map((week) => week.from);

it("asks about this week while the club still has a game in it", async () => {
  const result = await open();
  expect(result.current.weeks.map(({ from, to }) => [from, to])).toEqual([[THIS, "2026-12-29"], [NEXT, "2027-01-05"]]);
  expect(asked(result)).toEqual([THIS]);
});

it("keeps to the club's weeks on a phone west of Greenwich", async () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const result = await open();
    expect(result.current.weeks.map(({ from, to }) => [from, to])).toEqual([[THIS, "2026-12-29"], [NEXT, "2027-01-05"]]);
  } finally { process.env.TZ = zone; }
});

it("asks on the main address too, which names no club", async () => {
  db.noClub = true;
  expect(asked(await open())).toEqual([THIS]);
});

it("asks about next week as soon as the club's message went out", async () => {
  db.messages = [NEXT];
  expect(asked(await open())).toEqual([THIS, NEXT]);
});

it("stops asking once this week's games are over, but follows the message when the games are not in the list", async () => {
  Object.assign(db, { upcoming: 0, messages: [THIS] });
  expect(asked(await open())).toEqual([]);
  db.any = 0;
  expect(asked(await open())).toEqual([THIS]);
});

it("does not ask about this week while its games are not known", async () => {
  Object.assign(db, { gamesFail: true, messages: [THIS] });
  expect(asked(await open())).toEqual([]);
  Object.assign(db, { gamesFail: false, leaguesFail: true });
  expect(asked(await open())).toEqual([]);
});

it("does not ask someone who plays no league", async () => {
  db.roster = 0;
  expect(asked(await open())).toEqual([]);
});

it("keeps the answers of the two weeks apart", async () => {
  Object.assign(db, { yes: [NEXT], no: [THIS] });
  expect((await open()).current.weeks.map((week) => week.answer)).toEqual(["unavailable", "available"]);
});

it("asks nothing while the answers are not known", async () => {
  db.fails = true;
  expect((await open(false)).current.weeks).toEqual([]);
});

it("saves for the week that was asked, and deals with the message that asked", async () => {
  const result = await open();
  await act(async () => { await result.current.respond.mutateAsync({ response: "available", week: NEXT }); });
  expect(db.saved).toEqual([{ _club_member_id: "me", _week_start_date: NEXT, _response: "available" }]);
  expect(db.read).toEqual([NEXT]);
});

it("tries at once without a connection, so the member hears of it", async () => {
  const result = await open();
  onlineManager.setOnline(false);
  try { act(() => result.current.respond.mutate({ response: "available", week: NEXT })); await waitFor(() => expect(db.saved).toHaveLength(1)); } finally { onlineManager.setOnline(true); }
});

it("saves for the person it was asked about, not for the selected one", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLeagueWeekAvailability(true, "child"), { wrapper });
  await act(() => result.current.respond.mutateAsync({ response: "available", week: NEXT }));
  expect(db.saved).toEqual([{ _club_member_id: "child", _week_start_date: NEXT, _response: "available" }]);
});

it("words a lost connection for people, on every browser", () => {
  for (const message of ["TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) expect(notSaved({ message }, "")).toMatch(/^Could not reach the server/);
  expect(notSaved({ message: "The week has passed" }, "")).toBe("The week has passed");
  expect(notSaved(null, "Please try again.")).toBe("Please try again.");
});

it("asks on the League page too, where the club's message opens, but only the member themself", async () => {
  const page = async () => {
    cleanup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><LeagueQuestion /></MemoryRouter></QueryClientProvider>);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(() => new Promise((done) => setTimeout(done, 700)));
  };
  Object.assign(db, { upcoming: 0, any: 0, messages: [NEXT] });
  await page();
  fireEvent.click(screen.getByText("Answer later"));
  await page();
  expect(screen.queryByRole("dialog")).toBeNull();
  askFromMessage({ type: "league_availability", club_member_id: "me", data: { week_start_date: NEXT } });
  await page();
  fireEvent.click(screen.getByRole("button", { name: "Yes: League next week: can you play?" }));
  await waitFor(() => expect(db.saved).toEqual([{ _club_member_id: "me", _week_start_date: NEXT, _response: "available" }]));
  askFromMessage({ type: "league_availability", club_member_id: "me", data: { week_start_date: NEXT } });
  db.own = "someone else";
  await page();
  expect(screen.queryByRole("dialog")).toBeNull();
  Object.assign(db, { own: "me", blocked: true });
  await page();
  expect(screen.queryByRole("dialog")).toBeNull();
  db.blocked = false;
  await page();
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("asks on the League page of the main address, which names no club", async () => {
  Object.assign(db, { upcoming: 0, any: 0, messages: [NEXT], noClub: true });
  askFromMessage({ type: "league_availability", club_member_id: "me", data: { week_start_date: NEXT } });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><LeagueQuestion /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole("dialog", {}, { timeout: 3000 })).toBeVisible();
});
