import { describe, expect, it } from "vitest";
import { memberAgenda } from "@/lib/member-pilot";
import { finishedOn, playingIn, tournamentNews, type LiveGame, type PlayingInData } from "@/lib/playing-in";
import { remindToBook, type ReminderMatch } from "@/lib/tournaments/booking-reminder";
import type { EnteredTournament } from "@/lib/tournaments/member-agenda";

const today = "2026-12-28";
const cup = (over: Partial<EnteredTournament> = {}): EnteredTournament => ({ id: "cup", name: "Summer Cup", start_date: "2027-01-09", end_date: "2027-01-10", entry: "in", ...over });
const game = (date: string | null, over = {}): ReminderMatch => ({ id: "m1", champ_id: "cup", player_a_member_id: "me", player_b_member_id: "other", status: "scheduled", scheduled_date: date, scheduled_time: date && "18:00:00", court_id: 2, ...over });
const live = (id: string, champId = "cup"): LiveGame => ({ id, champId, tournament: "Summer Cup", title: id, detail: "Court 1", to: `/tournament-live/${id}` });
const data = (over: Partial<PlayingInData> = {}): PlayingInData => ({ ready: true, field: new Map(), live: [], winners: new Map(), leagues: new Map([["nr", "club-nr"]]), liveFixtures: new Set(), ...over });
const list = (over: Partial<Parameters<typeof playingIn>[0]>) => playingIn({ rows: [], fixtures: [], matches: [], entered: [], memberId: "me", today, data: data(), ...over });
const running = { start_date: "2026-12-20", end_date: "2027-01-20" };

describe("You're playing in", () => {
  it("starts two weeks before a tournament, and leaves an earlier one to Coming up for you", () => {
    expect(list({ entered: [cup({ start_date: "2027-01-11" })] }).competitions).toHaveLength(1);
    const early = list({ entered: [cup({ start_date: "2027-01-12" })] });
    expect([early.competitions, early.moved.size]).toEqual([[], 0]);
  });

  it("says who entered until there is a draw, then leads to the fixtures and the log", () => {
    const show = (drawn: boolean, players: number) => list({ entered: [cup()], data: data({ field: new Map([["cup", { drawn, players }]]) }) }).competitions[0];
    expect(show(false, 6)).toMatchObject({ text: "6 players have entered", detail: "Starts Sat 9 Jan. No draw yet", links: [{ label: "See who entered", to: "/club-champs/cup" }] });
    expect(show(false, 0)).toMatchObject({ text: "No draw yet", detail: "Starts Sat 9 Jan" });
    expect(show(true, 6)).toMatchObject({ text: "No next game for you yet", links: [{ label: "Fixtures", to: "/tournaments?champ=cup" }, { label: "Log", to: "/club-champs/cup" }] });
  });

  it("shows the member's own games, with a later one only when it is the next", () => {
    const info = new Map([["m1", { opponent: "Alex", court: "Court 2" }]]);
    const { competitions: [one], moved } = list({ entered: [cup(running)], matches: [game("2026-12-29"), game("2027-01-18", { id: "m2" })], info });
    expect(one.games.map((own) => [own.title, own.detail])).toEqual([["You vs Alex", "Tomorrow, 18:00. Court 2"]]);
    expect([...moved]).toEqual(["entered-cup", "m1", "m2"]);
    expect(list({ entered: [cup(running)], matches: [game("2027-01-18")] }).competitions[0].games).toHaveLength(1);
  });

  it("ends for who is knocked out only with the tournament, and does not keep one that nobody closed", () => {
    const lost = game("2026-12-21", { status: "completed", winner_member_id: "other", stage: "ko" });
    expect(list({ entered: [cup(running)], matches: [lost] }).competitions[0].text).toBe("No more games for you");
    const open = { start_date: "2026-01-20", end_date: null };
    expect(list({ entered: [cup(open)] }).competitions).toEqual([]);
    expect(list({ entered: [cup(open)], matches: [game(null, { play_by: "2027-01-05" })] }).competitions[0]).toMatchObject({ text: undefined, book: { title: "Your next game", detail: "No court yet. Play it by Tue 5 Jan" } });
  });

  it("the bar waits after a booking, until three days before the next game must be played", () => {
    const next = (play_by: string | null, booked: string) => remindToBook([game(booked, { id: "booked" }), game(null, { id: "next", play_by })], "me", today).map((one) => one.id);
    expect(remindToBook([game(null, { id: "next" })], "me", today).map((one) => one.id)).toEqual(["next"]);
    expect(next("2027-01-12", "2026-12-29")).toEqual([]);
    expect(next(null, "2026-12-29")).toEqual([]);
    expect(next("2026-12-31", "2026-12-29")).toEqual(["next"]);
    expect(next("2027-01-12", "2026-12-27")).toEqual(["next"]); // played: on to the next one
  });

  it("asks for a court for the next game only, and not when the organiser plans it or there is no opponent yet", () => {
    const info = new Map([["first", { opponent: "Alex" }]]);
    const robin = [game(null, { id: "later", play_by: "2027-01-12" }), game(null, { id: "first", play_by: "2027-01-05" }), game(null, { id: "whenever" })];
    expect(list({ entered: [cup(running)], matches: robin, info }).competitions[0]).toMatchObject({ text: undefined, book: { title: "You vs Alex", match: { id: "first" } } });
    // A game that is called off is not in the way, and with the same date it is always the same game first.
    const sameDate = (...ids: string[]) => list({ entered: [cup(running)], matches: [game(null, { id: "off", play_by: "2027-01-02", status: "walkover_void" }), ...ids.map((id) => game(null, { id, play_by: "2027-01-05" }))] }).competitions[0].book?.match.id;
    expect([sameDate("a", "b"), sameDate("b", "a")]).toEqual(["a", "a"]);
    // Next to a game that has its court, and not while it is being scored.
    const both = list({ entered: [cup(running)], matches: [game("2026-12-29"), ...robin.map((one) => one.id === "first" ? { ...one, status: "in_progress" } : one)] }).competitions[0];
    expect([both.games.length, both.book?.match.id]).toEqual([1, "later"]);
    for (const over of [{ organiser_plans: true }, { player_b_member_id: null }])
      expect(list({ entered: [cup(running)], matches: [game(null, over)] }).competitions[0]).toMatchObject({ text: "Your next game has no time yet", book: undefined });
  });

  it("keeps the results for three days after the end, below what is still to be played", () => {
    const ended = (end_date: string | null, status = "in_progress", lastGame?: string) => finishedOn({ status, start_date: "2026-12-01", end_date }, lastGame, today);
    expect(["2026-12-28", "2026-12-27", "2026-12-25", "2026-12-24"].map((date) => ended(date))).toEqual([null, "2026-12-27", "2026-12-25", null]);
    // Closed on its last day, before it, or without an end date: then the last game counts.
    expect([ended(today, "completed"), ended("2027-01-20", "completed", "2026-12-26"), ended(null, "completed", "2026-12-26"), ended(null, "completed")]).toEqual([today, "2026-12-26", "2026-12-26", null]);
    expect(ended("2026-12-27", "cancelled")).toBeNull();
    const { competitions } = list({ entered: [cup()], finished: [{ id: "old", name: "Old Cup", date: "2026-12-27" }] });
    expect(competitions.map((one) => [one.name, one.links.at(-1)])).toEqual([["Summer Cup", { label: "Log", to: "/club-champs/cup" }], ["Old Cup", { label: "See the results", to: "/club-champs/old" }]]);
    expect(competitions[1].text).toBe("Ended Sun 27 Dec");
  });

  it("shows a game that is being scored once, the member's own first", () => {
    const one = list({ entered: [cup(running)], matches: [game(today)], data: data({ live: [live("a"), live("m1"), live("b", "other")] }) }).competitions[0];
    expect([one.live.map(({ id }) => id), one.games, one.text]).toEqual([["m1", "a"], [], undefined]);
    // A tournament the member is not in is one line in At the club.
    expect(tournamentNews(data({ live: [live("a"), live("b", "other"), live("c", "other")] }), [one], today).map((row) => [row.id, row.subtitle])).toEqual([["live-other", "2 games live now"]]);
  });

  it("says who won yesterday, once for each tournament", () => {
    const won = (name: string, ...players: string[]) => ({ name, date: "2026-12-27", players });
    const winners = new Map([["cup", won("Summer Cup", "Ada", "Kim")], ["other", won("Other Cup", "Alex", "Lee", "Pat", "Sam", "Tess")], ["busy", won("Busy Cup", "Vic")]]);
    const { competitions } = list({ entered: [cup(running)], data: data({ winners }) });
    expect(competitions[0].won).toBe("Won yesterday: Ada, Kim");
    // Live games come before results, and never two lines for one tournament.
    expect(tournamentNews(data({ winners, live: [live("a", "busy")] }), competitions, today).map((row) => [row.id, row.date, row.subtitle])).toEqual([
      ["won-other-2026-12-27", "2026-12-27", "Won: Alex, Lee, Pat and 2 more"], ["live-busy", today, "1 game live now"],
    ]);
  });

  it("has one block for each league, with the club's own pages", () => {
    const fixture = (id: string, date: string, division = "Men 3") => ({ id, fixture_date: date, start_time: "18:45:00", home_team_code: id, away_team_code: "Wits", venue_name: "Riverside", division, association_id: "nr" });
    const fixtures = [fixture("f1", today), fixture("f2", "2026-12-29"), fixture("f3", "2026-12-30", "Men 5")];
    const { competitions, moved } = list({ rows: memberAgenda([], fixtures), fixtures, data: data({ liveFixtures: new Set(["f1"]) }) });
    expect(competitions.map((league) => [league.name, league.games.map((own) => own.detail), league.live.map((own) => own.to)])).toEqual([
      ["League, Men 3", ["Tomorrow, 18:45. Riverside"], ["/league-games/f1"]],
      ["League, Men 5", ["Wed 30 Dec, 18:45. Riverside"], []],
    ]);
    expect(competitions[0].links.map((link) => link.to)).toEqual(["/league-games?tab=fixtures&assoc=club-nr", "/league-games?tab=standings&assoc=club-nr"]);
    expect(moved.size).toBe(3);
  });
});