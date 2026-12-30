import { describe, expect, it } from "vitest";
import { applyRoundHints, parsePairHints, partSizes, planHintRound, readRoundHints, type SwissRoundHints } from "@/lib/tournaments/swiss-round-hints";
import { buildProposedSwissGrid, buildSwissProgression } from "@/lib/tournaments/swiss-progression-view";

const plan = (n: number, round: number, hints: SwissRoundHints, total = 3) => planHintRound(n, round, hints, total)!;
const covered = (p: { pairs: Array<[number, number]>; byes: number[] }) => [...p.pairs.flat(), ...p.byes].sort((a, b) => a - b);
const all = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("Swiss round hints", () => {
  it("reads the organiser's wording", () => {
    expect(parsePairHints("1 vs 11 and 12 v 22").pairs).toEqual([[1, 11], [12, 22]]);
    expect(parsePairHints("1-5, 6 – 12").pairs).toEqual([[1, 5], [6, 12]]);
    expect(parsePairHints("one v two").issues).toHaveLength(1);
  });
  it("1 v 22 means top plays bottom across the field", () => {
    const p = plan(22, 1, { 1: { kind: "pairs", pairs: [[1, 22]] } });
    expect(p.issues).toEqual([]);
    expect(p.pairs.slice(0, 3)).toEqual([[1, 22], [2, 21], [3, 20]]);
    expect(covered(p)).toEqual(all(22));
  });
  it("1 v 11 with 20 players pairs everyone ten places apart", () => {
    const p = plan(20, 2, { 2: { kind: "pairs", pairs: [[1, 11]] } });
    expect(p.pairs).toContainEqual([10, 20]);
    expect(p.pairs.every(([a, b]) => b - a === 10)).toBe(true);
    expect(covered(p)).toEqual(all(20));
  });
  it("1 v 11 and 12 v 22 keeps each example in its own part and pairs the two left over", () => {
    const p = plan(22, 1, { 1: { kind: "pairs", pairs: [[1, 11], [12, 22]] } });
    expect(p.issues).toEqual([]);
    expect(p.pairs).toContainEqual([5, 7]);
    expect(p.pairs).toContainEqual([6, 17]);
    expect(covered(p)).toEqual(all(22));
    expect(p.pairs.filter(([a, b]) => a <= 11 && b > 11)).toEqual([[6, 17]]);
  });
  it("1 v 5 and 6 v 12 covers twelve players once each", () => {
    const p = plan(12, 2, { 2: { kind: "pairs", pairs: [[1, 5], [6, 12]] } });
    expect(covered(p)).toEqual(all(12));
    expect(p.pairs).toContainEqual([3, 9]);
  });
  it("refuses examples it cannot read as a whole round instead of guessing", () => {
    expect(plan(20, 1, { 1: { kind: "pairs", pairs: [[1, 25]] } }).issues.length).toBeGreaterThan(0);
    expect(plan(20, 1, { 1: { kind: "pairs", pairs: [[1, 12], [10, 20]] } }).issues.length).toBeGreaterThan(0);
    expect(plan(20, 1, { 1: { kind: "pairs", pairs: [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]] } }).issues.length).toBeGreaterThan(0);
    expect(plan(20, 1, { 1: { kind: "pairs", pairs: [[1, 5], [5, 9]] } }).issues.length).toBeGreaterThan(0);
  });
  it("20 players in 4 parts are four groups of five that never mix or repeat over three rounds", () => {
    expect(partSizes(20, 4)).toEqual([5, 5, 5, 5]);
    const hints: SwissRoundHints = { 1: { kind: "groups", parts: 4 }, 2: { kind: "groups", parts: 4 }, 3: { kind: "groups", parts: 4 } };
    const seen = new Set<string>();
    for (const r of [1, 2, 3]) {
      const p = plan(20, r, hints);
      expect(p.issues).toEqual([]);
      expect(p.fixedFrom).toBe(1);
      expect(covered(p)).toEqual(all(20));
      expect(p.byes).toHaveLength(4);
      for (const [a, b] of p.pairs) {
        expect(Math.ceil(a / 5)).toBe(Math.ceil(b / 5));
        expect(seen.has(`${a}-${b}`)).toBe(false);
        seen.add(`${a}-${b}`);
      }
    }
    expect(plan(20, 1, hints).notes.join(" ")).toMatch(/not enough for everyone in a part to meet \(that needs 5\)/);
  });
  it("uneven parts give the extra players to the top parts", () => {
    expect(partSizes(22, 4)).toEqual([6, 6, 5, 5]);
    expect(plan(6, 1, { 1: { kind: "groups", parts: 4 } }).issues.length).toBeGreaterThan(0);
  });
  it("parts formed in a later round are fixed from the standings before it", () => {
    const hints: SwissRoundHints = { 2: { kind: "groups", parts: 2 }, 3: { kind: "groups", parts: 2 } };
    expect(plan(8, 3, hints).fixedFrom).toBe(2);
    expect(plan(8, 3, hints).notes[0]).toMatch(/after Round 1/);
  });
  it("drops unknown saved shapes", () => {
    expect(readRoundHints({ 1: { kind: "pairs", pairs: [[1, 8], "x"] }, 2: { kind: "nope" }, x: 1 })).toEqual({ 1: { kind: "pairs", pairs: [[1, 8]] } });
  });
});

describe("hinted preview", () => {
  const ids = all(20).map((i) => `p${i}`);
  const names = Object.fromEntries(ids.map((id, i) => [id, `Player ${i + 1}`]));
  const model = buildSwissProgression({ seedOrder: ids, names, totalRounds: 3, matches: [] });
  const standard = buildProposedSwissGrid(model, { previewFinals: true }).rounds;
  it("changes only the hinted round and keeps three rounds", () => {
    const out = applyRoundHints(model, standard, { 2: { kind: "pairs", pairs: [[1, 11]] } });
    expect(out.map((r) => r.round)).toEqual([1, 2, 3]);
    expect(out[0]).toBe(standard[0]);
    expect(out[2]).toBe(standard[2]);
    expect(out[1].blocks.map((b) => b.rows.map((r) => r.pos))).toContainEqual([10, 20]);
    expect(out[1].blocks.every((b) => b.rows.every((r) => r.id === null))).toBe(true);
    expect(out[1].created).toBe(false);
  });
  it("shows names where the seeding already decides who plays", () => {
    const out = applyRoundHints(model, standard, { 1: { kind: "groups", parts: 4 }, 2: { kind: "groups", parts: 4 } });
    expect(out[1].blocks.flatMap((b) => b.rows.map((r) => r.name))).toContain("Player 1");
    expect(out[0].blocks.filter((b) => b.rows[1].name === "Bye")).toHaveLength(4);
  });
  it("an unusable hint leaves the standard round in place", () => {
    expect(applyRoundHints(model, standard, { 1: { kind: "pairs", pairs: [[1, 40]] } })[0]).toBe(standard[0]);
  });
  it("is ignored once any game of the category exists", () => {
    const live = buildSwissProgression({ seedOrder: ids, names, totalRounds: 3, matches: [{ id: "m1", round: 1, a: "p1", b: "p20", winner: null, status: "scheduled" }] });
    const grid = buildProposedSwissGrid(live, { previewFinals: true }).rounds;
    expect(applyRoundHints(live, grid, { 2: { kind: "groups", parts: 4 } })).toBe(grid);
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { SwissProgressionPilotView } from "@/components/tournaments/SwissProgressionPilotView";

describe("Round hints on the progression page", () => {
  afterEach(cleanup);
  const ids = all(20).map((i) => `p${i}`);
  const names = Object.fromEntries(ids.map((id, i) => [id, `Player ${i + 1}`]));
  const model = buildSwissProgression({ seedOrder: ids, names, totalRounds: 3, matches: [] });
  it("is offered to organisers only", () => {
    render(<SwissProgressionPilotView title="Mens A" model={model} positionalPreview hideCalendar />);
    expect(screen.queryByTestId("swiss-round-hints")).toBeNull();
  });
  it("is not offered once the category has games", () => {
    const live = buildSwissProgression({ seedOrder: ids, names, totalRounds: 3, matches: [{ id: "m1", round: 1, a: "p1", b: "p20", winner: null, status: "scheduled" }] });
    render(<SwissProgressionPilotView title="Mens A" model={live} positionalPreview hideCalendar onSaveRoundHints={async () => {}} />);
    expect(screen.queryByTestId("swiss-round-hints")).toBeNull();
  });
  it("previews a hint at once and saves only on Save hints", async () => {
    const onSave = vi.fn(async () => {});
    render(<SwissProgressionPilotView title="Mens A" model={model} positionalPreview hideCalendar onSaveRoundHints={onSave} />);
    fireEvent.change(screen.getByLabelText("Round 2"), { target: { value: "pairs" } });
    fireEvent.change(screen.getByLabelText("Round 2 example pairings"), { target: { value: "1 v 11" } });
    expect(screen.getByTestId("round-hint-result-2").textContent).toContain("10 v 20");
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Round 3"), { target: { value: "pairs" } });
    fireEvent.change(screen.getByLabelText("Round 3 example pairings"), { target: { value: "1 v 99" } });
    expect((screen.getByRole("button", { name: "Save hints" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Round 3"), { target: { value: "standard" } });
    fireEvent.click(screen.getByRole("button", { name: "Save hints" }));
    expect(onSave).toHaveBeenCalledWith({ 2: { kind: "pairs", pairs: [[1, 11]] } });
    expect(screen.getAllByTestId(/^swiss-round-\d$/).length).toBe(3);
  });
});
