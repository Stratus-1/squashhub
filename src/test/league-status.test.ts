import { describe, expect, it } from "vitest";
import {
  groupLeagueDifferences,
  isActiveLeaguePlayer,
  leagueDifferencesCsv,
  leagueStatusLine,
  type LeagueStatus,
} from "@/lib/leagues/league-status";

const base: LeagueStatus = { active: false, season: null, teams: [], interest_season: 2027, interested: false };
const team = (over = {}) => ({
  league_id: "l1", team: "Men's 3rd League 2027", reserve: false, association: "NSA", number: "NSF0001", number_needed: true, ...over,
});

describe("active league player rule", () => {
  it("is active only when placed in a team", () => {
    expect(isActiveLeaguePlayer(base)).toBe(false);
    expect(isActiveLeaguePlayer({ ...base, interested: true })).toBe(false);
    expect(isActiveLeaguePlayer({ ...base, teams: [team()] })).toBe(true);
  });

  it("counts reserves as active league players", () => {
    const s = { ...base, teams: [team({ reserve: true })] };
    expect(isActiveLeaguePlayer(s)).toBe(true);
    expect(leagueStatusLine(s)).toBe("League: Men's 3rd League 2027 (reserve) · NSF0001");
  });

  it("is active without a league number and says the number is awaited", () => {
    const s = { ...base, teams: [team({ number: null })] };
    expect(isActiveLeaguePlayer(s)).toBe(true);
    expect(leagueStatusLine(s)).toBe("League: Men's 3rd League 2027 · league number awaited");
  });

  it("shows interest as waiting, never as active", () => {
    expect(leagueStatusLine({ ...base, interested: true })).toBe("League: waiting for your club to place you in a team");
    expect(leagueStatusLine(base)).toBeNull();
  });

  it("never mentions fees or payment", () => {
    for (const s of [base, { ...base, interested: true }, { ...base, teams: [team()] }]) {
      expect(leagueStatusLine(s) ?? "").not.toMatch(/fee|pay/i);
    }
  });
});

describe("league differences list", () => {
  const rows = [
    { club_member_id: "a", member_name: "Ann", member_number: "1", issue: "ticked_no_team" as const, teams: null, league_number: null },
    { club_member_id: "b", member_name: "=Bob", member_number: "2", issue: "team_no_number" as const, teams: "Men's 1st", league_number: null },
  ];
  it("groups by issue and drops empty groups", () => {
    const g = groupLeagueDifferences(rows);
    expect(g.map((x) => x.issue)).toEqual(["team_no_number", "ticked_no_team"]);
  });
  it("escapes download cells", () => {
    expect(leagueDifferencesCsv(rows)).toContain("'=Bob");
  });
});
