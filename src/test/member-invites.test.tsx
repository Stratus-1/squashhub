import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { useMemberInvites } from "@/hooks/use-member-invites";
import { eventInvite, tournamentInvite, type TournamentInvite } from "@/lib/member-invites";
import type { HomeInvitation } from "@/lib/member-pilot";
import { AWAY_MS } from "@/lib/app-opening";
import { asksOutsideHome } from "@/components/NotificationActionModal";

const db = vi.hoisted(() => ({ cancelled: [] as string[], entries: [] as unknown[], replies: [] as unknown[], replyFails: false }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let change: object | null = null, id = "";
    const result = () => {
      if (table === "club_champs_registrations") {
        if (change) { db.cancelled.push(id); return { data: [{ id }], error: null }; }
        return { data: db.entries, error: null };
      }
      return { data: [], error: null };
    };
    const query: object = new Proxy({}, { get: (_, name) => {
      if (name === "then") return (ok: (value: unknown) => void, no: (error: unknown) => void) => Promise.resolve(result()).then(ok, no);
      return (...args: string[]) => { if (name === "update") change = args[0] as unknown as object; if (name === "eq" && args[0] === "id") id = args[1]; return query; };
    } });
    return query;
  };
  return { supabase: { from, rpc: async (_name: string, args: unknown) => { if (db.replyFails) return { error: new Error("no") }; db.replies.push(args); return { error: null }; } } };
});

const NOW = "2026-12-27T10:00:00Z";
const event = (over: Partial<HomeInvitation> = {}): HomeInvitation => ({
  event_id: "e1", instance_id: "i1", club_id: "club", club_name: "Riverside", title: "Socials", description: "Bring a plate\nMore", event_date: "2027-01-10",
  start_time: "18:00:00", status: "invited", invitation_member_id: "me", guest_id: null, can_reply: true, ...over,
});
const entry = (over: Partial<TournamentInvite> = {}, champ = {}): TournamentInvite => ({
  id: "r1", champ_id: "t1", status: "invited", confirmed_at: null, invite_token: "token",
  champ: { name: "Handicap", start_date: "2027-01-20", entries_locked: false, registration_closes_at: "2027-01-08T10:00:00Z", ...champ }, ...over,
});

describe("Which invitations ask", () => {
  const now = new Date(NOW);
  it("asks for what is open and leaves the rest", () => {
    expect(eventInvite(event(), false, "club", now)).toMatchObject({ when: "Sun 10 Jan, 18:00", detail: "Bring a plate" });
    expect(eventInvite(event(), false, "club", new Date("2027-01-09T10:00:00Z"))).toMatchObject({ when: "Tomorrow, 18:00" });
    expect(eventInvite(event({ status: "confirmed" }), false, "club", now)).toBeNull();
    expect(eventInvite(event({ can_reply: false }), false, "club", now)).toBeNull();
    // A weekly event is a new question every week, so it waits until it is close.
    expect(eventInvite(event(), true, "club", now)).toBeNull();
    expect(eventInvite(event({ event_date: "2026-12-30" }), true, "club", now)).not.toBeNull();
    expect(tournamentInvite(entry(), now)).toMatchObject({ when: "Starts Wed 20 Jan. Enter by Fri 8 Jan" });
    expect(tournamentInvite(entry({ confirmed_at: NOW }), now)).toBeNull();
    expect(tournamentInvite(entry({}, { registration_closes_at: "2026-12-20T10:00:00Z" }), now)).toBeNull();
    expect(tournamentInvite(entry({}, { entries_locked: true }), now)).toBeNull();
  });

  it("keeps messages, and this member's own invitations, out of the other pop-up", () => {
    const note = (over: object) => ({ id: "n", user_id: "u", title: "Event Invitation", message: "You're invited", type: "booking", read: false, created_at: NOW, club_member_id: "me", data: { event_id: "e1" }, ...over });
    expect(asksOutsideHome(note({}), "me")).toBe(false);
    expect(asksOutsideHome(note({ club_member_id: "child" }), "me")).toBe(true);
    expect(asksOutsideHome(note({ type: "tournament_partner_invite" }), "me")).toBe(true);
    expect(asksOutsideHome(note({ title: "Club news", message: "Hello", type: "marketing", data: null, club_member_id: "child" }), "me")).toBe(false);
  });
});

describe("The invitation pop-up", () => {
  const comeBackAfter = (ms: number) => {
    const show = (state: string) => { Object.defineProperty(document, "visibilityState", { value: state, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
    act(() => show("hidden"));
    vi.setSystemTime(Date.now() + ms);
    act(() => show("visible"));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    comeBackAfter(AWAY_MS); // every test opens the app anew
    vi.setSystemTime(new Date(NOW));
    Object.assign(db, { cancelled: [], entries: [], replies: [], replyFails: false });
  });
  afterEach(() => vi.useRealTimers());

  function Home({ events }: { events: HomeInvitation[] }) {
    const invites = useMemberInvites({ clubId: "club", memberId: "me", events, tournaments: true });
    return <MemberInvitePopup due={invites.due} onAnswer={invites.answer} onLater={invites.later} />;
  }
  const settle = async (steps = 10) => { for (let i = 0; i < steps; i++) await act(async () => { await vi.advanceTimersByTimeAsync(100); }); };
  /** Opening the app: nothing remembered but the database and this device. */
  const visit = async (events: HomeInvitation[] = [event()]) => {
    const view = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Routes><Route path="/" element={<Home events={events} />} /><Route path="*" element={<p>Entry page</p>} /></Routes></MemoryRouter>
      </QueryClientProvider>,
    );
    await settle();
    return view;
  };
  const popup = () => screen.queryByRole("dialog");
  const press = async (name: string) => { fireEvent.click(screen.getAllByRole("button", { name })[0]); await settle(2); };

  it("leaves you alone after Answer later, until the app is opened again", async () => {
    const home = await visit();
    await press("Answer later");
    expect(popup()).toBeNull();
    // To another page of the app and back.
    home.unmount();
    await visit();
    expect(popup()).toBeNull();
    comeBackAfter(60_000);
    await settle();
    expect(popup()).toBeNull();
    comeBackAfter(AWAY_MS);
    await settle();
    expect(popup()).toBeVisible();
    // Every time, however it was closed.
    await act(async () => { fireEvent.keyDown(popup()!, { key: "Escape" }); });
    await settle();
    expect(popup()).toBeNull();
    comeBackAfter(AWAY_MS);
    await settle();
    expect(popup()).toBeVisible();
    expect(db.replies).toEqual([]);
  });

  it("saves an answer, says so and closes", async () => {
    await visit();
    await press("Yes: Socials");
    expect(db.replies).toEqual([{ _member_id: "me", _event_id: "e1", _instance_id: "i1", _status: "confirmed" }]);
    expect(screen.getByRole("status")).toHaveTextContent("You’re going");
  });

  it("counts down what is still to answer", async () => {
    await visit([event(), event({ event_id: "e2", instance_id: "i2", title: "Club night" }), event({ event_id: "e3", instance_id: "i3", title: "Away day" })]);
    expect(screen.getByText("3 invitations to answer")).toBeVisible();
    await press("Yes: Club night");
    expect(screen.getByText("2 invitations to answer")).toBeVisible();
    await press("No: Socials");
    expect(screen.getByText("Please let the club know")).toBeVisible();
    await press("Yes: Away day");
    expect(screen.getByText("Thank you")).toBeVisible();
  });

  it("keeps the question when the answer was not saved", async () => {
    await visit();
    db.replyFails = true;
    await press("No: Socials");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: "Yes: Socials" })).toBeEnabled();
  });

  it("asks twice before it takes a member off a tournament", async () => {
    db.entries = [entry()];
    await visit([]);
    await press("Not this time: Handicap");
    expect(db.cancelled).toEqual([]);
    await press("Go back");
    await press("Not this time: Handicap");
    await press("I’m not playing");
    expect(db.cancelled).toEqual(["r1"]);
    expect(screen.getByRole("status")).toHaveTextContent("You’re not playing");
  });

  it("opens the entry page to enter a tournament, where the fee and category are", async () => {
    db.entries = [entry()];
    await visit([]);
    await press("Enter: Handicap");
    expect(screen.getByText("Entry page")).toBeVisible();
    expect(db.cancelled).toEqual([]);
  });

  it("adds an invitation that loads later to the open list, not to a second pop-up", async () => {
    const later = vi.fn(), socials = eventInvite(event(), false, "club")!, handicap = tournamentInvite(entry())!;
    const asking = (due: (typeof socials)[]) => <MemberInvitePopup due={due} onAnswer={async () => {}} onLater={later} />;
    const view = render(asking([socials]));
    await settle();
    expect(screen.queryByText("Handicap")).toBeNull();
    view.rerender(asking([socials, handicap]));
    expect(screen.getByText("Handicap")).toBeVisible();
    await press("Answer later");
    expect(later).toHaveBeenCalledWith([socials, handicap]);
  });

  it("waits for another dialog to close", async () => {
    const other = document.body.appendChild(document.createElement("div"));
    other.setAttribute("role", "dialog");
    await visit();
    expect(document.querySelector(".member-pilot-invites")).toBeNull();
    other.remove();
    await settle();
    expect(document.querySelector(".member-pilot-invites")).not.toBeNull();
  });
});
