import { describe, expect, it } from "vitest";
import { homeHorizon } from "@/lib/member-pilot";
import type { ReminderMatch } from "@/lib/tournaments/booking-reminder";
import { isCourtOf, tournamentAgenda, tournamentEntry, unfinishedEntries, withUnfinished, type EnteredTournament } from "@/lib/tournaments/member-agenda";

const today = "2026-12-28";
const cup = (over: Partial<EnteredTournament> = {}): EnteredTournament => ({ id: "cup", name: "Summer Cup", start_date: "2027-03-20", end_date: "2027-03-22", entry: "in", ...over });
const match = (over = {}) => ({ id: "m1", champ_id: "cup", player_a_member_id: "me", player_b_member_id: "other", status: "scheduled", ...over });
const timed = (date: string, over = {}) => match({ scheduled_date: date, scheduled_time: "18:00:00", court_id: 2, ...over });
const played = (winner: string, stage = "ko") => timed("2026-12-20", { id: "m0", status: "completed", winner_member_id: winner, stage });
const running = { start_date: "2026-12-01", end_date: "2027-01-20" };
const list = (entered: EnteredTournament[], matches: ReminderMatch[] = []) => tournamentAgenda({ matches, entered, memberId: "me", today });
const lines = (entered: EnteredTournament[], matches: ReminderMatch[] = []) => list(entered, matches).rows.map((row) => [row.date, row.title, row.subtitle, row.answer]);

describe("Tournaments in Coming up for you", () => {
  it("is one line from the day you enter", () => {
    expect(lines([cup()])).toEqual([["2027-03-20", "Summer Cup", "Starts this day. Your games have no times yet", "You’ve entered"]]);
    expect(lines([cup({ entry: "pending" })])[0][3]).toBe("Payment pending");
  });

  it("stays one line when every game is known months ahead", () => {
    const far = ["2027-03-20", "2027-03-21", "2027-03-22"].map((date, i) => ({ ...timed(date, { id: `m${i}` }), scheduled_date: date }));
    expect(lines([cup()], far)).toEqual([["2027-03-20", "Summer Cup", "Your next game, 18:00", undefined]]);
    // The line stands for the first game. A court the member booked for a later one is not in it, so it stays in the list.
    const { shown } = list([cup()], far);
    expect(far.map((game) => isCourtOf(shown, { date: game.scheduled_date, court_id: 2, start_time: "18:00:00" }))).toEqual([true, false, false]);
    expect(isCourtOf(shown, { date: "2027-03-20", court_id: 3, start_time: "18:00:00" })).toBe(false);
  });

  it("shows the games themselves within two weeks, also before the tournament is loaded", () => {
    expect(homeHorizon(today)).toBe("2027-01-11");
    for (const entered of [[cup(running)], []])
      expect(lines(entered, [timed("2027-01-11"), timed("2027-01-12", { id: "m2" })])).toEqual([["2027-01-11", "Tournament game", "18:00. Court booking arranged", undefined]]);
  });

  it("never hides a court whose game has no line", () => {
    expect(list([], [timed("2027-03-20")]).shown).toEqual([]);
    expect(list([cup(running)], [timed("2027-01-02"), timed("2027-01-18", { id: "m2" })]).shown.map((game) => game.id)).toEqual(["m1"]);
  });

  it("comes back between rounds, and goes when the member is out", () => {
    expect(lines([cup(running)], [played("me")])).toEqual([["2027-01-20", "Summer Cup", "Ends this day. No next game for you yet", undefined]]);
    expect(lines([cup(running)], [played("me"), match()])[0][2]).toBe("Ends this day. Your next game has no time yet");
    expect(lines([cup(running)], [played("other")])).toEqual([]);
    expect(lines([cup(running)], [played("other", "group")])).toHaveLength(1); // may still go through
    expect(lines([cup(running)], [played("other"), match({ play_by: "2027-01-05" })])).toEqual([["2027-01-05", "Summer Cup", "Play your next game by this day", undefined]]);
    // Nothing to say, so no line.
    expect(lines([cup({ start_date: "2026-12-01", end_date: null })])).toEqual([]);
  });

  it("stays while the member is still in another division", () => {
    const lost = { ...played("other"), group_number: 1 }, won = { ...played("me"), id: "m9", group_number: 2 };
    expect(lines([cup(running)], [lost, won])).toHaveLength(1);
    expect(lines([cup({ ...running, divisions: [1, 2] })], [lost])).toHaveLength(1); // the other draw is not made yet
    expect(lines([cup({ ...running, divisions: [1] })], [lost])).toEqual([]);
    expect(lines([cup({ ...running, divisions: [1, 2] })], [lost, { ...lost, id: "m8", group_number: 2 }])).toEqual([]);
  });

  it("knows who is in", () => {
    const me = { club_member_id: "me" }, partner = { club_member_id: "lead" };
    expect(tournamentEntry([{ ...me, registration_status: "registered", status: "paid" }], false, "me")).toBe("in");
    expect(tournamentEntry([{ ...me, status: "invited", confirmed_at: "2026-12-01" }], false, "me")).toBe("in");
    expect(tournamentEntry([{ ...me, status: "pending_eft" }], false, "me")).toBe("pending");
    expect(tournamentEntry([{ ...me, status: "invited" }], true, "me")).toBeNull(); // not answered: At the club asks
    expect(tournamentEntry([{ ...me, status: "cancelled" }], true, "me")).toBe("out");
    expect(tournamentEntry([{ ...partner, status: "paid", partner_confirmed: true }], false, "me")).toBe("in");
    expect(tournamentEntry([{ ...partner, status: "paid", partner_confirmed: false }], false, "me")).toBeNull();
    expect(tournamentEntry([{ ...partner, status: "cancelled" }, { ...me, status: "paid" }], false, "me")).toBe("in");
    expect(tournamentEntry([], true, "me")).toBe("in");
    expect(tournamentEntry([], false, "me")).toBeNull();
  });
});

describe("Accepted, but not finished", () => {
  const invite = (over = {}, champ = {}) => ({ id: "r1", champ_id: "cup", status: "pending_payment", confirmed_at: "2026-12-27", invite_token: null,
    champ: { name: "Summer Cup", start_date: "2027-03-20", entries_locked: false, registration_closes_at: null, ...champ }, ...over });
  it("knows what is still open", () => {
    const todo = (over = {}, champ = {}) => unfinishedEntries([invite(over, champ)]).map((entry) => entry.todo);
    expect(todo()).toEqual(["Entry fee not paid"]);
    expect(todo({ status: "invited" }, { partner_mode: "players", match_type: "doubles" })).toEqual(["Choose your partner"]);
    expect(todo({ status: "invited" }, { partner_mode: "players", match_type: "singles", league_match_types: { "1": "doubles" } })).toEqual(["Choose your partner"]);
    expect(todo({ status: "invited", partner_member_id: "p" }, { partner_mode: "players", match_type: "doubles" })).toEqual([undefined]);
    const both = { partner_mode: "players", match_type: "singles", league_match_types: { "1": "singles", "2": "doubles" } };
    expect([[1], [2], [1, 2]].map((division_choices) => todo({ status: "invited", division_choices }, both)[0])).toEqual([undefined, "Choose your partner", "Choose your partner"]);
    expect(todo({ status: "invited", division_choices: [2], division_partners: { "2": "p" } }, both)).toEqual([undefined]);
    expect(todo({ confirmed_at: null })).toEqual([]); // not answered: the pop-up asks
  });
  it("is said on the line the tournament has already, and never lost without one", () => {
    const entries = unfinishedEntries([invite()]);
    const rows = withUnfinished(list([cup()]).rows, entries, today);
    expect(rows.map((row) => [row.title, row.answer, row.entry?.id])).toEqual([["Summer Cup", "Entry fee not paid", "r1"]]);
    expect(withUnfinished([], entries, today).map((row) => [row.date, row.subtitle, row.answer])).toEqual([["2027-03-20", "Starts this day", "Entry fee not paid"]]);
    expect(withUnfinished([], unfinishedEntries([invite({}, { start_date: "2026-12-01" })]), today)[0]).toMatchObject({ date: today, subtitle: "Has started" });
  });
});
