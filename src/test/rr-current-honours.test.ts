import { describe, expect, it } from "vitest";
import { buildRoundRobinView, rrCurrentHonours } from "@/lib/tournaments/round-robin-view";

const pool = (ids: string[], games: [string, string, number, number][], open: [string, string][] = []) => buildRoundRobinView({
  players: ids.map((id) => ({ id, name: id })), seedOrder: ids, pointsScoring: true,
  matches: games.map(([a, b, pa, pb], i) => ({ id: `${a}${b}${i}`, round: i + 1, a, b, winner: pa > pb ? a : b, score: `${pa}-${pb}`, sideAPoints: pa, sideBPoints: pb, status: "completed" } as any))
    .concat(open.map(([a, b]) => ({ id: `open${a}${b}`, round: 9, a, b, winner: null, score: null, status: "scheduled" } as any))),
});

describe("current champion leader / wooden spooner", () => {
  it("stays hidden until two games are finished", () => {
    expect(rrCurrentHonours([pool(["A", "B", "C", "D"], [["A", "B", 40, 17]])])).toBeNull();
  });
  it("picks one leader and one spooner per category across pools", () => {
    const h = rrCurrentHonours([pool(["A", "B"], [["A", "B", 40, 17]]), pool(["C", "D"], [["C", "D", 46, 31]])])!;
    expect(h.leader.name).toBe("C");
    expect(h.spooner.name).toBe("B");
    expect(h.final).toBe(true);
  });
  it("compares only pairs that have played the most games", () => {
    // E has the highest single-game score and F the lowest, but both played one game fewer.
    const h = rrCurrentHonours([pool(["A", "B", "C", "E", "F"], [["A", "B", 30, 20], ["A", "C", 25, 22], ["B", "C", 21, 20], ["E", "F", 60, 5]], [["A", "E"]])])!;
    expect(h.leader.name).toBe("A");
    expect(h.spooner.name).toBe("B");
    expect(h.leader.played).toBe(2);
    expect(h.final).toBe(false);
  });
});
