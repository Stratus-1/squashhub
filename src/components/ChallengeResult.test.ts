import { describe, expect, it } from "vitest";
import { challengeResult } from "./ChallengeResult";

const challenge = { challenger_member_id: "sam", opponent_member_id: "alex", challenger_id: "u1", opponent_id: "u2", challenger_name: "Sam", opponent_name: "Alex" } as any;
const match = { score: "1-3", confirmed: true, player_a_member_id: "sam", winner_member_id: "alex", winner_id: "u2" };

describe("the result of a challenge", () => {
  it("puts the winner first, also when the score was saved from the other side", () => {
    const game_scores = JSON.stringify({ sets: [{ a: 11, b: 8 }, { a: 5, b: 11 }, { a: 9, b: 11 }, { a: 7, b: 11 }] });
    expect(challengeResult(challenge, { ...match, game_scores })).toEqual({ winner: "Alex", loser: "Sam", score: "3–1", games: [[8, 11], [11, 5], [11, 9], [11, 7]] });
  });
  it("goes by login for an old match, and shows no points that were never saved", () => {
    expect(challengeResult(challenge, { score: "3-0", confirmed: true, player_a: "u1", winner_id: "u1", winner_member_id: null, game_scores: "not json" })).toEqual({ winner: "Sam", loser: "Alex", score: "3–0", games: [] });
  });
});
