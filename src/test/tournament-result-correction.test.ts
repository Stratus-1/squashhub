import { expect, it } from "vitest";
import { savedCorrectionGames, validateCorrectionGames } from "@/lib/tournaments/result-correction";
import { effectiveTournamentSettings, applyPlayoffSettings } from "@/lib/tournaments/effective-settings";

const games = [{ a: 7, b: 5 }, { a: 5, b: 7 }, { a: 7, b: 5 }];
it("hydrates the recorded three game scores rather than replacing them", () => {
  expect(savedCorrectionGames({ game_scores: JSON.stringify({ sets: games }) })).toEqual(games);
});
it("accepts PAR 7 best of three from the category over PAR 11 best of five defaults", () => {
  const rules = effectiveTournamentSettings({ points_per_game: 11, best_of: 5, league_points_per_game: { 1: 7 }, league_best_of: { 1: 3 } }, 1);
  expect(rules.pointsPerGame).toBe(7); expect(rules.bestOf).toBe(3);
  expect(validateCorrectionGames(games, rules)).toBeNull();
});
it("uses independent playoff PAR and match length overrides", () => {
  const t = { league_playoff_points_per_game: { 1: 7 }, league_playoff_match_formats: { 1: "bo3" } };
  expect(validateCorrectionGames(games, applyPlayoffSettings(effectiveTournamentSettings(t, 1), t, 1))).toBeNull();
});
it("rejects incomplete and tied games", () => {
  const rules = effectiveTournamentSettings({ points_per_game: 7, best_of: 3 }, 1);
  expect(validateCorrectionGames([{ a: 7, b: 7 }], rules)).not.toBeNull();
  expect(validateCorrectionGames([{ a: 7, b: 5 }], rules)).not.toBeNull();
});
const bells = effectiveTournamentSettings({ league_scoring_modes: { 3: "time_capped_points" }, league_play_all_games: { 3: true }, league_best_of: { 3: 3 } }, 3);
it("accepts Brett's Bells correction from 37–22 to 39–22 as rally totals", () => {
  expect(savedCorrectionGames({ game_scores: '{"sets":[{"a":37,"b":22}]}' })).toEqual([{ a: 37, b: 22 }]);
  expect(validateCorrectionGames([{ a: 39, b: 22 }], bells)).toBeNull();
});
it("accepts a timed draw without inventing a winner or requiring a PAR target", () => {
  expect(validateCorrectionGames([{ a: 8, b: 8 }], bells)).toBeNull();
});
it("rejects negative and fractional Bells points", () => {
  expect(validateCorrectionGames([{ a: -1, b: 22 }], bells)).not.toBeNull();
  expect(validateCorrectionGames([{ a: 39.5, b: 22 }], bells)).not.toBeNull();
});
it("requires exactly one pair of timed totals, not three PAR games", () => {
  expect(validateCorrectionGames([], bells)).not.toBeNull();
  expect(validateCorrectionGames([{ a: 39, b: 22 }, { a: 10, b: 5 }], bells)).not.toBeNull();
});