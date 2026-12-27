import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { useMyQuestions } from "@/hooks/use-my-questions";
import type { NotificationRow } from "@/components/NotificationsDropdown";

const state = vi.hoisted(() => ({
  messages: [] as unknown[], events: [] as unknown[], entries: [] as unknown[], weeks: [] as unknown[], replies: [] as unknown[], removed: [] as string[], read: [] as string[],
  fails: false, listFails: false, association: false, mainAddress: false, applicant: false, blocks: [] as string[], modules: ["events", "leagues", "tournaments"], me: "me", annual: null as unknown, respond: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.mainAddress ? null : { id: "club", tenant_type: state.association ? "association" : "club" } }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: { id: "club", tenant_type: "club" } } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: state.me }, linkedMembers: [{ id: "me" }, { id: "child" }] }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: () => ({ suspended: state.blocks.length > 0, blocks: state.blocks }) }));
vi.mock("@/hooks/use-pending-applicant", () => ({ usePendingApplicant: () => state.applicant }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useCapabilities: () => ({ enabled: new Set(state.modules), hasRows: true }) }));
vi.mock("@/hooks/use-league-week-availability", () => ({ useLeagueWeekAvailability: () => ({ weeks: state.weeks, respond: { mutateAsync: state.respond } }) }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let change = "", id = "", head = false;
    const result = () => {
      if (change === "delete") { state.removed.push(id); state.messages = (state.messages as NotificationRow[]).filter((m) => m.id !== id); return { data: null, error: null }; }
      if (change === "update" && id) { state.read.push(id); return { data: null, error: null }; }
      if (change) return { data: [], error: null };
      if (table === "club_champs_registrations") return { data: state.entries, error: null };
      if (table !== "notifications") return { data: [], error: null };
      if (head) return { count: (state.messages as NotificationRow[]).filter((m) => !m.read).length, error: null };
      return state.listFails ? { data: null, error: new Error("Failed to fetch") } : { data: state.messages, error: null };
    };
    // Counted once: the messages of the login itself are the same ones.
    let own = false;
    const query: object = new Proxy({}, { get: (_, name) => {
      if (name === "then") return (ok: (value: unknown) => void, no: (error: unknown) => void) => Promise.resolve(own && head ? { count: 0, error: null } : result()).then(ok, no);
      return (...args: unknown[]) => {
        if (name === "delete" || name === "update") change = name;
        if (name === "eq" && args[0] === "id") id = args[1] as string;
        if (name === "eq" && args[0] === "user_id") own = true;
        if (name === "select" && (args[1] as { head?: boolean } | undefined)?.head) head = true;
        return query;
      };
    } });
    return query;
  };
  return { supabase: { from, rpc: async (name: string, args: unknown) => {
    if (name === "my_event_invitations") return { data: state.events, error: null };
    if (name === "member_league_status") return { data: state.annual, error: null };
    if (state.fails) return { error: new Error("no") };
    state.replies.push(args);
    state.events = [];
    return { error: null };
  } } };
});

const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
const socials = { event_id: "e1", instance_id: "i1", club_id: "club", club_name: "Riverside", title: "Socials", description: "", event_date: soon, start_time: "18:00:00", status: "invited", invitation_member_id: "me", guest_id: null, can_reply: true };
const week = { from: "2026-12-30", to: "2027-01-05", current: false, asked: true, answer: null };
const doubles = { id: "r1", champ_id: "t1", status: "invited", confirmed_at: null, invite_token: "token", champ: { name: "Closed Doubles", start_date: soon, entries_locked: false, registration_closes_at: null } };
const message = (id: string, over: Partial<NotificationRow> = {}): NotificationRow => ({ id, user_id: "login", club_member_id: "me", title: id, message: `About ${id}`, type: "general", url: "/ladder", data: null, read: false, created_at: new Date().toISOString(), ...over });
const eventMessage = message("Event invitation", { type: "booking", message: "You're invited", data: { event_id: "e1", instance_id: "i1" } });
const weekMessage = message("Are you available next week?", { type: "league_availability", data: { week_start_date: week.from } });
const doublesMessage = message("Tournament invitation", { type: "tournament_invite", data: { registration_id: "r1" } });

function Page() {
  const { due, answer, later } = useMyQuestions();
  return <><NotificationsDropdown /><MemberInvitePopup due={due} onAnswer={answer} onLater={later} /><p>At {useLocation().pathname}{useLocation().search}</p></>;
}
let home = false;
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{home ? <Page /> : <><NotificationsDropdown /><Where /></>}</MemoryRouter>
  </QueryClientProvider>,
);
const Where = () => { const at = useLocation(); return <p>At {at.pathname}{at.search}</p>; };
const settle = (ms = 20) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const bell = () => screen.getByRole("button", { name: "Open notifications", hidden: true });
const dot = () => bell().querySelector("span");
const openIt = async () => { show(); await settle(); fireEvent.click(bell()); await settle(); return screen.getByRole("dialog"); };

beforeEach(() => {
  home = false;
  state.respond.mockReset().mockResolvedValue(undefined);
  Object.assign(state, { annual: null, messages: [], events: [], entries: [], weeks: [], replies: [], removed: [], read: [], fails: false, listFails: false, association: false, mainAddress: false, applicant: false, blocks: [], modules: ["events", "leagues", "tournaments"], me: "me" });
});

it("asks every open question on top, and does not repeat it as a message", async () => {
  Object.assign(state, { events: [socials], weeks: [week], entries: [doubles], messages: [eventMessage, weekMessage, doublesMessage, message("Ladder results")] });
  const panel = await openIt();
  for (const name of ["Yes: Socials", "Yes: League next week: can you play?", "Enter: Closed Doubles"]) expect(within(panel).getByRole("button", { name })).toBeEnabled();
  expect(within(panel).getByText("Ladder results")).toBeVisible();
  for (const { title } of [eventMessage, weekMessage, doublesMessage]) expect(within(panel).queryByText(title)).toBeNull();
  expect(within(panel).getByText("3 to answer, 1 new message")).toBeVisible();
});

it("keeps the messages that ask something else: another date, another family member, a reminder", async () => {
  Object.assign(state, { events: [socials], weeks: [week], messages: [
    message("Another date", { ...eventMessage, id: "a", title: "Invitation for another date", data: { event_id: "e1", instance_id: "i2" } }),
    message("For your child", { ...weekMessage, id: "b", title: "For your child", club_member_id: "child" }),
    message("An earlier week", { ...weekMessage, id: "c", title: "An earlier week", data: { week_start_date: "2026-12-23" } }),
    message("Reminder", { type: "general", data: { event_id: "e1", instance_id: "i1" } }),
  ] });
  const panel = await openIt();
  for (const title of ["Invitation for another date", "For your child", "An earlier week", "Reminder"]) expect(within(panel).getByText(title)).toBeVisible();
});

it("does the same on the main address, which names no club", async () => {
  Object.assign(state, { mainAddress: true, events: [socials] });
  expect(within(await openIt()).getByRole("button", { name: "Yes: Socials" })).toBeEnabled();
});

it("saves an answer, says so, and keeps the question when it was not saved", async () => {
  Object.assign(state, { events: [socials], fails: true });
  const panel = await openIt();
  fireEvent.click(within(panel).getByRole("button", { name: "Yes: Socials" }));
  await settle();
  expect(within(panel).getByRole("button", { name: "Yes: Socials" })).toBeEnabled();
  state.fails = false;
  fireEvent.click(within(panel).getByRole("button", { name: "No: Socials" }));
  await settle();
  expect(state.replies).toEqual([{ _member_id: "me", _event_id: "e1", _instance_id: "i1", _status: "declined" }]);
  expect(within(panel).getByRole("status")).toHaveTextContent("You’re not going");
  expect(within(panel).getByText("All caught up")).toBeVisible();
});

it("has the yearly league question too, and saves it as interest only", async () => {
  state.annual = { interest_season: 2027, interest_confirmation_due: true };
  const panel = await openIt();
  fireEvent.click(within(panel).getByRole("button", { name: "Yes: Would you like to play league in 2027?" }));
  await settle();
  expect(within(panel).getByRole("status")).toHaveTextContent("You’d like to play");
  expect(state.replies).toEqual([{ _club_member_id: "me", _interested: true }]);
});

it("shows the dot until everything is read and answered", async () => {
  state.weeks = [week];
  show();
  await waitFor(() => expect(dot()).not.toBeNull());
  state.respond.mockImplementation(async () => { state.weeks = []; });
  fireEvent.click(bell());
  fireEvent.click(await screen.findByRole("button", { name: /^Yes/ }));
  await waitFor(() => expect(dot()).toBeNull());
  expect(state.respond).toHaveBeenCalledWith({ response: "available", week: week.from, quiet: true });
});

it("shows the dot for an unread message and none when there is nothing", async () => {
  const view = show();
  await settle();
  expect(dot()).toBeNull();
  view.unmount();
  state.messages = [message("Ladder results")];
  show();
  await waitFor(() => expect(dot()).not.toBeNull());
});

it("still has what was postponed, and does not make Home ask again after it is closed", async () => {
  home = true;
  state.weeks = [{ ...week, from: "2026-11-04", to: "2026-11-10" }];
  show();
  fireEvent.click(await screen.findByText("Answer later", {}, { timeout: 2000 }));
  await settle();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(bell());
  expect(await screen.findByRole("heading", { name: "Notifications" })).toBeVisible();
  expect(screen.getByRole("button", { name: /^Yes/ })).toBeEnabled();
});

it("counts as asked when the bell was opened before the pop-up came", async () => {
  home = true;
  state.weeks = [{ ...week, from: "2026-10-07", to: "2026-10-13" }];
  show();
  fireEvent.click(bell());
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await settle(900);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  ["an administrator looking on", { me: "someone else" }],
  ["someone whose membership is not approved yet", { applicant: true }],
  ["a suspended member", { blocks: ["events", "league"] }],
  ["a club without these modules", { modules: [] }],
])("asks nothing of %s", async (_who, over) => {
  Object.assign(state, { events: [socials], weeks: [week], entries: [doubles], messages: [message("Ladder results")] }, over);
  const panel = await openIt();
  expect(within(panel).getByText("Ladder results")).toBeVisible();
  expect(within(panel).queryByText("To answer")).toBeNull();
});

it("opens a message, removes one, and keeps its buttons", async () => {
  state.messages = [message("Ladder results"), message("Fees", { data: { actions: [{ kind: "pay", label: "Pay now", url: "/my-account" }] }, message: "Please pay\nhttps://club/my-account" })];
  let panel = await openIt();
  fireEvent.click(within(panel).getByRole("button", { name: "Remove: Fees" }));
  await settle();
  expect(state.removed).toEqual(["Fees"]);
  expect(within(panel).queryByText("Fees")).toBeNull();
  fireEvent.click(within(panel).getByText("Ladder results"));
  await settle();
  expect(screen.getByText("At /ladder")).toBeVisible();
  expect(state.read).toEqual(["Ladder results"]);
  expect(screen.queryByRole("dialog")).toBeNull();
  state.messages = [message("Fees", { data: { actions: [{ kind: "pay", label: "Pay now", url: "/my-account" }] } })];
  fireEvent.click(bell());
  await settle();
  panel = screen.getByRole("dialog");
  fireEvent.click(within(panel).getByRole("button", { name: "Pay now" }));
  await settle();
  expect(screen.getByText("At /my-account")).toBeVisible();
});

it("says when the messages could not load, and can try again", async () => {
  Object.assign(state, { listFails: true, weeks: [week], messages: [weekMessage] });
  const panel = await openIt();
  expect(within(panel).getByText("1 to answer")).toBeVisible(); // not a new message as well
  expect(within(panel).getByRole("alert")).toHaveTextContent("Could not load your messages.");
  Object.assign(state, { listFails: false, messages: [message("Ladder results")] });
  fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
  expect(await within(panel).findByText("Ladder results")).toBeVisible();
});

it("leaves an association its own list", async () => {
  Object.assign(state, { association: true, events: [socials], messages: [message("Season news")] });
  const panel = await openIt();
  expect(await within(panel).findByText("Season news")).toBeVisible();
  expect(within(panel).queryByText("See all messages")).toBeNull();
  expect(within(panel).queryByText("To answer")).toBeNull();
});
