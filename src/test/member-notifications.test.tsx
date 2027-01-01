import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { FamilyQuestions } from "@/components/FamilyQuestions";
import { askFromMessage } from "@/hooks/use-member-invites";
import type { NotificationRow } from "@/components/NotificationsDropdown";

const state = vi.hoisted(() => ({
  messages: [] as unknown[], events: [] as unknown[], entries: [] as unknown[], weeks: [] as unknown[], replies: [] as unknown[], removed: [] as string[], read: [] as string[],
  fails: false, listFails: false, association: false, mainAddress: false, applicant: false, blocks: [] as string[], modules: ["events", "leagues", "tournaments"], me: "me", annual: null as unknown, lights: null as unknown, respond: vi.fn(),
  family: false, blocked: "me", switched: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "login" } }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: state.mainAddress ? null : { id: "club", tenant_type: state.association ? "association" : "club" } }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: { id: "club", tenant_type: "club" } } }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: { id: state.me }, switchMember: state.switched, linkedMembers: [{ id: "me", name: "Pat Parent", user_id: "login" }, { id: "child", name: "Kim Parent", user_id: state.family ? "login" : "other" }] }) }));
vi.mock("@/hooks/use-member-access-gate", () => ({ useMemberAccessGate: (id: string) => ({ suspended: id === state.blocked && state.blocks.length > 0, blocks: state.blocks }) }));
vi.mock("@/hooks/use-pending-applicant", () => ({ usePendingApplicant: (id: string) => id === state.blocked && state.applicant }));
vi.mock("@/hooks/use-club-capabilities", () => ({ useCapabilities: () => ({ enabled: new Set(state.modules), hasRows: true }) }));
vi.mock("@/hooks/use-league-week-availability", () => ({ useLeagueWeekAvailability: (_on: boolean, id: string) => ({ weeks: state.weeks, respond: { mutateAsync: (vars: object) => state.respond(vars, id) } }) }));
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
    if (name === "my_light_shares") return { data: state.lights, error: null };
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
  return <><NotificationsDropdown /><FamilyQuestions>{({ due, answer, later }) => <MemberInvitePopup due={due} onAnswer={answer} onLater={later} />}</FamilyQuestions><p>At {useLocation().pathname}{useLocation().search}</p></>;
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
  state.switched.mockReset();
  Object.assign(state, { annual: null, lights: null, messages: [], events: [], entries: [], weeks: [], replies: [], removed: [], read: [], fails: false, listFails: false, association: false, mainAddress: false, applicant: false, blocks: [], modules: ["events", "leagues", "tournaments"], me: "me", family: false, blocked: "me" });
});

it("asks every open question on top, and does not repeat it as a message", async () => {
  Object.assign(state, { events: [socials], weeks: [week], entries: [doubles], messages: [eventMessage, weekMessage, doublesMessage, message("Ladder results")] });
  const panel = await openIt();
  for (const name of ["Yes: Socials", "Yes: League next week: can you play?", "Enter: Closed Doubles"]) expect(within(panel).getByRole("button", { name })).toBeEnabled();
  expect(within(panel).getByText("Ladder results")).toBeVisible();
  for (const { title } of [eventMessage, weekMessage, doublesMessage]) expect(within(panel).queryByText(title)).toBeNull();
  expect(within(panel).getByText("3 to answer, 1 new message")).toBeVisible();
});

it("asks once to share the lights of a game, and keeps the message about another game", async () => {
  const ask = { booking_id: "b1", game: "g", state: "asked", booker: "Sam", partner: "Me", court: "Court 1", date: soon, start_time: "18:00", end_time: "18:45", over: false, charged: false, half: 15, last_day: soon };
  const booked = (id: string) => message(`Game ${id}`, { url: "/share-lights/key", data: { booking_id: id } });
  Object.assign(state, { lights: { asks: [ask], always: [] }, messages: [booked("b1"), booked("b2")] });
  const panel = await openIt();
  expect(within(panel).queryByText("Game b1")).toBeNull();
  expect(within(panel).getByText("Game b2")).toBeVisible();
  fireEvent.click(within(panel).getByRole("checkbox", { name: "Always share with Sam" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Yes: Pay half of the lights with Sam?" }));
  await settle();
  expect(state.replies).toEqual([{ _booking_id: "b1", _game: "g", _yes: true, _always: true }]);
});

it("opens Account to top up when there is too little credit to share, and saves no answer", async () => {
  Object.assign(state, { lights: { asks: [{ booking_id: "b1", game: "g", state: "asked", booker: "Sam", partner: "Me", court: "Court 1", date: soon, start_time: "18:00", end_time: "18:45", over: false, charged: false, half: 15, last_day: soon, short: true, short_by: 5 }], always: [] } });
  const panel = await openIt();
  expect(within(panel).queryByRole("button", { name: /^Yes: / })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Top up: Pay half of the lights with Sam?" }));
  await settle();
  expect(state.replies).toEqual([]);
  expect(screen.queryByText("You pay half of the lights")).toBeNull();
  expect(panel).not.toBeInTheDocument();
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
  expect(state.respond).toHaveBeenCalledWith({ response: "available", week: week.from, quiet: true }, "me");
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

describe("a family on one login", () => {
  beforeEach(() => { state.family = true; });

  it("asks everyone the yearly league question, and saves it for the person it is about", async () => {
    state.annual = { interest_season: 2027, interest_confirmation_due: true };
    const panel = await openIt();
    expect(within(panel).getByRole("button", { name: "Yes: Pat, Would you like to play league in 2027?" })).toBeEnabled();
    fireEvent.click(within(panel).getByRole("button", { name: "Yes: Kim, Would you like to play league in 2027?" }));
    await settle();
    expect(state.replies).toEqual([{ _club_member_id: "child", _interested: true }]);
    expect(within(panel).getByRole("status")).toHaveTextContent("Kim would like to play");
  });

  it("asks for everyone in one list, by name, and hides each one's own message", async () => {
    Object.assign(state, { weeks: [week], messages: [weekMessage, { ...weekMessage, id: "kim", title: "Kim's week", club_member_id: "child" }, message("Ladder results")] });
    const panel = await openIt();
    expect(within(panel).getAllByRole("button", { name: /^Yes/ }).map((button) => button.getAttribute("aria-label"))).toEqual(["Yes: Pat, League next week: can you play?", "Yes: Kim, League next week: can you play?"]);
    expect(within(panel).getByText("2 to answer, 1 new message")).toBeVisible();
    for (const title of [weekMessage.title, "Kim's week"]) expect(within(panel).queryByText(title)).toBeNull();
  });

  it("saves each answer for the right person, and only theirs", async () => {
    Object.assign(state, { weeks: [week], events: [socials] });
    const panel = await openIt();
    fireEvent.click(within(panel).getByRole("button", { name: "No: Kim, League next week: can you play?" }));
    await settle();
    expect(state.respond.mock.calls).toEqual([[{ response: "unavailable", week: week.from, quiet: true }, "child"]]);
    expect(within(panel).getByRole("status")).toHaveTextContent("Kim can’t play");
    expect(within(panel).getByRole("button", { name: "Yes: Pat, League next week: can you play?" })).toBeEnabled();
    fireEvent.click(within(panel).getByRole("button", { name: "Yes: Kim, Socials" }));
    await settle();
    expect(state.replies).toEqual([{ _member_id: "child", _event_id: "e1", _instance_id: "i1", _status: "confirmed" }]);
    expect(within(panel).getByText("Kim is going")).toBeVisible();
  });

  it("comes in one pop-up, and Answer later postpones everyone's", async () => {
    home = true;
    state.weeks = [{ ...week, from: "2026-09-02", to: "2026-09-08" }];
    show();
    fireEvent.click(await screen.findByText("Answer later", {}, { timeout: 2000 }));
    await settle(900);
    expect(screen.queryByRole("dialog")).toBeNull();
    // Kim's own message about it asks Kim's question again, not Pat's.
    act(() => askFromMessage({ type: "league_availability", club_member_id: "child", data: { week_start_date: "2026-09-02" } }));
    await screen.findByRole("heading", { name: "Please answer" }, { timeout: 2000 });
    expect(screen.getAllByRole("button", { name: /^Yes/ }).map((button) => button.getAttribute("aria-label"))).toEqual([expect.stringContaining("Kim")]);
  });

  it("still asks for the child of a suspended or not yet approved parent", async () => {
    for (const over of [{ blocks: ["events", "league"] }, { applicant: true }]) {
      Object.assign(state, { weeks: [week], blocks: [], applicant: false }, over);
      const view = show();
      await settle();
      fireEvent.click(bell());
      await settle();
      expect(screen.getAllByRole("button", { name: /^Yes/ }).map((button) => button.getAttribute("aria-label"))).toEqual([expect.stringContaining("Kim")]);
      view.unmount();
    }
  });

  it("opens a child's entry page as the child when the invitation has no link of its own", async () => {
    state.entries = [{ ...doubles, invite_token: null }];
    let panel = await openIt();
    fireEvent.click(within(panel).getByRole("button", { name: "Enter: Kim, Closed Doubles" }));
    await settle();
    expect(state.switched).toHaveBeenCalledWith("child");
    expect(screen.getByText("At /club-champs/t1")).toBeVisible();
    cleanup();
    state.switched.mockReset();
    state.entries = [doubles];
    panel = await openIt();
    fireEvent.click(within(panel).getByRole("button", { name: "Enter: Kim, Closed Doubles" }));
    await settle();
    expect(state.switched).not.toHaveBeenCalled();
    expect(screen.getByText("At /i/token")).toBeVisible();
  });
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
