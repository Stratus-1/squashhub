import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveScore, LiveScoreLine } from "@/components/LiveScore";

const cells = () => [...document.querySelectorAll(".member-score tbody tr:nth-child(2)")].map((row) => [...row.children].map((c) => c.textContent));
const show = (games: { a: number; b: number }[], now: { a: number; b: number } | null, bestOf = 5) =>
  render(<LiveScore a={{ name: "Ada" }} b={{ name: "Tess" }} games={games} now={now} bestOf={bestOf} />);

describe("the live scoreboard", () => {
  it("has a place for every game, with the one in play after the finished ones", () => {
    show([{ a: 11, b: 7 }, { a: 8, b: 11 }], { a: 3, b: 0 });
    expect(cells()).toEqual([["11", "8", "3", "·Not played", "·Not played", "1"], ["7", "11", "0", "·Not played", "·Not played", "1"]]);
    expect(document.querySelectorAll("td.is-now")).toHaveLength(2);
  });
  it("shows a finished match without a game in play", () => {
    show([{ a: 11, b: 7 }, { a: 11, b: 9 }], null, 3);
    expect(cells()).toEqual([["11", "11", "·Not played", "2"], ["7", "9", "·Not played", "0"]]);
    expect(document.querySelector(".is-now")).toBeNull();
  });
  it("never leaves a game out, also when more were played than the rules say", () => {
    show([1, 2, 3].map(() => ({ a: 15, b: 4 })), { a: 2, b: 2 }, 3);
    expect(cells()[0]).toEqual(["15", "15", "15", "2", "3"]);
  });
  it("shows only the points of a match without games", () => {
    render(<LiveScore a={{ name: "Ada" }} b={{ name: "Tess" }} games={[]} now={{ a: 32, b: 28 }} bestOf={5} points />);
    expect(cells()).toEqual([["32"], ["28"]]);
    expect(document.querySelectorAll("td.is-now")).toHaveLength(2);
  });
  it("marks the winner of a finished match for points, and nobody is in play", () => {
    render(<LiveScore a={{ name: "Ada" }} b={{ name: "Tess" }} games={[{ a: 32, b: 28 }]} now={null} bestOf={5} points />);
    expect(cells()).toEqual([["32"], ["28"]]);
    expect(document.querySelectorAll("td.is-won")).toHaveLength(1);
    expect(document.querySelector(".is-now")).toBeNull();
  });
});

it("says which game is in play, and leaves a gap between the games of another match", () => {
  render(<><LiveScore a={{ name: "Ada" }} b={{ name: "Tess" }} games={[{ a: 11, b: 7 }]} now={{ a: 1, b: 0 }} bestOf={3} />
    <LiveScoreLine a="Pat" b="Kim" games={[{ a: 11, b: 9 }, { a: 9, b: 11 }]} now={null} onOpen={() => {}} /></>);
  expect([...document.querySelectorAll("thead .sr-only")].map((e) => e.textContent)).toEqual(["Game ", ", in play", "Game "]);
  expect(document.querySelector("thead .is-now")?.textContent).toBe("Game 2, in play");
  expect(document.body.textContent).toContain("11-9 · 9-11");
});
