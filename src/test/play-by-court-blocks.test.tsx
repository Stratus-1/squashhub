import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PlayByCourtBlocks } from "@/components/smart-builder/PlayByCourtBlocks";
import { bookableSlots, internalOverlaps } from "@/lib/smart-builder/stage-bookings";
import { refreshedStages } from "@/lib/smart-builder/schedule-refresh";
import { champsSlotStarts, isSlotFreeForMatch } from "@/lib/tournaments/self-schedule";
const block = { date: "2027-01-12", from: "18:00", to: "20:30", courtIds: ["13"] };
const stage = { id: "r1", unit: "Mens A", name: "Round 1", mode: "play_by", deadline: "2027-01-16", date: "", from: "", to: "", courtIds: [], courtBlocks: [block], courtBlockMinutes: 30 };
it("court blocks are optional, not a change to the play-by mode", () => {
  const onChange = vi.fn();
  render(<PlayByCourtBlocks deadline={stage.deadline} courts={[]} minutes={30} onChange={onChange} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Reserve courts for players" }));
  expect(onChange).toHaveBeenCalledWith([{ date: "", from: "", to: "", courtIds: [] }]);
  cleanup();
});
it("offers the saved normal slot alongside a 40-minute independent interval", () => {
  const change = vi.fn();
  render(<PlayByCourtBlocks blocks={[block]} onChange={vi.fn()} deadline={stage.deadline} courts={[]} minutes={45} normalMinutes={45} onMinutesChange={change} />);
  expect(screen.getByRole("option", { name: "Normal court slot — 45 minutes" })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Court block booking interval" }), { target: { value: "40" } });
  expect(change).toHaveBeenCalledWith(40);
  cleanup();
});
it("40-minute blocks ignore a club's normal hourly grid, retaining the unbookable remainder", () => {
  const slots = bookableSlots("p", [{ ...stage, courtBlockMinutes: 40 }]);
  expect(slots.map((s) => [s.start,s.end])).toEqual([["18:00:00","18:40:00"],["18:40:00","19:20:00"],["19:20:00","20:00:00"],["20:00:00","20:30:00"]]);
  expect(slots.every((s) => s.externalId.endsWith(":40"))).toBe(true);
});
it("different evenings can use independent intervals without changing earlier blocks", () => {
  const slots = bookableSlots("p", [stage, { ...stage, id: "r2", deadline: "2027-01-23", courtBlockMinutes: 40, courtBlocks: [{ ...block, date: "2027-01-19" }] }]);
  expect(slots.filter((s) => s.date === block.date).every((s) => s.externalId.endsWith(":30"))).toBe(true);
  expect(slots.filter((s) => s.date === "2027-01-19").every((s) => s.externalId.endsWith(":40"))).toBe(true);
});
it("shared category blocks reserve each court once without timing the draw", () => {
  const stages = refreshedStages([stage, { ...stage, id: "b", unit: "Mens B", courtBlocks: [{ ...block, from: "19:00" }] }]);
  expect(stages.every((s) => s.mode === "play_by" && !s.date && !s.from)).toBe(true);
  const slots = bookableSlots("p", stages);
  expect(slots).toHaveLength(5);
  expect(new Set(slots.map((s) => s.externalId)).size).toBe(5);
  expect(internalOverlaps(slots)).toEqual([]);
  expect(slots.map((s) => s.start)).toEqual(["18:00:00", "18:30:00", "19:00:00", "19:30:00", "20:00:00"]);
});
it("only valid blocks on or before the play-by deadline are reserved", () => {
  expect(bookableSlots("p", [{ ...stage, courtBlocks: [{ ...block, date: "2027-01-17" }] }])).toEqual([]);
  expect(bookableSlots("p", [{ ...stage, courtBlocks: [{ ...block, to: "17:00" }] }])).toEqual([]);
  expect(bookableSlots("p", [{ ...stage, mode: "later" }])).toEqual([]);
});
it("booking one match leaves the rest of the evening available to tournament players", () => {
  const slots = bookableSlots("p", [stage]);
  const holds = slots.slice(1).map((s) => ({ id: s.externalId, court_id: 13, start_time: s.start, end_time: s.end, status: "active", external_booker_name: "Club Championships — CSIR" }));
  expect(champsSlotStarts(holds, 30).get(13)).toEqual(["18:30", "19:00", "19:30", "20:00"]);
  const booked = { id: "booked", court_id: 13, start_time: "18:00:00", end_time: "18:30:00", status: "active", club_member_id: "a", opponent_member_id: "b" };
  const match = { id: "next", player_a_member_id: "c", player_b_member_id: "d" };
  expect(isSlotFreeForMatch("18:30", 30, 13, match, [...holds, booked])).toBe(true);
  expect(isSlotFreeForMatch("18:00", 30, 13, match, [...holds, booked])).toBe(false);
});