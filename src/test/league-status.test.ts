import { describe, expect, it } from "vitest";
import {
  associationSeasonPlayerList,
  associationSeasonPlayersCsv,
  groupLeagueDifferences,
  groupLeaguePool,
  isActiveLeaguePlayer,
  leagueDifferencesCsv,
  leagueStatusLine,
  type LeagueStatus,
} from "@/lib/leagues/league-status";

const base: LeagueStatus = { active: false, season: null, teams: [], interest_season: 2027, interested: false, interest_response_season: null, interest_confirmation_due: false };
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

describe("team screen player pool", () => {
  const members = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const flags = [
    { club_member_id: "a", interested: false, played_last_season: true },
    { club_member_id: "b", interested: true, played_last_season: true },
    { club_member_id: "d", interested: true, played_last_season: false },
  ];
  it("groups as Would like to play, Played last season, All other members", () => {
    const g = groupLeaguePool(members, flags);
    expect(g.map((x) => x.title)).toEqual(["Would like to play", "Played last season", "All other members"]);
    expect(g.map((x) => x.members.map((m) => m.id))).toEqual([["b", "d"], ["a"], ["c"]]);
  });
  it("keeps every member available when nothing is known", () => {
    const g = groupLeaguePool(members, []);
    expect(g).toHaveLength(1);
    expect(g[0].members).toHaveLength(4);
  });
});

describe("regional league season player list", () => {
  const row = (over = {}) => ({
    club_id: "c1", club_name: "CSIR", team_id: "t1", team_name: "Men's 7th", level: 7,
    member_id: "m1", player_name: "Ann", league_number: "NSF1", is_reserve: false, ...over,
  });
  it("puts players without a number first and never drops them", () => {
    const list = associationSeasonPlayerList([row(), row({ member_id: "m2", player_name: "Ben", league_number: null })]);
    expect(list.awaited.map((p) => p.player_name)).toEqual(["Ben"]);
    expect(list.numbered.map((p) => p.player_name)).toEqual(["Ann"]);
  });
  it("lists a player once with all his teams, reserves marked", () => {
    const list = associationSeasonPlayerList([row(), row({ team_id: "t2", team_name: "Men's 6th", is_reserve: true })]);
    expect(list.numbered).toHaveLength(1);
    expect(list.numbered[0].teams).toEqual(["Men's 7th", "Men's 6th (reserve)"]);
  });
  it("downloads Number awaited for a missing number", () => {
    expect(associationSeasonPlayersCsv([row({ league_number: null })])).toContain("Number awaited");
  });
});
