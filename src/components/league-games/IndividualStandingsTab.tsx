import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Users, RefreshCw } from "lucide-react";
import { rankTint } from "@/lib/rank-tint";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMemberFrame } from "@/lib/member-frame";

type ClubLeague = {
  id: string;
  code: string | null;
  name: string;
  association_id: string | null;
  nsa_team_code: string | null;
};

type Props = {
  clubId: string;
  associationId: string;
  platformAssocId?: string | null;
  clubLeagues: ClubLeague[];
  isDoubles?: boolean;
};

type PlayerRow = {
  player_code: string;
  name: string;
  ladder_position: number | null;
  played: number;
  won: number;
  lost: number;
  gamesWon: number;
  gamesLost: number;
  diff: number;
  team_codes: Set<string>;
  /** Team position (1..5) this row's stats were accumulated at; null for the overall view. */
  position: number | null;
};

const CURRENT_YEAR = new Date().getFullYear();

export function IndividualStandingsTab({ clubId, associationId, platformAssocId, clubLeagues, isDoubles }: Props) {
  const queryClient = useQueryClient();
  const memberPage = useMemberFrame();
  const phone = useIsMobile() && memberPage;
  const [seasonYear, setSeasonYear] = useState<string>(String(CURRENT_YEAR));

  // Resolve platform association id if not supplied
  const { data: resolvedAssocId } = useQuery({
    queryKey: ["league-assoc-platform-id-ind", associationId],
    enabled: !!associationId && !platformAssocId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from("league_associations")
        .select("platform_association_id")
        .eq("id", associationId)
        .maybeSingle();
      return (data?.platform_association_id as string | null) ?? associationId;
    },
  });
  const assocIdToUse = platformAssocId ?? resolvedAssocId ?? associationId;

  const myCodes = useMemo(
    () =>
      Array.from(
        new Set(
          clubLeagues
            .flatMap((l) => [l.code, l.nsa_team_code])
            .filter((c): c is string => !!c)
            .map((c) => c.toUpperCase()),
        ),
      ),
    [clubLeagues],
  );

  // Filter for league selection (by league number: "1", "2", ... or "ALL")
  const [selectedLeagueNum, setSelectedLeagueNum] = useState<string>("ALL");
  // "position" (default): compare players/pairs who played the same team position;
  // "overall": one accumulated list across all positions.
  const [viewMode, setViewMode] = useState<"position" | "overall">("position");
  // Doubles: show only the official (original) pairs by default; reserve combos hidden.
  const [originalOnly, setOriginalOnly] = useState<boolean>(true);

  const { data: officialPairs = [] } = useQuery({
    queryKey: ["individual-standings-pairs", clubId],
    enabled: !!clubId && !!isDoubles,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("league_team_pairs")
        .select("player_one_member_id, player_two_member_id, effective_from, effective_to, is_active")
        .eq("club_id", clubId);
      if (error) throw error;
      return (data || []) as Array<{
        player_one_member_id: string | null;
        player_two_member_id: string | null;
        effective_from: string | null;
        effective_to: string | null;
        is_active: boolean | null;
      }>;
    },
  });

  // Only filter when the club has official pairs set up: with none, every rubber
  // would be dropped and played matches would look unrecorded.
  const hasOfficialPairs = officialPairs.length > 0;
  const filterOriginalPairs = !!isDoubles && originalOnly && hasOfficialPairs;

  // Fetch club members (for name + ladder + member-number → player-code mapping)
  const { data: members = [] } = useQuery({
    queryKey: ["individual-standings-members", clubId],
    enabled: !!clubId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_members")
        .select("id, name, club_member_number, ladder_position")
        .eq("club_id", clubId);
      if (error) throw error;
      return (data || []) as Array<{
        id: string;
        name: string | null;
        club_member_number: string | null;
        ladder_position: number | null;
      }>;
    },
  });

  // Strip " round N" / " week N" suffix to get tier name, then extract ordinal: "1st League round 1" → "1"
  const parseLeagueNumFromRoundName = (name: string | null | undefined): string | null => {
    if (!name) return null;
    const stripped = name.replace(/\s+(round|week|wk|rd)\s*\d+\s*$/i, "").trim();
    const m = stripped.match(/(\d+)\s*(?:st|nd|rd|th)?\s*league/i);
    return m ? m[1] : null;
  };

  // Fetch fixtures + per-rubber results for our team codes for the season.
  // Also derives a team_code → league number map from league_rounds so we can
  // filter by "League 1", "League 2", etc. (groups Men/Ladies/Mixed of same rank).
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["individual-standings", assocIdToUse, associationId, seasonYear, myCodes.join(","), selectedLeagueNum, filterOriginalPairs, officialPairs.length, members.length],
    enabled: !!assocIdToUse && myCodes.length > 0,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const yearStart = `${seasonYear}-01-01`;
      const yearEnd = `${seasonYear}-12-31`;

      // 1. Rounds → roundId → leagueNum
      const { data: rounds } = await supabase
        .from("league_rounds")
        .select("id, name")
        .eq("association_id", associationId)
        .gte("round_date", yearStart)
        .lte("round_date", yearEnd);
      const roundToLeagueNum = new Map<string, string>();
      (rounds || []).forEach((r: any) => {
        const n = parseLeagueNumFromRoundName(r.name);
        if (n) roundToLeagueNum.set(r.id, n);
      });

      // 2. Fixtures (include round_id so we can map → leagueNum)
      const { data: fixtures, error: fxErr } = await supabase
        .from("platform_league_fixtures")
        .select("id, fixture_date, home_team_code, away_team_code, round_id")
        .eq("association_id", assocIdToUse!)
        .gte("fixture_date", yearStart)
        .lte("fixture_date", yearEnd);
      if (fxErr) throw fxErr;

      const ours = (fixtures || []).filter((f: any) => {
        const h = (f.home_team_code || "").toUpperCase();
        const a = (f.away_team_code || "").toUpperCase();
        return myCodes.includes(h) || myCodes.includes(a);
      });

      // Derive code→leagueNum from ours fixtures (whichever team plays in a numbered round
      // belongs to that league). Also collect distinct leagueNums for the dropdown.
      const codeToLeagueNum = new Map<string, string>();
      const leagueNumsSet = new Set<string>();
      ours.forEach((f: any) => {
        const num = f.round_id ? roundToLeagueNum.get(f.round_id) : null;
        if (!num) return;
        leagueNumsSet.add(num);
        const h = (f.home_team_code || "").toUpperCase();
        const a = (f.away_team_code || "").toUpperCase();
        if (h) codeToLeagueNum.set(h, num);
        if (a) codeToLeagueNum.set(a, num);
      });

      const fixtureIds = ours.map((f: any) => f.id);
      if (fixtureIds.length === 0) {
        return { rows: [] as PlayerRow[], leagueNums: [] as string[] };
      }

      // 3. Rubbers (page in 500s to avoid URL length limits)
      const chunks: string[][] = [];
      for (let i = 0; i < fixtureIds.length; i += 500) chunks.push(fixtureIds.slice(i, i + 500));
      const rubbers: any[] = [];
      for (const ids of chunks) {
        const { data: rs, error: rErr } = await supabase
          .from("league_match_results")
          .select(
            "fixture_id, position, home_player_code, home_player_name, away_player_code, away_player_name, home_games_won, away_games_won, winner, is_forfeit",
          )
          .in("fixture_id", ids);
        if (rErr) throw rErr;
        rubbers.push(...(rs || []));
      }

      const fxById = new Map<string, { home: string; away: string; date: string }>();
      ours.forEach((f: any) => {
        fxById.set(f.id, {
          home: (f.home_team_code || "").toUpperCase(),
          away: (f.away_team_code || "").toUpperCase(),
          date: String(f.fixture_date || "").slice(0, 10),
        });
      });

      // Official pair check: member ids resolved from codes or names.
      const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
      const idByCode = new Map<string, string>();
      const idByName = new Map<string, string>();
      members.forEach((m) => {
        if (m.club_member_number) idByCode.set(m.club_member_number.toUpperCase(), m.id);
        if (m.name) idByName.set(norm(m.name), m.id);
      });
      const isOfficialPair = (code: string | null, name: string | null, date: string) => {
        const codes = (code || "").split(/\s*[&/,]\s*/).map((c) => c.trim().toUpperCase()).filter(Boolean);
        const names = (name || "").split(/\s*&\s*/).map(norm).filter(Boolean);
        const ids = new Set<string>();
        codes.forEach((c) => idByCode.get(c) && ids.add(idByCode.get(c)!));
        names.forEach((n) => idByName.get(n) && ids.add(idByName.get(n)!));
        if (ids.size < 2) return false;
        return officialPairs.some((p) => {
          if (!p.player_one_member_id || !p.player_two_member_id) return false;
          if (!ids.has(p.player_one_member_id) || !ids.has(p.player_two_member_id)) return false;
          if (p.effective_from && date && date < p.effective_from.slice(0, 10)) return false;
          if (p.effective_to && date && date >= p.effective_to.slice(0, 10)) return false;
          return true;
        });
      };
      const filterOriginal = filterOriginalPairs;

      const agg = new Map<string, PlayerRow>();
      for (const r of rubbers) {
        if (!r.winner) continue;
        const fx = fxById.get(r.fixture_id);
        if (!fx) continue;

        const homeOurs = myCodes.includes(fx.home);
        const awayOurs = myCodes.includes(fx.away);
        const pos = typeof r.position === "number" ? r.position : parseInt(String(r.position ?? ""), 10);
        const position = Number.isFinite(pos) ? pos : null;

        const pushPlayer = (
          code: string | null,
          name: string | null,
          teamCode: string,
          ownGames: number,
          oppGames: number,
          won: boolean,
        ) => {
          // Doubles (and older singles rows) may only carry names: fall back to
          // a normalised name key so every finished rubber counts. Pairs are
          // keyed order-independently ("A & B" == "B & A").
          const nameKey = (name || "")
            .split(/\s*&\s*/)
            .map((n) => n.trim().toLowerCase())
            .filter(Boolean)
            .sort()
            .join(" & ");
          if (!code && !nameKey) return;
          if (filterOriginal && !isOfficialPair(code, name, fx.date)) return;
          if (selectedLeagueNum !== "ALL" && codeToLeagueNum.get(teamCode) !== selectedLeagueNum) return;
          const baseKey = code ? code.toUpperCase() : `NAME:${nameKey}`;
          // Key by player + position so per-position stats never mix; position
          // null (legacy rows) folds into position 0 ("Unspecified").
          const key = `${baseKey}@P${position ?? 0}`;
          const existing = agg.get(key);
          const member = members.find(
            (m) => (m.club_member_number || "").toUpperCase() === baseKey,
          );
          const row: PlayerRow = existing || {
            player_code: baseKey,
            name: member?.name || name || baseKey,
            ladder_position: member?.ladder_position ?? null,
            played: 0,
            won: 0,
            lost: 0,
            gamesWon: 0,
            gamesLost: 0,
            diff: 0,
            team_codes: new Set<string>(),
            position,
          };
          row.played += 1;
          if (won) row.won += 1;
          else row.lost += 1;
          row.gamesWon += ownGames;
          row.gamesLost += oppGames;
          row.diff = row.gamesWon - row.gamesLost;
          row.team_codes.add(teamCode);
          agg.set(key, row);
        };

        if (homeOurs) {
          pushPlayer(
            r.home_player_code,
            r.home_player_name,
            fx.home,
            r.home_games_won ?? 0,
            r.away_games_won ?? 0,
            r.winner === "home",
          );
        }
        if (awayOurs) {
          pushPlayer(
            r.away_player_code,
            r.away_player_name,
            fx.away,
            r.away_games_won ?? 0,
            r.home_games_won ?? 0,
            r.winner === "away",
          );
        }
      }

      const byPositionRows = Array.from(agg.values());
      const sortRows = (list: PlayerRow[]) =>
        list.sort((a, b) => {
          if (b.diff !== a.diff) return b.diff - a.diff;
          const la = a.ladder_position ?? Number.POSITIVE_INFINITY;
          const lb = b.ladder_position ?? Number.POSITIVE_INFINITY;
          if (la !== lb) return la - lb;
          return a.name.localeCompare(b.name);
        });
      sortRows(byPositionRows);

      // Overall: merge each player's per-position rows into one accumulated row.
      const overallAgg = new Map<string, PlayerRow>();
      for (const r of byPositionRows) {
        const ex = overallAgg.get(r.player_code);
        if (ex) {
          ex.played += r.played;
          ex.won += r.won;
          ex.lost += r.lost;
          ex.gamesWon += r.gamesWon;
          ex.gamesLost += r.gamesLost;
          ex.diff = ex.gamesWon - ex.gamesLost;
          r.team_codes.forEach((tc) => ex.team_codes.add(tc));
        } else {
          overallAgg.set(r.player_code, { ...r, position: null, team_codes: new Set(r.team_codes) });
        }
      }
      const overallRows = sortRows(Array.from(overallAgg.values()));

      const leagueNums = Array.from(leagueNumsSet).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      return { rows: overallRows, byPositionRows, leagueNums };
    },
  });

  // Realtime refresh when results change
  useEffect(() => {
    if (!assocIdToUse) return;
    const ch = supabase
      .channel(`individual-standings:${assocIdToUse}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "league_match_results" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["individual-standings", assocIdToUse] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [assocIdToUse, queryClient]);

  // League options derived from the fetched fixtures (rounds tell us which
  // teams play in each "Nth League") so the dropdown stays accurate even
  // when teams have custom names like "Cobras" or "Fungi".
  const rows = data?.rows ?? [];
  const byPositionRows = data?.byPositionRows ?? [];
  const leagueNums = data?.leagueNums ?? [];
  // Group per-position rows under their position number (0 = unspecified).
  const positionGroups = useMemo(() => {
    const map = new Map<number, PlayerRow[]>();
    for (const r of byPositionRows) {
      const p = r.position ?? 0;
      const list = map.get(p) || [];
      list.push(r);
      map.set(p, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [byPositionRows]);
  const leagueOptions = useMemo(
    () => leagueNums.map((num) => ({ num, label: `League ${num}` })),
    [leagueNums],
  );

  // If the currently selected league disappears (e.g. season change), reset.
  useEffect(() => {
    if (selectedLeagueNum !== "ALL" && leagueNums.length > 0 && !leagueNums.includes(selectedLeagueNum)) {
      setSelectedLeagueNum("ALL");
    }
  }, [leagueNums, selectedLeagueNum]);


  return (
    <div className="space-y-4">
      <div className={phone ? "member-player-filters" : "flex flex-wrap items-center gap-2"}>
        <Select value={viewMode} onValueChange={(v) => setViewMode(v as "position" | "overall")}>
          <SelectTrigger className="h-8 w-[180px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="position">By position</SelectItem>
            <SelectItem value="overall">Overall (all positions)</SelectItem>
          </SelectContent>
        </Select>

        <Select value={selectedLeagueNum} onValueChange={setSelectedLeagueNum}>
          <SelectTrigger className="h-8 w-[220px] text-xs">
            <SelectValue placeholder="All leagues" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All leagues</SelectItem>
            {leagueOptions.map((o) => (
              <SelectItem key={o.num} value={o.num}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={seasonYear} onValueChange={setSeasonYear}>
          <SelectTrigger className="h-8 w-[110px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[String(CURRENT_YEAR), String(CURRENT_YEAR - 1), String(CURRENT_YEAR - 2)].map((y) => (
              <SelectItem key={y} value={y}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isDoubles && hasOfficialPairs && (
          <Select value={originalOnly ? "original" : "all"} onValueChange={(v) => setOriginalOnly(v === "original")}>
            <SelectTrigger className="h-8 w-[200px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="original">Original pairs only</SelectItem>
              <SelectItem value="all">All pairs (incl. reserves)</SelectItem>
            </SelectContent>
          </Select>
        )}

        <Button
          size="sm"
          variant="ghost"
          className="h-8 gap-1 text-xs"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>

        <span className="text-[11px] text-muted-foreground ml-auto">
          {phone
            ? "P played, W won, L lost. Sorted by games won minus games lost (+/−); ladder rank breaks ties."
            : "Sorted by net game contribution · ladder rank breaks ties"}
        </span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <Card className="p-8 text-center">
          <Users className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground text-sm">
            No {isDoubles ? "pair" : "player"} results recorded yet for {seasonYear}.
          </p>
          {filterOriginalPairs && (
            <Button size="sm" variant="outline" className="mt-3 h-8 text-xs" onClick={() => setOriginalOnly(false)}>
              Show all pairs (incl. reserves)
            </Button>
          )}
        </Card>
      ) : viewMode === "position" ? (
        <div className="space-y-4">
          {positionGroups.map(([pos, list]) => (
            <Card key={pos} className="overflow-x-auto">
              <div className="px-3 pt-3 pb-1 text-xs font-semibold">
                {pos > 0 ? `Position ${pos}` : "Position not recorded"}
                <span className="ml-2 font-normal text-muted-foreground">
                  {list.length} {isDoubles ? "pairs" : "players"}
                </span>
              </div>
              {renderTable(list)}
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-x-auto">{renderTable(rows)}</Card>
      )}
    </div>
  );

  // A second of two who won every match is not bad news: on member pages only the +/− has a colour.
  function tint(rank: number, total: number) { return memberPage ? undefined : rankTint(rank, total); }

  function renderTable(list: PlayerRow[]) {
    if (phone) return (
      <table className="member-player-table">
        <thead>
          <tr><th>#</th><th>{isDoubles ? "Pair" : "Player"}</th><th>P</th><th>W</th><th>L</th><th>Games</th><th>+/−</th></tr>
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={`${r.player_code}@${r.position ?? 0}`} style={tint(i, list.length)}>
              <td>{i + 1}</td>
              <td>
                <b>{r.name}</b>
                <small>{[!r.player_code.startsWith("NAME:") && r.player_code, ...r.team_codes, r.ladder_position && `ladder ${r.ladder_position}`].filter(Boolean).join(" · ")}</small>
              </td>
              <td>{r.played}</td>
              <td>{r.won}</td>
              <td>{r.lost}</td>
              <td>{r.gamesWon}–{r.gamesLost}</td>
              <td className={r.diff > 0 ? "text-primary" : r.diff < 0 ? "text-destructive" : undefined}><b>{r.diff > 0 ? `+${r.diff}` : r.diff < 0 ? `−${-r.diff}` : 0}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    );
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8 text-center">#</TableHead>
            <TableHead>{isDoubles ? "Pair" : "Player"}</TableHead>
            <TableHead className="text-center w-14" title="Matches (rubbers) played">P</TableHead>
            <TableHead className="text-center w-14" title="Matches won">W</TableHead>
            <TableHead className="text-center w-14" title="Matches lost">L</TableHead>
            <TableHead className="text-center w-16" title="Total games (sets) won">GW</TableHead>
            <TableHead className="text-center w-16" title="Total games (sets) lost">GL</TableHead>
            <TableHead className="text-center w-20 font-bold" title="Net contribution: games won − games lost">
              +/−
            </TableHead>
            <TableHead className="text-center w-14 text-[10px]" title="Club ladder position">
              Ladder
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((r, i) => (
            <TableRow key={`${r.player_code}@${r.position ?? 0}`} style={tint(i, list.length)}>
              <TableCell className="text-center text-xs text-muted-foreground">{i + 1}</TableCell>
              <TableCell className="text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{r.name}</span>
                  {!r.player_code.startsWith("NAME:") && (
                    <span className="font-mono text-[10px] text-muted-foreground">{r.player_code}</span>
                  )}
                  {r.team_codes.size > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {Array.from(r.team_codes).map((tc) => (
                        <Badge key={tc} variant="outline" className="text-[9px] px-1 py-0">
                          {tc}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-center text-xs">{r.played}</TableCell>
              <TableCell className="text-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                {r.won}
              </TableCell>
              <TableCell className="text-center text-xs text-rose-600 dark:text-rose-400">
                {r.lost}
              </TableCell>
              <TableCell className="text-center text-xs">{r.gamesWon}</TableCell>
              <TableCell className="text-center text-xs">{r.gamesLost}</TableCell>
              <TableCell
                className={`text-center font-bold ${
                  r.diff > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : r.diff < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground"
                }`}
              >
                {r.diff > 0 ? `+${r.diff}` : r.diff}
              </TableCell>
              <TableCell className="text-center text-[11px] text-muted-foreground">
                {r.ladder_position ?? "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
}
