/**
 * Active league player rule: a member is an active league player for a season
 * exactly when his club placed him in a team or reserves for that season.
 * Nothing here is ticked by hand, and paying a league fee never decides it.
 */
export interface LeagueStatusTeam {
  league_id: string;
  team: string;
  reserve: boolean;
  association: string | null;
  number: string | null;
  number_needed: boolean;
}

export interface LeagueStatus {
  active: boolean;
  season: number | null;
  teams: LeagueStatusTeam[];
  interest_season: number;
  interested: boolean;
  interest_response_season: number | null;
  interest_confirmation_due: boolean;
}

export type LeagueDifferenceIssue = "ticked_no_team" | "team_not_ticked" | "team_no_number";

export interface LeagueDifferenceRow {
  club_member_id: string;
  member_name: string | null;
  member_number: string | null;
  issue: LeagueDifferenceIssue;
  teams: string | null;
  league_number: string | null;
}

export const LEAGUE_DIFFERENCE_LABELS: Record<LeagueDifferenceIssue, { title: string; help: string }> = {
  ticked_no_team: {
    title: "Marked as league player, but in no team",
    help: "Place them in a team or reserves if they are playing this season.",
  },
  team_not_ticked: {
    title: "In a team, but not marked as league player",
    help: "They are playing; the old tick was never set.",
  },
  team_no_number: {
    title: "In a team without a league number",
    help: "They may play; the number is still awaited from the association.",
  },
};

const ISSUE_ORDER: LeagueDifferenceIssue[] = ["team_no_number", "ticked_no_team", "team_not_ticked"];

/** Does the member count as an active league player (team or reserves)? */
export function isActiveLeaguePlayer(status: LeagueStatus | null | undefined): boolean {
  return !!status && status.teams.length > 0;
}

/** One short line for the member's home page; null when there is nothing to say. */
export function leagueStatusLine(status: LeagueStatus | null | undefined): string | null {
  if (!status) return null;
  if (isActiveLeaguePlayer(status)) {
    const teams = status.teams.map((t) => (t.reserve ? `${t.team} (reserve)` : t.team));
    const numbers = Array.from(new Set(status.teams.map((t) => t.number).filter(Boolean))) as string[];
    const awaiting = status.teams.some((t) => t.number_needed && !t.number);
    const tail = numbers.length ? numbers.join(", ") : awaiting ? "league number awaited" : "";
    return `League: ${Array.from(new Set(teams)).join(", ")}${tail ? ` · ${tail}` : ""}`;
  }
  if (status.interested) return "League: waiting for your club to place you in a team";
  return null;
}

export function groupLeagueDifferences(rows: LeagueDifferenceRow[]) {
  return ISSUE_ORDER.map((issue) => ({
    issue,
    ...LEAGUE_DIFFERENCE_LABELS[issue],
    rows: rows.filter((r) => r.issue === issue),
  })).filter((g) => g.rows.length > 0);
}

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function leagueDifferencesCsv(rows: LeagueDifferenceRow[]): string {
  const lines = [["Member", "Member number", "What differs", "Team", "League number"].join(",")];
  for (const g of groupLeagueDifferences(rows)) {
    for (const r of g.rows) {
      lines.push([r.member_name, r.member_number, g.title, r.teams, r.league_number].map(csvCell).join(","));
    }
  }
  return lines.join("\n");
}

export type LeaguePoolGroupKey = "interested" | "last_season" | "others";

export interface LeaguePoolFlags {
  club_member_id: string;
  interested: boolean;
  played_last_season: boolean;
}

export const LEAGUE_POOL_TITLES: Record<LeaguePoolGroupKey, string> = {
  interested: "Would like to play",
  last_season: "Played last season",
  others: "All other members",
};

/**
 * Team screen player pool: three groups in a fixed order, keeping the order
 * the members arrive in (club ladder). Interest wins over last season.
 */
export function groupLeaguePool<T extends { id: string }>(members: T[], flags: LeaguePoolFlags[]) {
  const byId = new Map(flags.map((f) => [f.club_member_id, f]));
  const out: Record<LeaguePoolGroupKey, T[]> = { interested: [], last_season: [], others: [] };
  for (const m of members) {
    const f = byId.get(m.id);
    out[f?.interested ? "interested" : f?.played_last_season ? "last_season" : "others"].push(m);
  }
  return (["interested", "last_season", "others"] as LeaguePoolGroupKey[])
    .map((key) => ({ key, title: LEAGUE_POOL_TITLES[key], members: out[key] }))
    .filter((g) => g.members.length > 0);
}

export interface AssociationSeasonPlayer {
  club_id: string;
  club_name: string;
  team_id: string;
  team_name: string;
  level: number | null;
  member_id: string;
  player_name: string;
  league_number: string | null;
  is_reserve: boolean;
}

/** One line per player; players without a league number first ("Number awaited"). */
export function associationSeasonPlayerList(rows: AssociationSeasonPlayer[]) {
  const byMember = new Map<string, { member_id: string; player_name: string; club_name: string; teams: string[]; league_number: string | null }>();
  for (const r of rows) {
    const cur = byMember.get(r.member_id) ?? { member_id: r.member_id, player_name: r.player_name, club_name: r.club_name, teams: [], league_number: null };
    const team = r.is_reserve ? `${r.team_name} (reserve)` : r.team_name;
    if (!cur.teams.includes(team)) cur.teams.push(team);
    cur.league_number = cur.league_number || r.league_number || null;
    byMember.set(r.member_id, cur);
  }
  const all = Array.from(byMember.values()).sort(
    (a, b) => a.club_name.localeCompare(b.club_name) || a.player_name.localeCompare(b.player_name),
  );
  return { awaited: all.filter((p) => !p.league_number), numbered: all.filter((p) => !!p.league_number) };
}

export function associationSeasonPlayersCsv(rows: AssociationSeasonPlayer[]): string {
  const { awaited, numbered } = associationSeasonPlayerList(rows);
  const lines = [["Club", "Player", "Team", "League number"].join(",")];
  for (const p of [...awaited, ...numbered]) {
    lines.push([p.club_name, p.player_name, p.teams.join("; "), p.league_number || "Number awaited"].map(csvCell).join(","));
  }
  return lines.join("\n");
}
