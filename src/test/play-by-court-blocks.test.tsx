import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PlayByCourtBlocks } from "@/components/smart-builder/PlayByCourtBlocks";
import { bookableSlots, internalOverlaps } from "@/lib/smart-builder/stage-bookings";
import { refreshedStages } from "@/lib/smart-builder/schedule-refresh";
import { champsSlotStarts, isSlotFreeForMatch } from "@/lib/tournaments/self-schedule";
import { courtSlots } from "@/lib/bookings/court-slots";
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
it("selects whole normal slots and includes the last one without changing the match interval", () => {
  const change = vi.fn(), interval = vi.fn();
  const normalSlots = courtSlots({ booking_slot_minutes: 45, booking_open_time: "18:15", booking_last_slot_time: "20:30" });
  const initial = { ...block, from: "", to: "" };
  const view = render(<PlayByCourtBlocks blocks={[initial]} onChange={change} deadline={stage.deadline} courts={[]} minutes={30} normalMinutes={45} normalSlots={normalSlots} onMinutesChange={interval} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Court block 1 first slot" }), { target: { value: "19:00" } });
  expect(change).toHaveBeenLastCalledWith([{ ...initial, from: "19:00" }]);
  view.rerender(<PlayByCourtBlocks blocks={[{ ...initial, from: "19:00" }]} onChange={change} deadline={stage.deadline} courts={[]} minutes={30} normalMinutes={45} normalSlots={normalSlots} onMinutesChange={interval} />);
  const last = screen.getByRole("combobox", { name: "Court block 1 last slot" });
  expect(Array.from(last.querySelectorAll("option")).map(o => o.textContent)).toEqual(["Choose slot…", "19:00–19:45", "19:45–20:30", "20:30–21:15"]);
  fireEvent.change(last, { target: { value: "21:15" } });
  expect(change).toHaveBeenLastCalledWith([{ ...initial, from: "19:00", to: "21:15" }]);
  expect(interval).not.toHaveBeenCalled(); cleanup();
});
it("retains existing off-grid windows on viewing rather than rescheduling them", () => {
  const change = vi.fn();
  render(<PlayByCourtBlocks blocks={[block]} onChange={change} deadline={stage.deadline} courts={[]} minutes={30} normalMinutes={60} normalSlots={courtSlots({ booking_slot_minutes: 60, booking_open_time: "18:00", booking_last_slot_time: "21:00" })} />);
  expect(screen.getByRole("combobox", { name: "Court block 1 last slot" })).toHaveValue("20:30");
  expect(change).not.toHaveBeenCalled(); cleanup();
});
it("Book now targets its own block and Remove waits for the saved release action", async () => {
  const book = vi.fn().mockResolvedValue("Booked 2 court slots for this block."), remove = vi.fn().mockResolvedValue(undefined), change = vi.fn();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<PlayByCourtBlocks blocks={[block, { ...block, date: "2027-01-14" }]} onChange={change} deadline={stage.deadline} courts={[]} minutes={30} onBook={book} onRemove={remove} />);
  fireEvent.click(screen.getByRole("button", { name: "Book now block 2" }));
  await waitFor(() => expect(book).toHaveBeenCalledWith(1));
  await screen.findByText("Booked 2 court slots for this block.");
  fireEvent.click(screen.getByRole("button", { name: "Remove block 1" }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(0));
  expect(change).not.toHaveBeenCalled(); cleanup(); vi.restoreAllMocks();
});
it("failed release keeps the block available for retry", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const change = vi.fn();
  render(<PlayByCourtBlocks blocks={[block]} onChange={change} deadline={stage.deadline} courts={[]} minutes={30} onRemove={vi.fn().mockRejectedValue(new Error("Could not release reservations"))} bookingDisabled onBook={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Book now block 1" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Remove block 1" }));
  await screen.findByText("Could not release reservations"); expect(change).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Remove block 1" })).toBeEnabled(); cleanup(); vi.restoreAllMocks();
});
it("shows booking progress and its result only beside the selected block", async () => {
  let finish!: (message: string) => void;
  const book = vi.fn(() => new Promise<string>((resolve) => { finish = resolve; }));
  render(<PlayByCourtBlocks blocks={[block, { ...block, date: "2027-01-14" }, { ...block, date: "2027-01-15" }]} onChange={vi.fn()} deadline={stage.deadline} courts={[]} minutes={30} onBook={book} />);
  fireEvent.click(screen.getByRole("button", { name: "Book now block 2" }));
  const selected = within(screen.getByTestId("court-block-2"));
  expect(selected.getByRole("status")).toHaveTextContent("Booking this block only…");
  expect(selected.getByRole("button", { name: "Book now block 2" })).toHaveTextContent("Booking…");
  for (const index of [1, 3]) {
    const other = within(screen.getByTestId(`court-block-${index}`));
    expect(other.queryByRole("status")).not.toBeInTheDocument();
    expect(other.getByRole("button", { name: `Book now block ${index}` })).toHaveTextContent("Book now");
    fireEvent.click(other.getByRole("button", { name: `Book now block ${index}` }));
  }
  expect(book).toHaveBeenCalledExactlyOnceWith(1);
  await act(async () => finish("Booked 4 court slots for this block."));
  expect(selected.getByRole("status")).toHaveTextContent("Booked 4 court slots for this block.");
  expect(within(screen.getByTestId("court-block-1")).queryByRole("status")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Book now block 3" })).toBeEnabled();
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
it("each block shows its own live booking state and why Book now is unavailable", () => {
  const blocks = [block, { ...block, date: "2027-01-14" }, { ...block, date: "2027-01-15" }];
  const view = render(<PlayByCourtBlocks blocks={blocks} onChange={vi.fn()} deadline={stage.deadline} courts={[]} minutes={30} onBook={vi.fn()} status={[{ booked: 5, total: 5 }, { booked: 0, total: 5 }, { booked: 2, total: 5 }]} />);
  expect(screen.getByTestId("court-block-1-state")).toHaveTextContent("Booked — all 5 court slots reserved");
  expect(screen.getByRole("button", { name: "Book now block 1" })).toBeDisabled();
  expect(screen.getByTestId("court-block-2-state")).toHaveTextContent("Not booked yet");
  expect(screen.getByRole("button", { name: "Book now block 2" })).toBeEnabled();
  expect(screen.getByTestId("court-block-3-state")).toHaveTextContent("Partly booked — 2 of 5 court slots reserved");
  expect(screen.getByRole("button", { name: "Book now block 3" })).toBeEnabled();
  // A new, unsaved block is never reported as booked and says what to do first.
  view.rerender(<PlayByCourtBlocks blocks={blocks} onChange={vi.fn()} deadline={stage.deadline} courts={[]} minutes={30} onBook={vi.fn()} bookingDisabled bookingDisabledReason="You have unsaved changes. Press Save & update fixtures, then Book now." status={[{ booked: 5, total: 5 }, null, null]} />);
  expect(screen.getByTestId("court-block-2-state")).toHaveTextContent("Not booked yet");
  expect(screen.getByTestId("court-block-2-state")).toHaveTextContent("You have unsaved changes");
  expect(screen.getByTestId("court-block-1-state")).not.toHaveTextContent("unsaved");
  cleanup();
});
