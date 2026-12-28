import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemberInvitePopup } from "@/components/MemberInvitePopup";
import { askLeague, useMemberInvites } from "@/hooks/use-member-invites";
import { eventInvite, peopleToAsk, tournamentInvite, type TournamentInvite } from "@/lib/member-invites";
import type { LeagueWeek } from "@/hooks/use-league-week-availability";
import type { LeagueStatus } from "@/lib/leagues/league-status";
import { memberAgenda, type HomeInvitation } from "@/lib/member-pilot";
import { AWAY_MS } from "@/lib/app-opening";

const db = vi.hoisted(() => ({ cancelled: [] as string[], entries: [] as unknown[], replies: [] as unknown[], replyFails: false, leagueStatus: null as LeagueStatus | null, interest: [] as unknown[], interestFails: false }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let change: object | null = null, id = "";
    const result = () => {
      if (table === "club_champs_registrations") {
        if (change) { db.cancelled.push(id); return { data: [{ id }], error: null }; }
        return { data: db.entries, error: null };
      }
      if (table === "club_champs") return { data: (db.entries as TournamentInvite[]).map((entry) => ({ id: entry.champ_id, registration_closes_at: entry.champ?.registration_closes_at ?? null })), error: null };
      return { data: [], error: null };
    };
    const query: object = new Proxy({}, { get: (_, name) => {
      if (name === "then") return (ok: (value: unknown) => void, no: (error: unknown) => void) => Promise.resolve(result()).then(ok, no);
      return (...args: string[]) => { if (name === "update") change = args[0] as unknown as object; if (name === "eq" && args[0] === "id") id = args[1]; return query; };
    } });
    return query;
  };
  return { supabase: { from, rpc: async (name: string, args: any) => {
    if (name === "member_league_status") return { data: db.leagueStatus, error: null };
    if (name === "set_league_interest") {
      db.interest.push(args);
      if (db.interestFails) return { error: new Error("no") };
      if (db.leagueStatus) db.leagueStatus = { ...db.leagueStatus, interested: args._interested, interest_response_season: db.leagueStatus.interest_season, interest_confirmation_due: false };
      return { data: args._interested ? db.leagueStatus?.interest_season : null, error: null };
    }
    if (db.replyFails) return { error: new Error("no") };
    db.replies.push(args);
    return { error: null };
  } } };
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
const annualStatus = (over: Partial<LeagueStatus> = {}): LeagueStatus => ({
  active: true, season: 2027, teams: [], interest_season: 2027, interested: false,
  interest_response_season: null, interest_confirmation_due: true, ...over,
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

  it("asks the people on this login, the selected one first, each by a name that tells them apart", () => {
    const person = (id: string, name: string, over = {}) => ({ id, name, user_id: "login", person_id: `p-${id}`, ...over });
    const pat = person("pat", "Pat Parent"), kim = person("kim", "Kim Parent"), lee = person("lee", "Lee Parent");
    expect(peopleToAsk([pat], "pat", "login")).toEqual([{ id: "pat", who: undefined }]);
    expect(peopleToAsk([pat, kim, lee], "kim", "login")).toEqual([{ id: "kim", who: "Kim" }, { id: "pat", who: "Pat" }, { id: "lee", who: "Lee" }]);
    expect(peopleToAsk([pat, person("kim2", "Kim Other"), kim], "pat", "login").map((one) => one.who)).toEqual(["Pat", "Kim Other", "Kim Parent"]);
    // The server refuses an answer for someone with a login of their own.
    expect(peopleToAsk([pat, person("own", "Own Login", { user_id: "other" }), person("none", "No Login", { user_id: null })], "pat", "login").map((one) => one.id)).toEqual(["pat"]);
    // One person with two profiles is asked once; without a person number nobody is left out.
    expect(peopleToAsk([person("office", "Pat Office", { person_id: "p-pat" }), pat], "pat", "login").map((one) => one.id)).toEqual(["pat"]);
    expect(peopleToAsk([person("a", "A", { person_id: null }), person("b", "B", { person_id: null })], "a", "login")).toHaveLength(2);
    // An administrator looking at someone else's Home.
    expect(peopleToAsk([pat, kim], "someone", "login")).toEqual([]);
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
    vi.mocked(toast.error).mockClear();
    Object.assign(db, { cancelled: [], entries: [], replies: [], replyFails: false, leagueStatus: null, interest: [], interestFails: false });
  });
  afterEach(() => vi.useRealTimers());

  function Home({ events, annualLeague = false }: { events: HomeInvitation[]; annualLeague?: boolean }) {
    const invites = useMemberInvites({ clubId: "club", memberId: "me", events, tournaments: true, annualLeague });
    return <MemberInvitePopup due={invites.due} onAnswer={invites.answer} onLater={invites.later} />;
  }
  const settle = async (steps = 10) => { for (let i = 0; i < steps; i++) await act(async () => { await vi.advanceTimersByTimeAsync(100); }); };
  /** Opening the app: nothing remembered but the database and this device. */
  const visit = async (events: HomeInvitation[] = [event()], annualLeague = false) => {
    const view = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Routes><Route path="/" element={<Home events={events} annualLeague={annualLeague} />} /><Route path="*" element={<p>Entry page</p>} /></Routes></MemoryRouter>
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
    expect(screen.getByRole("heading", { name: "You’re invited" })).toBeVisible();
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
    // The phone knows it has no connection: not held back without a word either.
    onlineManager.setOnline(false);
    try { await press("No: Socials"); } finally { onlineManager.setOnline(true); }
    expect(screen.getByRole("button", { name: "Yes: Socials" })).toBeEnabled();
    expect(toast.error).toHaveBeenCalledTimes(2);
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

  describe("annual league interest", () => {
    beforeEach(() => { db.leagueStatus = annualStatus(); });

    it("asks in the same pop-up and saves Yes through the existing interest function", async () => {
      await visit([], true);
      expect(screen.getByRole("heading", { name: "League this year" })).toBeVisible();
      expect(screen.getByText("Would you like to play league in 2027?")).toBeVisible();
      await press("Yes: Would you like to play league in 2027?");
      expect(db.interest).toEqual([{ _club_member_id: "me", _interested: true }]);
      expect(screen.getByRole("status")).toHaveTextContent("You’d like to play");
    });

    it("saves No as an explicit answer", async () => {
      await visit([], true);
      await press("No: Would you like to play league in 2027?");
      expect(db.interest).toEqual([{ _club_member_id: "me", _interested: false }]);
      expect(screen.getByRole("status")).toHaveTextContent("Not this year");
    });

    it("does not ask again after an answer and keeps the question open after a failed save", async () => {
      db.leagueStatus = annualStatus({ interest_confirmation_due: false });
      const quiet = await visit([], true);
      expect(popup()).toBeNull();
      quiet.unmount();
      db.leagueStatus = annualStatus();
      db.interestFails = true;
      await visit([], true);
      await press("Yes: Would you like to play league in 2027?");
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.getByRole("button", { name: "Yes: Would you like to play league in 2027?" })).toBeEnabled();
    });
  });

  describe("about league", () => {
    const week = (over: Partial<LeagueWeek> = {}): LeagueWeek => ({ from: "2026-12-23", to: "2026-12-29", current: true, asked: true, answer: null, ...over });
    const games = memberAgenda([], [{ id: "g", fixture_date: "2026-12-28", home_team_code: "Men 3", away_team_code: "A" }]);
    const save = vi.fn();
    function LeagueHome({ start, memberId = "me" }: { start: LeagueWeek[]; memberId?: string }) {
      const [weeks, setWeeks] = useState(start);
      const respond = { mutateAsync: async (vars: { response: "available" | "unavailable"; week: string }) => { save(vars); if (db.replyFails) throw new Error("no"); setWeeks((all) => all.map((one) => one.from === vars.week ? { ...one, answer: vars.response } : one)); } };
      const invites = useMemberInvites({ clubId: "club", memberId, events: [], tournaments: false, games, league: { weeks, respond } as never });
      return <><button type="button" onClick={() => askLeague(memberId, "2026-12-23")}>Change</button><MemberInvitePopup due={invites.due} onAnswer={invites.answer} onLater={invites.later} /></>;
    }
    const open = async (start: LeagueWeek[], memberId?: string) => {
      const view = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><LeagueHome start={start} memberId={memberId} /></MemoryRouter></QueryClientProvider>);
      await settle();
      return view;
    };
    beforeEach(() => save.mockClear());

    it("asks once per week, for the right week, and says what you answered", async () => {
      await open([week(), week({ from: "2026-12-30", to: "2027-01-05", current: false })]);
      expect(screen.getByRole("heading", { name: "Can you play?" })).toBeVisible();
      expect(screen.getByText("2 questions to answer")).toBeVisible();
      expect(screen.getByText("Wed 23 Dec to Tue 29 Dec")).toBeVisible();
      expect(screen.getByText("Men 3 vs A, Mon 28 Dec")).toBeVisible();
      expect(screen.getByText("Your captain needs to know who can play")).toBeVisible();
      await press("No: League next week: can you play?");
      expect(save).toHaveBeenCalledWith({ response: "unavailable", week: "2026-12-30", quiet: true });
      expect(screen.getByRole("status")).toHaveTextContent("You can’t play");
      expect(screen.getByRole("button", { name: "Yes: League this week: can you play?" })).toBeEnabled();
    });

    it("does not ask what is answered or not wanted, and keeps the question when saving fails", async () => {
      const quiet = await open([week({ answer: "unavailable" }), week({ from: "2026-12-30", asked: false })]);
      expect(popup()).toBeNull();
      quiet.unmount();
      db.replyFails = true;
      await open([week()]);
      await press("Yes: League this week: can you play?");
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.getByRole("button", { name: "Yes: League this week: can you play?" })).toBeEnabled();
    });

    it("opens again to change an answer, also after Answer later", async () => {
      await open([week()]);
      await press("Answer later");
      expect(popup()).toBeNull();
      await press("Change");
      await press("No: League this week: can you play?");
      await settle(20);
      expect(popup()).toBeNull();
      await press("Change");
      expect(screen.getByText("Men 3 vs A, Mon 28 Dec. Answer so far: can’t play")).toBeVisible();
      await press("Yes: League this week: can you play?");
      expect(save.mock.calls.map(([vars]) => vars.response)).toEqual(["unavailable", "available"]);
      await settle(20);
      expect(popup()).toBeNull();
    });

    it("still asks another member on the same login after Answer later", async () => {
      const mine = await open([week()]);
      await press("Answer later");
      mine.unmount();
      await open([week()], "child");
      expect(popup()).toBeVisible();
    });
  });

  it("shows a detail that loads after the pop-up opened", async () => {
    const socials = eventInvite(event(), false, "club")!;
    const asking = (detail: string) => <MemberInvitePopup due={[{ ...socials, detail }]} onAnswer={async () => {}} onLater={vi.fn()} />;
    const view = render(asking("Your captain needs to know"));
    await settle();
    view.rerender(asking("Men 3 vs A"));
    expect(screen.getByText("Men 3 vs A")).toBeVisible();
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
