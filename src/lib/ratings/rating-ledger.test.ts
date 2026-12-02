import { describe, expect, it } from "vitest";
import { correctResult, countsForRatings, DEFAULT_RATING_SETTINGS, emptyLedger, initialSharedRating, matchKey, processResult, reverseResult, type RatedMatch } from "./rating-ledger";
import { seedPreview, withStandardRatingSeed } from "./seed-preview";

const base: RatedMatch = { source: "club_champs_matches", sourceId: "m1", category: "tournament", playerA: "p1", playerB: "p2", gamesA: 3, gamesB: 0 };
const start = () => emptyLedger({ p1: 800, p2: 800, p3: 700 });

describe("draft rating result processing", () => {
  it("always saves the standard 1000–600 seed range instead of club-specific endpoints", () => {
    expect(withStandardRatingSeed({ rating_top: 2000, rating_bottom: 1800, rating_enabled: true }))
      .toEqual({ rating_top: 1000, rating_bottom: 600, rating_enabled: true });
  });
  it("processing the same match twice changes nothing the second time", () => {
    const first = processResult(start(), base);
    expect(first.outcome).toBe("applied");
    expect(first.state.ratings).toMatchObject({ p1: 802.5, p2: 797.5 });
    const again = processResult(first.state, base);
    expect(again.outcome).toBe("already_processed");
    expect(again.state).toBe(first.state);
  });

  it("a copy of a result recorded elsewhere is not counted twice", () => {
    const first = processResult(start(), base);
    const copy: RatedMatch = { ...base, source: "matches", sourceId: "x9", originSource: "club_champs_matches", originId: "m1" };
    expect(matchKey(copy)).toBe(matchKey(base));
    expect(processResult(first.state, copy).outcome).toBe("already_processed");
  });

  it("club switches and the per-event choice decide what counts", () => {
    const off = { categories: { ...DEFAULT_RATING_SETTINGS.categories, tournament: false } };
    expect(processResult(start(), base, off).outcome).toBe("category_off");
    expect(countsForRatings({ category: "tournament", affectsRatings: true }, off)).toBe(true);
    expect(processResult(start(), { ...base, affectsRatings: true }, off).outcome).toBe("applied");
    expect(processResult(start(), { ...base, affectsRatings: false }).outcome).toBe("event_excluded");
  });

  it("skips unrated players and unsupported scores without changing anything", () => {
    const s = start();
    expect(processResult(s, { ...base, playerB: "nobody" })).toEqual({ state: s, outcome: "unrated_player" });
    expect(processResult(s, { ...base, gamesA: 2, gamesB: 1 }).outcome).toBe("unsupported_score");
  });

  it("a reversal restores both ratings and keeps the history", () => {
    const applied = processResult(start(), base).state;
    const later = processResult(applied, { ...base, sourceId: "m2", playerB: "p3" }).state;
    const rev = reverseResult(later, matchKey(base));
    expect(rev.outcome).toBe("reversed");
    expect(rev.state.ratings.p2).toBe(800);
    expect(rev.state.ratings.p1).toBe(Math.round((later.ratings.p1 - 2.5) * 100) / 100);
    expect(rev.state.lines.slice(0, later.lines.length)).toEqual(later.lines); // earlier lines untouched
    expect(reverseResult(rev.state, matchKey(base)).outcome).toBe("nothing_to_reverse");
  });

  it("a correction reverses the old score and rates the new one once", () => {
    const applied = processResult(start(), base).state;
    const fixed = correctResult(applied, { ...base, gamesA: 2, gamesB: 3 });
    expect(fixed.outcome).toBe("applied");
    expect(fixed.state.matches[matchKey(base)]).toEqual({ revision: 2, status: "applied" });
    expect(fixed.state.ratings.p1).toBeLessThan(800);
    expect(fixed.state.ratings.p2).toBeGreaterThan(800);
    expect(fixed.state.lines).toHaveLength(6);
  });

  it("an established shared rating is never reseeded by another club", () => {
    expect(initialSharedRating(873.4, 1000)).toEqual({ rating: 873.4, reseeded: false });
    expect(initialSharedRating(null, 640)).toEqual({ rating: 640, reseeded: true });
  });

  it("seeds a ladder from 1000 down to 600 and keeps established ratings", () => {
    const rows = seedPreview([{ id: "a", name: "A" }, { id: "b", name: "B", establishedRating: 910 }, { id: "c", name: "C" }, { id: "d", name: "D" }, { id: "e", name: "E" }]);
    expect(rows.map((r) => r.seedRating)).toEqual([1000, 900, 800, 700, 600]);
    expect(rows[1]).toMatchObject({ startRating: 910, keepsExisting: true });
    expect(rows[4]).toMatchObject({ startRating: 600, keepsExisting: false });
  });
});
