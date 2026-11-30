import { describe, expect, it } from "vitest";
import { buildRatingProposal, gamesFromScore, looksLikeWalkover, type ProposalMatch } from "./rating-proposal";

const match = (id: string, a: string, b: string, ga: number, gb: number, extra: Partial<ProposalMatch> = {}): ProposalMatch => ({
  source: "club_champs_matches", sourceId: id, category: "tournament", playerA: a, playerB: b, gamesA: ga, gamesB: gb, date: "2026-09-10", event: "Champs", ...extra,
});
const ladder = [{ id: "p1", name: "One" }, { id: "p2", name: "Two" }, { id: "p3", name: "Three" }];

describe("gamesFromScore", () => {
  it("counts games from game scores and reads a plain games score", () => {
    expect(gamesFromScore("11-7, 8-11, 8-11, 9-11")).toEqual({ a: 1, b: 3 });
    expect(gamesFromScore("11-1, 11-5, 11-5")).toEqual({ a: 3, b: 0 });
    expect(gamesFromScore("3-1")).toEqual({ a: 3, b: 1 });
    expect(gamesFromScore("")).toBeNull();
    expect(gamesFromScore("w/o")).toBeNull();
  });
});

describe("buildRatingProposal", () => {
  it("starts from the ladder order at 1000 down to 600 and changes nothing without results", () => {
    const p = buildRatingProposal(ladder, []);
    expect(p.rows.map((r) => r.startRating)).toEqual([1000, 800, 600]);
    expect(p.rows.map((r) => r.proposedRank)).toEqual([1, 2, 3]);
    expect(p.rows.every((r) => r.change === 0)).toBe(true);
  });
  it("applies results in order, counts a mirrored copy once and skips players not on the ladder", () => {
    const p = buildRatingProposal(ladder, [
      match("m1", "p3", "p2", 3, 0),
      match("copy", "p3", "p2", 3, 0, { source: "matches", originSource: "club_champs_matches", originId: "m1" }),
      match("m2", "p1", "guest", 3, 1),
    ]);
    expect(p.counted).toBe(1);
    expect(p.skipped).toEqual({ already_processed: 1, unrated_player: 1 });
    const three = p.rows.find((r) => r.id === "p3")!;
    const two = p.rows.find((r) => r.id === "p2")!;
    expect(three.change).toBeGreaterThan(0);
    expect(two.change).toBe(-three.change);
    expect(three.games).toBe(1);
    expect(three.won).toBe(1);
    expect(p.rows.find((r) => r.id === "p1")!.change).toBe(0);
  });
  it("lets rating decide rank, keeping ladder order for equal ratings", () => {
    const close = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    const p = buildRatingProposal(close, [match("m1", "b", "a", 3, 0)], { top: 800, bottom: 799 });
    expect(p.rows.find((r) => r.id === "b")!.proposedRank).toBe(1);
    expect(p.rows.find((r) => r.id === "a")!.proposedRank).toBe(2);
  });
  it("never changes a rating for a forfeit, walkover or withdrawal", () => {
    const p = buildRatingProposal(ladder, [match("m1", "p3", "p1", 3, 0, { forfeit: true })]);
    expect(p.counted).toBe(0);
    expect(p.skipped).toEqual({ forfeit: 1 });
    expect(p.rows.every((r) => r.change === 0 && r.games === 0)).toBe(true);
  });
});

describe("looksLikeWalkover", () => {
  it("spots results recorded without play", () => {
    expect(looksLikeWalkover("No show (A w/o)")).toBe(true);
    expect(looksLikeWalkover("11-0, 11-0, 11-0")).toBe(true);
    expect(looksLikeWalkover("0-11, 0-11, 0-11")).toBe(true);
  });
  it("keeps played games, including ones saved as games only", () => {
    expect(looksLikeWalkover("11-7, 11-0, 11-5")).toBe(false);
    expect(looksLikeWalkover("0-11, 11-0, 11-0, 11-0")).toBe(false);
    expect(looksLikeWalkover("3-0")).toBe(false);
  });
});
