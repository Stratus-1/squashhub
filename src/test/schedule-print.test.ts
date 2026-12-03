import { describe, expect, it } from "vitest";
import { filterPrintableSchedule, printableDoublesMatch } from "@/components/tournaments/SchedulePrintDialog";

const games = [
  { id: "other", champ_id: "champs", scheduled_date: "2026-12-02", scheduled_time: "18:00", court: { name: "Court 1" } },
  { id: "later", champ_id: "no-frills", scheduled_date: "2026-12-03", scheduled_time: "18:00", court: { name: "Court 1" } },
  { id: "court2", champ_id: "no-frills", scheduled_date: "2026-12-02", scheduled_time: "18:00", court: { name: "Court 2" } },
  { id: "tonight", champ_id: "no-frills", scheduled_date: "2026-12-02", scheduled_time: "18:00", court: { name: "Court 1" } },
  { id: "unplaced", champ_id: "no-frills", scheduled_date: null, court: null },
];

describe("print schedule selections", () => {
  it("keeps doubles partners when the tournament has a legacy singles match type", () => {
    expect(printableDoublesMatch({ partner_a_member_id: "partner-a", partner_b_member_id: "partner-b" }, "singles")).toBe(true);
    expect(printableDoublesMatch({}, "singles")).toBe(false);
  });
  it("Court 1 for No Frills never includes Club Champs fixtures", () => {
    expect(filterPrintableSchedule(games, "no-frills", "all", "Court 1").map((m) => m.id)).toEqual(["tonight", "later"]);
  });
  it("ticking several days keeps only those days; no ticks means every day", () => {
    const more = [...games, { id: "sat", champ_id: "no-frills", scheduled_date: "2026-12-05", scheduled_time: "09:00", court: { name: "Court 1" } }];
    expect(filterPrintableSchedule(more, "no-frills", ["2026-12-03", "2026-12-05"], "all").map((m) => m.id)).toEqual(["later", "sat"]);
    expect(filterPrintableSchedule(more, "no-frills", [], "Court 1").map((m) => m.id)).toEqual(["tonight", "later", "sat"]);
  });
  it("prints only the requested date, tournament and court", () => {
    expect(filterPrintableSchedule(games, "no-frills", "2026-12-02", "Court 1").map((m) => m.id)).toEqual(["tonight"]);
  });
  it("all courts keeps both courts on the selected date", () => {
    expect(filterPrintableSchedule(games, "no-frills", "2026-12-02", "all").map((m) => m.id)).toEqual(["tonight", "court2"]);
  });
  it("all tournaments is an explicit selection and does not change source rows", () => {
    expect(filterPrintableSchedule(games, "all", "2026-12-02", "Court 1").map((m) => m.id)).toEqual(["other", "tonight"]);
    expect(games[0].id).toBe("other");
  });
});