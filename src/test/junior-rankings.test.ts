import { describe, expect, it } from "vitest";
import { buildJuniorRankings, rankingWorkspaceSource } from "@/lib/juniors/rankings";
import type { SquadRow } from "@/lib/juniors/squads";

const row = (id: string, name: string, gender: any, age: any, playing = true): SquadRow => ({
  member_id: id, club_id: "c", club_name: "Club", name, age: null, auto_gender_group: gender, auto_age_group: age,
  age_source: null, gender_group: gender, age_group: age, moved: false, junior_player: playing, junior_source: null, has_person: true,
});
const rating = (id: string, r: number | null) => ({ member_id: id, rating: r, rating_confidence: null, matches_all_time: null, fetched_at: null });

describe("junior district rankings", () => {
  it("routes Limpopo's junior workspace to district ratings, never the NSA snapshot", () => {
    expect(rankingWorkspaceSource({ found: true, org_id: "limpopo" }, false, false)).toBe("junior");
    expect(rankingWorkspaceSource({ found: false }, false, false)).toBe("senior");
  });

  it("blocks shared rankings until the workspace scope is safely resolved", () => {
    expect(rankingWorkspaceSource(undefined, true, false)).toBe("pending");
    expect(rankingWorkspaceSource(undefined, false, true)).toBe("blocked");
    expect(rankingWorkspaceSource({ found: true }, false, false)).toBe("blocked");
  });

  it("excludes Uitsig ratings not present in the server-scoped Limpopo junior roster", () => {
    const { groups } = buildJuniorRankings(
      [row("limpopo-junior", "Local junior", "boys", "U15")],
      [rating("limpopo-junior", 800), rating("uitsig-member", 1000)],
    );
    expect(groups[0].ranked.map(r => [r.row.member_id, r.position])).toEqual([["limpopo-junior", 1]]);
  });

  it("ranks each boys/girls age group separately by SportyHQ rating, highest first", () => {
    const { groups } = buildJuniorRankings(
      [row("a", "Ann", "girls", "U13"), row("b", "Ben", "boys", "U13"), row("c", "Cy", "boys", "U13"), row("d", "Dee", "girls", "U13")],
      [rating("a", 2.1), rating("b", 3.0), rating("c", 3.4), rating("d", 2.6)],
    );
    expect(groups.map(g => `${g.gender}:${g.age}`)).toEqual(["boys:U13", "girls:U13"]);
    expect(groups[0].ranked.map(r => [r.position, r.row.name])).toEqual([[1, "Cy"], [2, "Ben"]]);
    expect(groups[1].ranked.map(r => [r.position, r.row.name])).toEqual([[1, "Dee"], [2, "Ann"]]);
  });

  it("gives equal ratings the same position", () => {
    const { groups } = buildJuniorRankings(
      [row("a", "Ann", "girls", "U15"), row("b", "Bea", "girls", "U15"), row("c", "Cat", "girls", "U15")],
      [rating("a", 3), rating("b", 3), rating("c", 2)],
    );
    expect(groups[0].ranked.map(r => r.position)).toEqual([1, 1, 3]);
  });

  it("never gives a position to a junior without a rating, group, or who is not playing", () => {
    const { groups, unplaced } = buildJuniorRankings(
      [row("a", "Ann", "girls", "U11"), row("b", "Bo", null, "U11"), row("c", "Cy", "boys", null), row("d", "Out", "girls", "U11", false)],
      [rating("a", null), rating("b", 4), rating("c", 4), rating("d", 4)],
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].ranked).toEqual([]);
    expect(groups[0].unrated.map(r => r.name)).toEqual(["Ann"]);
    expect(unplaced.map(r => r.name)).toEqual(["Bo", "Cy"]);
  });
});
