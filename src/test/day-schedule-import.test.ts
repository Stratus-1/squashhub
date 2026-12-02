import { describe, expect, it } from "vitest";
import { matchingScheduleGames, parseScheduleSheet, previewScheduleImport, scheduleTime, importCourtId, type ImportGame, type ScheduleRow } from "@/lib/tournaments/day-schedule-import";
import { daySlots } from "@/lib/tournaments/daily-schedule";
import * as XLSX from "xlsx";

const names = new Map([["a", "Brett Cousins"], ["b", "Freddy Smith"], ["c", "Duane Rossouw"], ["d", "Neill Barnard"]]);
const categories = new Map([[1, "Mens · Doubles"]]);
const game: ImportGame = { id: "fixture-1", status: "scheduled", group_number: 1, pool_number: 1, player_a_member_id: "a", partner_a_member_id: "b", player_b_member_id: "c", partner_b_member_id: "d" };
const row: ScheduleRow = { row: 3, time: "18:00", court: "Court 1", sideA: "Freddy & Brett", sideB: "Duane & Neill", category: "Mens", pool: "A", fixtureId: "", date: "" };
const slots = daySlots({ date: "2026-12-03", courtIds: [27, 28], windows: [{ from: "18:00", to: "19:15" }] }, 25);

describe("day schedule spreadsheet import", () => {
  it("preserves ISO dates in CSV instead of converting them into Excel serial numbers", () => {
    const workbook = XLSX.read("Fixture ID,Date,Time,Court\nfixture-1,2026-12-04,18:45,Court 4", { type: "string", raw: true, cellDates: true });
    const cells = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
    expect(parseScheduleSheet(cells).rows[0]).toMatchObject({ date: "2026-12-04", time: "18:45", court: "Court 4" });
  });
  it("reads No Frills court blocks and Excel fractional times without inventing empty fixtures", () => {
    const parsed = parseScheduleSheet([["", "THURSDAY"], ["", "COURT 1 - Brett", "", "", "", "COURET 4 - Wynand"], [.75, "MA 5", "2v7", "Brett & Freddy", "Duane & Neill", "", "", "", ""], [.767361111111, "XA 4", "5v6", "Brett & Kelsey", "Freddy & Berni"]]);
    expect(parsed.errors).toEqual([]); expect(parsed.weekday).toBe(4);
    expect(parsed.rows).toHaveLength(2); expect(parsed.rows[0]).toMatchObject({ time: "18:00", court: "Court 1", category: "Mens", pool: "A" }); expect(parsed.rows[1].time).toBe("18:25");
  });
  it("reads row-per-fixture tables using stable fixture IDs and dates", () => {
    const parsed = parseScheduleSheet([["Fixture ID", "Date", "Time", "Court"], ["fixture-1", "2026-12-03", "18h00", "Court 1"]]);
    expect(parsed.rows[0]).toMatchObject({ fixtureId: "fixture-1", date: "2026-12-03", time: "18:00" });
    expect(matchingScheduleGames(parsed.rows[0], [game], names, categories).map((g) => g.id)).toEqual(["fixture-1"]);
  });
  it("matches both partners in either order, within category and pool only", () => {
    expect(matchingScheduleGames(row, [game, { ...game, id: "mixed", group_number: 2 }], names, categories).map((g) => g.id)).toEqual(["fixture-1"]);
    expect(matchingScheduleGames({ ...row, pool: "B" }, [game], names, categories)).toEqual([]);
  });
  it("never guesses aliases or silently chooses a repeated pairing", () => {
    expect(matchingScheduleGames({ ...row, sideB: "Duane & Neil" }, [game], names, categories)).toEqual([]);
    expect(matchingScheduleGames(row, [game, { ...game, id: "repeat" }], names, categories)).toHaveLength(2);
  });
  it("resolves court names, never treating a sheet court number as a database ID", () => {
    expect(importCourtId("Court 1", new Map([[27, "Court 1"]]))).toBe(27);
    expect(importCourtId("Court 4", new Map([[27, "Court 1"]]))).toBeNull();
  });
  it("rejects duplicate fixtures and occupied courts without displacing omitted games", () => {
    const other = { ...game, id: "other", player_a_member_id: "x", partner_a_member_id: "y", player_b_member_id: "z", partner_b_member_id: "w", scheduled_date: slots[0].date, scheduled_time: "18:00", court_id: 27 };
    expect(previewScheduleImport([{ id: game.id, slot: slots[0] }], [game, other], slots, 25).errors).toContain("18:00: court already occupied by another fixture.");
    expect(previewScheduleImport([{ id: game.id, slot: slots[0] }, { id: game.id, slot: slots[1] }], [game], slots, 25).errors).toContain("The same fixture appears more than once.");
  });
  it("rejects cross-category player clashes and partially overlapping games", () => {
    const other = { ...game, id: "mixed", group_number: 2, scheduled_date: slots[0].date, scheduled_time: "18:10", court_id: 28 };
    expect(previewScheduleImport([{ id: game.id, slot: slots[0] }], [game, other], slots, 25).errors).toContain("18:00: a player is already playing in this time slot.");
  });
  it("preserves played games and rejects targets outside the selected day", () => {
    expect(previewScheduleImport([{ id: game.id, slot: slots[0] }], [{ ...game, status: "completed" }], slots, 25).errors).toContain("Played or started games cannot be moved.");
    expect(previewScheduleImport([{ id: game.id, slot: { ...slots[0], date: "2026-12-04" } }], [game], slots, 25).errors).toContain("18:00: outside the selected day's court slots.");
  });
  it("allows an atomic relocation and captures original slots for stale-checking and undo", () => {
    const first = { ...game, scheduled_date: "2026-12-04", scheduled_time: "17:30:00", court_id: 27 };
    const other = { ...game, id: "other", player_a_member_id: "x", partner_a_member_id: "y", player_b_member_id: "z", partner_b_member_id: "w", scheduled_date: slots[0].date, scheduled_time: "18:00", court_id: 27 };
    const result = previewScheduleImport([{ id: first.id, slot: slots[0] }, { id: other.id, slot: slots[1] }], [first, other], slots, 25);
    expect(result.errors).toEqual([]); expect(result.changes).toHaveLength(2);
    expect(result.changes[0]).toEqual({ id: "fixture-1", date: "2026-12-03", time: "18:00", courtId: 27, expected: { date: "2026-12-04", time: "17:30", courtId: 27 } });
    expect(first.scheduled_date).toBe("2026-12-04");
  });
  it("makes reimporting an identical schedule a no-op, including unchanged completed games", () => {
    expect(previewScheduleImport([{ id: game.id, slot: slots[0] }], [{ ...game, status: "completed", scheduled_date: slots[0].date, scheduled_time: "18:00", court_id: 27 }], slots, 25)).toEqual({ changes: [], errors: [] });
  });
  it("rejects unreadable sheets and invalid times", () => {
    expect(parseScheduleSheet([["random", "data"]]).errors).toHaveLength(1);
    expect(scheduleTime("25:10")).toBe(""); expect(scheduleTime("18:80")).toBe("");
  });
});