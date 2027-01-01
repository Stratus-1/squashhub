import { useMemberFrame } from "@/lib/member-frame";
import { PageHeader } from "@/components/PageHeader";
import { BackToDashboard } from "@/components/BackToDashboard";
import { SEO } from "@/components/SEO";
import { LadderPlayerCard, type LadderPlayer, type LeagueChip } from "@/components/LadderPlayerCard";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Loader2, Swords, X, Layers, ArrowUp, ArrowDown, List, Triangle, Star } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberContext } from "@/contexts/MemberContext";
import { useLadder, useCreateChallenge, useSquashTotals, useHeadToHead } from "@/hooks/use-data";
import { useMyClub, useMyClubMember } from "@/hooks/use-club";
import { useSportyHqRatings } from "@/hooks/use-sportyhq-ratings";
import { useAssociationNumbers } from "@/hooks/use-association-numbers";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { format, addDays } from "date-fns";
import { isCourtAvailable } from "@/lib/court-availability";
import { toast } from "sonner";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { BarChart3 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { useClubRatings } from "@/hooks/use-ladder-activity";
import { RatingScopeHint, RatingScopeNote } from "@/components/RatingScopeHint";
import { isProvisional } from "@/lib/ladder/active-ladder";
import { filterRatingRows, sortRatingRows } from "@/lib/ladder/rating-list";
import { splitLadderPlayers } from "@/lib/ladder/ladder-order";
import { DEFAULT_LADDER_CONFIG, describeLadderRule, evaluateChallenge, pyramidRowFor } from "@/lib/ladder/eligibility";
import { resolveChallengeTarget } from "@/lib/ladder/challenge-navigation";
import { PyramidLadder, type PyramidEntry } from "@/components/ladder/PyramidLadder";
import { useRankingMovement, rankDelta } from "@/hooks/use-ranking-movement";
import { RankingLedgerDialog } from "@/components/club-admin/RankingLedgerDialog";
import { History } from "lucide-react";
import { clubRatingDisplay } from "@/lib/ladder/club-rating-display";
import { ClubRatingBadge } from "@/components/ladder/ClubRatingBadge";


type ClubRatingRow = {
  id: string;
  name: string;
  rating: number;
  ratedResults: number;
  seededFromLadder?: boolean;
  ladderPosition: number | null;
  gender?: string | null;
};

function RankingTabs({
  pyramidContent,
  rpBoard,
  onPlayerClick,
  clubId,
  showPoints = true,
  clubRatingRows = [],
  provisionalThreshold = 3,
  splitByGender = false,
}: {
  pyramidContent: ReactNode;
  rpBoard: Array<{ id: string; name: string; ranking_points: number; ladder_position: number | null; avatar_url: string | null }>;
  onPlayerClick: (memberId: string) => void;
  clubId?: string | null;
  showPoints?: boolean;
  clubRatingRows?: ClubRatingRow[];
  provisionalThreshold?: number;
  splitByGender?: boolean;
}) {
  const { data: movement } = useRankingMovement(clubId);
  const [ledgerFor, setLedgerFor] = useState<{ id: string; name: string } | null>(null);

  const withMovement = useMemo(
    () =>
      rpBoard.map((m, i) => {
        const prev = movement?.byMember.get(m.id);
        return { ...m, rank: i + 1, delta: rankDelta(i + 1, prev?.previousRank ?? null) };
      }),
    [rpBoard, movement],
  );

  const mostImproved = useMemo(
    () =>
      withMovement
        .filter((m) => (m.delta ?? 0) > 0)
        .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))
        .slice(0, 3),
    [withMovement],
  );

  const [ratingSearch, setRatingSearch] = useState("");
  const [ratingGroup, setRatingGroup] = useState<"men" | "ladies">("men");
  const groupOf = (g?: string | null) => ((g || "").toLowerCase().startsWith("l") || (g || "").toLowerCase().startsWith("f") ? "ladies" : (g || "").toLowerCase().startsWith("m") ? "men" : "unknown");
  const ratedList = useMemo(
    () =>
      sortRatingRows(
        filterRatingRows(splitByGender ? clubRatingRows.filter((r) => groupOf(r.gender) === ratingGroup) : clubRatingRows, {
          search: ratingSearch,
          threshold: provisionalThreshold,
          searchMax: 300,
        }),
      ),
    [clubRatingRows, ratingSearch, provisionalThreshold, splitByGender, ratingGroup],
  );


  const sinceLabel = movement?.periodStart
    ? format(new Date(movement.periodStart), "MMM yyyy")
    : null;

  return (
    <div className="px-4 mt-3 mb-4">
      <Tabs defaultValue="pyramid" className="w-full">
        <TabsList className="mb-3">
          <TabsTrigger value="pyramid">Pyramid Ladder</TabsTrigger>
          {clubRatingRows.length > 0 && (
            <TabsTrigger value="ratings" className="gap-1.5">
              <Star className="w-3.5 h-3.5" /> Ratings
            </TabsTrigger>
          )}
          {showPoints && (
            <TabsTrigger value="points" className="gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" /> Points
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="pyramid">{pyramidContent}</TabsContent>

        {clubRatingRows.length > 0 && (
          <TabsContent value="ratings">
            <Card className="overflow-hidden">
              <div className="px-3 py-2 border-b bg-muted/30 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold">SquashHub Club Ratings</p>
                    <RatingScopeNote />
                  </div>
                  <RatingScopeHint />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Your club's rating, highest first. A question mark is provisional until {provisionalThreshold} results.
                </p>
                {splitByGender && (
                  <div className="flex gap-2">
                    {(["men", "ladies"] as const).map((g) => (
                      <button key={g} type="button" onClick={() => setRatingGroup(g)}
                        className={`rounded-md border px-3 py-1 text-xs font-medium ${ratingGroup === g ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>
                        {g === "men" ? "Men" : "Ladies"} ({clubRatingRows.filter((r) => groupOf(r.gender) === g).length})
                      </button>
                    ))}
                  </div>
                )}
                <Input
                  value={ratingSearch}
                  onChange={(e) => setRatingSearch(e.target.value)}
                  placeholder="Search player…"
                  className="h-8 text-xs"
                />
              </div>
              <div className="divide-y">
                {ratedList.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-8">No player matches the search.</p>
                ) : (
                  ratedList.map((r, i) => (
                    <button
                      key={r.id}
                      onClick={() => onPlayerClick(r.id)}
                      className="w-full flex items-center gap-3 px-3 py-2 hover:bg-muted/40 transition-colors text-left"
                    >
                      <span className="w-6 text-center text-xs font-mono text-muted-foreground">{i + 1}</span>
                      <span className="flex-1 text-sm font-medium truncate">{r.name}</span>
                      {r.ladderPosition != null && (
                        <span className="text-[10px] text-muted-foreground">Ladder #{r.ladderPosition}</span>
                      )}
                      <span className="text-[10px] text-muted-foreground tabular-nums w-14 text-right">
                        {r.ratedResults} {r.ratedResults === 1 ? "game" : "games"}
                      </span>
                      <span className="font-mono text-sm tabular-nums w-14 text-right font-semibold text-primary">
                        {Math.round(r.rating)}
                        {isProvisional(r.ratedResults, provisionalThreshold, r.seededFromLadder) ? "?" : ""}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </Card>
          </TabsContent>
        )}

        {showPoints && (
        <TabsContent value="points">
          {mostImproved.length > 0 && (
            <Card className="mb-3 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Most improved{sinceLabel ? ` since ${sinceLabel}` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {mostImproved.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onPlayerClick(m.id)}
                    className="flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-xs hover:bg-muted"
                  >
                    <span className="font-medium truncate max-w-[9rem]">{m.name}</span>
                    <span className="flex items-center gap-0.5 text-emerald-600 font-mono">
                      <ArrowUp className="w-3 h-3" />
                      {m.delta}
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          )}
          <Card className="overflow-hidden">
            <div className="px-3 py-2 border-b bg-muted/30">
              <p className="text-[11px] text-muted-foreground">
                Points are earned from challenges, league rubbers and championship matches, and applied after admin approval. Underdog wins earn bigger bonuses.
              </p>
            </div>
            <div className="divide-y">
              {withMovement.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No ranking-points data yet.</p>
              ) : (
                withMovement.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onPlayerClick(m.id)}
                    className="w-full flex items-center gap-3 px-3 py-2 hover:bg-muted/40 transition-colors text-left"
                  >
                    <span className="w-6 text-center text-xs font-mono text-muted-foreground">{m.rank}</span>
                    <span className="w-8 text-[10px] font-mono">
                      {m.delta == null || m.delta === 0 ? (
                        <span className="text-muted-foreground">–</span>
                      ) : m.delta > 0 ? (
                        <span className="text-emerald-600 inline-flex items-center gap-0.5">
                          <ArrowUp className="w-3 h-3" />
                          {m.delta}
                        </span>
                      ) : (
                        <span className="text-destructive inline-flex items-center gap-0.5">
                          <ArrowDown className="w-3 h-3" />
                          {Math.abs(m.delta)}
                        </span>
                      )}
                    </span>
                    <span className="flex-1 text-sm font-medium truncate">{m.name}</span>
                    {m.ladder_position != null && (
                      <span className="text-[10px] text-muted-foreground">Ladder #{m.ladder_position}</span>
                    )}
                    <span className="font-mono text-sm tabular-nums w-16 text-right">
                      {Number(m.ranking_points ?? 0).toFixed(2)}
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Where ${m.name}'s points came from`}
                      title="Where these points came from"
                      className="p-1 rounded hover:bg-muted text-muted-foreground"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLedgerFor({ id: m.id, name: m.name });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          setLedgerFor({ id: m.id, name: m.name });
                        }
                      }}
                    >
                      <History className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))
              )}
            </div>
          </Card>
        </TabsContent>
        )}
      </Tabs>

      {clubId && (
        <RankingLedgerDialog
          open={!!ledgerFor}
          onOpenChange={(v) => !v && setLedgerFor(null)}
          clubId={clubId}
          memberId={ledgerFor?.id ?? null}
          memberName={ledgerFor?.name}
        />
      )}
    </div>
  );
}


// Inline opponent stats for the challenge dialog
function OpponentStatsInline({ memberId, myMemberId }: { memberId: string; myMemberId: string }) {
  const { data: stats, isLoading } = useSquashTotals(null, { memberId });
  const { data: h2h } = useHeadToHead(null, 20, { memberId: myMemberId });
  const h2hRecord = useMemo(() => h2h?.find((r) => r.opponent_id === memberId) || null, [h2h, memberId]);

  if (isLoading) return <p className="text-[11px] text-muted-foreground">Loading stats…</p>;
  if (!stats) return null;

  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
        <BarChart3 className="w-3 h-3" /> Match Stats
      </p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-base font-bold text-foreground">{stats.wins}</p>
          <p className="text-[10px] text-muted-foreground">Wins</p>
        </div>
        <div>
          <p className="text-base font-bold text-foreground">{stats.losses}</p>
          <p className="text-[10px] text-muted-foreground">Losses</p>
        </div>
        <div>
          <p className="text-base font-bold text-primary">{stats.win_rate}%</p>
          <p className="text-[10px] text-muted-foreground">Win Rate</p>
        </div>
      </div>
      {h2hRecord && (
        <p className="text-[11px] text-muted-foreground border-t pt-1">
          Head-to-head: <span className="text-primary font-medium">{h2hRecord.wins}W</span>–<span className="text-destructive font-medium">{h2hRecord.losses}L</span>
        </p>
      )}
    </div>
  );
}

export default function Ladder() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { activeMember } = useMemberContext();
  const { data: clubData } = useMyClub();
  const { data: myClubMember, isLoading: memberLoading } = useMyClubMember();
  const clubId = clubData?.club?.id;
  const { data: ladderRows, isLoading } = useLadder(clubId);
  const { data: activeLadderConfig } = useLadderConfig(clubId);
  const ratingOn = !!activeLadderConfig?.rating_enabled;
  const { data: clubRatings } = useClubRatings(clubId, ratingOn);
  const { ranked: players, unranked: unrankedPlayers } = useMemo(
    () => splitLadderPlayers(ladderRows || []),
    [ladderRows],
  );
  const queryClient = useQueryClient();
  const createChallenge = useCreateChallenge();

  // Ranking-points system (parallel leaderboard, opt-in per club)
  const { data: ladderClubSettings, isLoading: isLadderSettingsLoading } = useQuery({
    queryKey: ["ladder-club-settings", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clubs")
        .select("ranking_points_enabled, mixed_ladder_enabled")
        .eq("id", clubId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  // One club rating: where the new rating is on, the old points list and "N points" labels are not shown (data kept).
  const rpEnabled = !!ladderClubSettings?.ranking_points_enabled && !ratingOn;
  const mixedLadderEnabled = !!ladderClubSettings?.mixed_ladder_enabled;
  const { data: rpBoard = [] } = useQuery({
    queryKey: ["ladder-rp-board", clubId],
    enabled: !!clubId && rpEnabled,
    queryFn: async () => {
      const { data } = await supabase
        .from("club_members")
        .select("id, name, ranking_points, ladder_position, avatar_url")
        .eq("club_id", clubId!)
        .neq("role", "visitor")
        .neq("status", "resigned")
        // Ranking points are for true members on the club ladder only —
        // visitors and league-only guests never appear on the leaderboard.
        .not("ladder_position", "is", null)
        .order("ranking_points", { ascending: false })
        .limit(300);
      return data || [];
    },
  });

  // The active member's club_member_id is the primary identity
  const myMemberId = activeMember?.id || myClubMember?.id || null;

  // Challenge dialog state
  const [challengeDialog, setChallengeDialog] = useState<{
    open: boolean;
    player: LadderPlayer | null;
  }>({ open: false, player: null });
  const [proposedDate, setProposedDate] = useState("");
  const [proposedTime, setProposedTime] = useState("18:00");
  const [courtId, setCourtId] = useState<string>("");
  const [sending, setSending] = useState(false);

  // Pyramid vs list view (pyramid clubs only). The preference is stored per club so
  // one club's choice never decides another club's default.
  const viewStorageKey = clubId ? `sh.ladder.view.${clubId}` : null;
  const [viewMode, setViewMode] = useState<"pyramid" | "list">("pyramid");
  useEffect(() => {
    if (!viewStorageKey) return;
    try {
      const stored = window.localStorage.getItem(viewStorageKey);
      setViewMode(stored === "list" ? "list" : "pyramid");
    } catch {
      setViewMode("pyramid");
    }
  }, [viewStorageKey]);
  const chooseViewMode = (mode: "pyramid" | "list") => {
    setViewMode(mode);
    if (mode === "pyramid") setGroupByLeague(false); // the groups are lists
    if (!viewStorageKey) return;
    try { window.localStorage.setItem(viewStorageKey, mode); } catch { /* ignore */ }
  };

  // Blocked challenge dialog
  const [blockedChallenge, setBlockedChallenge] = useState<{
    open: boolean;
    description: string;
  }>({ open: false, description: "" });

  // Fetch courts
  const [courts, setCourts] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    if (!clubId) return;
    supabase.from("courts").select("id, name").eq("club_id", clubId).eq("is_external", false).then(({ data }) => {
      setCourts(data || []);
      if (data && data.length > 0 && !courtId) setCourtId(String(data[0].id));
    });
  }, [clubId]);

  useEffect(() => {
    const channel = supabase
      .channel("realtime:ladder-profiles")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles" },
        () => queryClient.invalidateQueries({ queryKey: ["ladder"] })
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  // ---- Fetch club leagues + member registrations for badges ----
  const { data: leagueData } = useQuery({
    queryKey: ["ladder-league-badges", clubId],
    queryFn: async () => {
      if (!clubId) return { leagues: [] as LeagueChip[], memberLeagueMap: new Map<string, LeagueChip[]>() };
      const { data: leagues, error } = await fromExt("leagues")
        .select("id, name, code")
        .eq("club_id", clubId!);
      if (error) throw error;
      const leagueRows = (leagues || []) as Array<{ id: string; name: string; code: string | null }>;
      if (leagueRows.length === 0) return { leagues: [] as LeagueChip[], memberLeagueMap: new Map<string, LeagueChip[]>() };

      // Derive a "division" label per league row.
      // For NSC-style clubs the `leagues` table actually stores TEAMS (one row per team)
      // with a code like "NIL002". The real division is implicit in the code's number range,
      // bounded by the reserves rows (e.g. "1st L Reserves" NIL007 → all teams with code < 007 are L1).
      const codeNum = (c: string | null) => {
        if (!c) return Number.NaN;
        const m = c.match(/(\d+)/);
        return m ? parseInt(m[1], 10) : Number.NaN;
      };
      const isReserve = (n: string) => /reserve/i.test(n);

      // Find reserve rows sorted by code number — they mark division boundaries
      const reserves = leagueRows
        .filter((l) => isReserve(l.name) && Number.isFinite(codeNum(l.code)))
        .sort((a, b) => codeNum(a.code) - codeNum(b.code));

      // Map team code → division index (1-based). Returns "L{n}" or "L{n}R" for reserves.
      const divisionLabelFor = (l: { code: string | null; name: string }) => {
        const n = codeNum(l.code);
        if (!Number.isFinite(n) || reserves.length === 0) {
          // Fallback: parse a number from the name
          const fromName = parseInt(l.name.match(/\d+/)?.[0] || "", 10);
          return Number.isFinite(fromName) ? `L${fromName}` : null;
        }
        for (let i = 0; i < reserves.length; i++) {
          const rNum = codeNum(reserves[i].code);
          if (n < rNum) return `L${i + 1}`;
          if (n === rNum) return `L${i + 1}R`;
        }
        return `L${reserves.length + 1}`;
      };

      const chipById = new Map<string, LeagueChip>();
      leagueRows.forEach((l) => {
        const shortLabel = divisionLabelFor(l) || l.name;
        chipById.set(l.id, { id: l.id, name: l.name, code: l.code, shortLabel });
      });

      const leagueIds = leagueRows.map((l) => l.id);
      const { data: regs } = await fromExt("member_league_registrations")
        .select("club_member_id, league_id")
        .in("league_id", leagueIds);

      const memberLeagueMap = new Map<string, LeagueChip[]>();
      ((regs || []) as Array<{ club_member_id: string; league_id: string }>).forEach((r) => {
        const chip = chipById.get(r.league_id);
        if (!chip) return;
        const existing = memberLeagueMap.get(r.club_member_id) || [];
        // De-dupe by shortLabel so a player in multiple teams of the same division shows only one chip
        if (!existing.find((c) => c.shortLabel === chip.shortLabel)) existing.push(chip);
        memberLeagueMap.set(r.club_member_id, existing);
      });
      memberLeagueMap.forEach((chips) => {
        chips.sort((a, b) => a.shortLabel.localeCompare(b.shortLabel, undefined, { numeric: true }));
      });
      return { leagues: Array.from(chipById.values()), memberLeagueMap };
    },
    enabled: !!clubId,
    staleTime: 60 * 1000,
  });

  const leaguesList: LeagueChip[] = leagueData?.leagues || [];
  const memberLeagueMap: Map<string, LeagueChip[]> = leagueData?.memberLeagueMap || new Map();

  const getPlayerLeagues = (player: LadderPlayer): LeagueChip[] =>
    memberLeagueMap.get(player.club_member_id) || [];

  const [activeLeagueFilter, setActiveLeagueFilter] = useState<string | null>(null);
  const [groupByLeague, setGroupByLeague] = useState(false);
  const shownView = groupByLeague ? "list" : viewMode;

  const handleLeagueClick = (leagueId: string) => {
    setActiveLeagueFilter((prev) => (prev === leagueId ? null : leagueId));
  };

  const activeLeagueChip = activeLeagueFilter
    ? leaguesList.find((l) => l.id === activeLeagueFilter) || null
    : null;

  // Gender buckets. Members with no gender saved sit in their own "unknown"
  // bucket, shown as a separate "Gender not set" ladder so admins can see and
  // fix them. They can't challenge or be challenged until a gender is set.
  const genderBucket = (gender?: string | null): "ladies" | "men" | "unknown" => {
    const g = (gender || "").toLowerCase().trim();
    if (!g) return "unknown";
    return g === "female" || g === "ladies" || g === "f" ? "ladies" : "men";
  };

  // Men's ladder also lists ladies who play men's league (cross-gender rule),
  // slotted at their saved men's place. Their ladies' place is unaffected.
  const menPlayers = useMemo(() => {
    const men = (players || []).filter((p: any) => genderBucket(p.gender) === "men") as LadderPlayer[];
    const crossListed = (players || []).filter(
      (p: any) => genderBucket(p.gender) === "ladies" && p.cross_gender_rank != null,
    ) as LadderPlayer[];
    if (crossListed.length === 0) return men;
    const merged = [...men];
    [...crossListed]
      .sort((a: any, b: any) => (a.cross_gender_rank ?? 0) - (b.cross_gender_rank ?? 0))
      .forEach((lady: any) => {
        const idx = Math.max(0, Math.min(merged.length, (lady.cross_gender_rank ?? merged.length + 1) - 1));
        merged.splice(idx, 0, lady);
      });
    return merged;
  }, [players]);

  const ladiesPlayers = useMemo(() =>
    (players || []).filter((p: any) => genderBucket(p.gender) === "ladies") as LadderPlayer[],
    [players]
  );

  const unknownGenderPlayers = useMemo(() =>
    (players || []).filter((p: any) => genderBucket(p.gender) === "unknown") as LadderPlayer[],
    [players]
  );


  const positionMap = useMemo(() => {
    const map = new Map<string, number>();
    const setPositionKeys = (player: LadderPlayer, position: number) => {
      [player.id, player.user_id, player.club_member_id].forEach((key) => {
        if (key) map.set(String(key), position);
      });
    };

    if (mixedLadderEnabled) {
      (players || []).forEach((player, index) => setPositionKeys(player as LadderPlayer, index + 1));
    } else {
      menPlayers.forEach((player, index) => setPositionKeys(player, index + 1));
      ladiesPlayers.forEach((player, index) => setPositionKeys(player, index + 1));
      unknownGenderPlayers.forEach((player, index) => setPositionKeys(player, index + 1));
    }
    return map;
  }, [menPlayers, ladiesPlayers, unknownGenderPlayers, mixedLadderEnabled, players]);

  const myPosition = useMemo(() => {
    if (!myMemberId) return null;
    const pos = positionMap.get(myMemberId);
    if (typeof pos === "number") return pos;
    // Fallback: try user_id
    const keys = [user?.id].filter(Boolean) as string[];
    for (const key of keys) {
      const position = positionMap.get(key);
      if (typeof position === "number") return position;
    }
    return null;
  }, [positionMap, myMemberId, user?.id]);

  const { data: ladderConfig } = useLadderConfig(clubId);
  const config = ladderConfig || DEFAULT_LADDER_CONFIG;
  const myGroupSize = useMemo(() => {
    if (mixedLadderEnabled) return (players || []).length;
    const me = (ladderRows || []).find((p: any) => p.club_member_id === myMemberId);
    const bucket = genderBucket((me as any)?.gender);
    return bucket === "ladies" ? ladiesPlayers.length : bucket === "men" ? menPlayers.length : unknownGenderPlayers.length;
  }, [mixedLadderEnabled, players, ladderRows, myMemberId, ladiesPlayers, menPlayers, unknownGenderPlayers]);
  const challengeLevelsUp = config.challenge_levels_up;
  const allPlayers = useMemo(() => (players || []) as LadderPlayer[], [players]);

  // National strength (SportyHQ) shown beside each member on the ladder.
  const ladderMemberIds = useMemo(
    () => allPlayers.map((p) => p.club_member_id).filter(Boolean) as string[],
    [allPlayers],
  );
  const { data: sportyHqRatings } = useSportyHqRatings(ladderMemberIds);
  // Association / NSA numbers shown beside each member.
  const { data: associationNumbers } = useAssociationNumbers(ladderMemberIds);

  // How many open challenges I already have (drives the same limit the DB enforces)
  const { data: myOpenOutgoing = 0, isLoading: outgoingLoading, isError: outgoingError } = useQuery({
    queryKey: ["challenges", "open-outgoing", myMemberId], // counted again after every challenge
    enabled: !!myMemberId,
    staleTime: 30_000,
    queryFn: async () => {
      const { count } = await supabase
        .from("challenges")
        .select("id", { count: "exact", head: true })
        .eq("challenger_member_id", myMemberId!)
        .in("status", ["pending", "accepted"]);
      return count || 0;
    },
  });


  const isMe = (player: LadderPlayer): boolean => {
    if (myMemberId && player.club_member_id) return player.club_member_id === myMemberId; // a family can share one login
    if (user?.id && (player.user_id === user.id || player.id === user.id)) return true;
    return false;
  };

  const myGenderGroup = useMemo(() => {
    const toGenderGroup = (gender?: string | null): "ladies" | "men" | "unknown" | null => {
      const g = (gender || "").toLowerCase().trim();
      if (!g) return "unknown";
      return g === "female" || g === "ladies" || g === "f" ? "ladies" : "men";
    };

    const fromActiveMember = toGenderGroup(activeMember?.gender);
    if (fromActiveMember) return fromActiveMember;

    const selectedMember = (players || []).find((p) => {
      if (!myMemberId) return false;
      return p.club_member_id === myMemberId || p.id === myMemberId;
    });
    const fromSelectedLadderRow = toGenderGroup(selectedMember?.gender);
    if (fromSelectedLadderRow) return fromSelectedLadderRow;

    // Only fall back to the primary account member if no delegated profile is selected.
    if (!activeMember?.id) {
      const fromPrimaryMember = toGenderGroup(myClubMember?.gender);
      if (fromPrimaryMember) return fromPrimaryMember;
    }

    return "men";
  }, [activeMember?.id, activeMember?.gender, myClubMember?.gender, myMemberId, players]);

  const getPlayerGenderGroup = (player: LadderPlayer): string | null => {
    // One combined ladder → everyone is in the same challenge group.
    if (mixedLadderEnabled) return myGenderGroup;
    return genderBucket(player.gender);
  };

  const canChallenge = (player: LadderPlayer): string | null => {
    if (!user?.id) return "You must be logged in.";
    if (isMe(player)) return null; // hide button for self
    if (!myMemberId) return "Your account is not linked to a club member.";

    const opponentPos =
      positionMap.get(player.club_member_id) ??
      positionMap.get(player.user_id || "") ??
      positionMap.get(player.id) ??
      null;

    const result = evaluateChallenge({
      config,
      myPosition,
      opponentPosition: opponentPos,
      sameGenderGroup: getPlayerGenderGroup(player) === myGenderGroup,
      myOpenOutgoing,
      groupSize: myGroupSize,
    });
    return result.allowed ? null : result.reason;
  };


  const isChallengeable = (player: LadderPlayer): boolean => {
    if (!user?.id || isMe(player) || !myMemberId) return false;
    const opponentPos =
      positionMap.get(player.club_member_id) ??
      positionMap.get(player.user_id || "") ??
      positionMap.get(player.id) ??
      null;
    return evaluateChallenge({
      config,
      myPosition,
      opponentPosition: opponentPos,
      sameGenderGroup: getPlayerGenderGroup(player) === myGenderGroup,
      myOpenOutgoing,
      groupSize: myGroupSize,
    }).allowed;
  };


  const handleChallengeClick = (player: LadderPlayer) => {
    const reason = canChallenge(player);
    if (reason) {
      setBlockedChallenge({ open: true, description: reason });
      return;
    }
    setProposedDate(format(addDays(new Date(), 1), "yyyy-MM-dd"));
    setProposedTime("18:00");
    setChallengeDialog({ open: true, player });
  };

  // Profile shortcuts use the same dialog and eligibility checks as ladder actions.
  const requestedChallengeMember = searchParams.get("challengeMemberId");
  useEffect(() => {
    if (!requestedChallengeMember || !clubId || memberLoading || isLoading || isLadderSettingsLoading || !ladderConfig || outgoingLoading || outgoingError) return;
    const target = resolveChallengeTarget(allPlayers, requestedChallengeMember);
    const params = new URLSearchParams(searchParams);
    params.delete("challengeMemberId");
    setSearchParams(params, { replace: true });
    if (!target || isMe(target)) {
      setBlockedChallenge({ open: true, description: "This player is not an eligible opponent on your club ladder." });
      return;
    }
    handleChallengeClick(target);
  }, [requestedChallengeMember, clubId, myMemberId, memberLoading, isLoading, isLadderSettingsLoading, ladderConfig, outgoingLoading, outgoingError, allPlayers, myPosition, myOpenOutgoing]);

  const handleSendChallenge = async () => {
    if (!challengeDialog.player || !proposedDate || !proposedTime) return;

    setSending(true);
    try {
      // Check court availability before sending challenge
      if (courtId) {
        const { available, conflictMessage } = await isCourtAvailable(
          Number(courtId), proposedDate, proposedTime
        );
        if (!available) {
          toast.error(conflictMessage || "Court is not available at this time.");
          setSending(false);
          return;
        }
      }

      await createChallenge.mutateAsync({
        opponentId: challengeDialog.player.user_id || null,
        proposedDate,
        proposedTime,
        courtId: courtId ? Number(courtId) : undefined,
        challengerMemberId: myMemberId || null,
        opponentMemberId: challengeDialog.player.club_member_id || null,
      });
      toast.success(`Challenge sent to ${challengeDialog.player.name}`);
      setChallengeDialog({ open: false, player: null });
    } catch (err: any) {
      toast.error(err.message || "Failed to send challenge");
    } finally {
      setSending(false);
    }
  };

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);

  // Apply league filter when active
  const applyFilter = (list: LadderPlayer[]) => {
    if (!activeLeagueFilter) return list;
    return list.filter((p) =>
      (memberLeagueMap.get(p.club_member_id) || []).some((c) => c.id === activeLeagueFilter)
    );
  };

  const renderPyramid = (title: string, list: LadderPlayer[]) => {
    const shown = new Set(applyFilter(list).map((p) => p.id));
    const entries: PyramidEntry[] = list.map((p, i) => ({
      key: p.id,
      position: i + 1,
      name: p.name,
      isMe: isMe(p),
      challengeable: isChallengeable(p),
      hidden: !shown.has(p.id),
      clubRating: ratingFor(p.club_member_id),
    }));
    const byKey = new Map(list.map((p) => [p.id, p]));
    // Nobody to challenge on your own ladder: say why, from the players the club lets you reach.
    const me = entries.find((e) => e.isMe && e.position === myPosition);
    const rowOf = (position: number) => pyramidRowFor(position, config.pyramid_row_sizes) ?? 0;
    const note = me && !entries.some((e) => e.challengeable)
      ? list
          .filter((_, i) => {
            const up = rowOf(me.position) - rowOf(i + 1);
            return i + 1 < me.position && (up === 1 || (up === 0 && config.pyramid_allow_same_row));
          })
          .map(canChallenge)
          .find(Boolean)
      : null;
    return (
      <PyramidLadder
        title={memberPage ? title : `${title} — Ranked players`}
        note={note}
        entries={entries}
        rowSizes={config.pyramid_row_sizes}
        onSelect={(e) => {
          const player = byKey.get(e.key);
          if (!player) return;
          if (isMe(player)) { navigate("/profile"); return; }
          if (isChallengeable(player)) handleChallengeClick(player);
          else navigate(`/players/${player.id}`);
        }}
      />
    );
  };

  const ratingFor = (memberId?: string | null) => {
    return clubRatingDisplay(activeLadderConfig, memberId ? clubRatings?.get(memberId) : undefined);
  };

  /** Members of the ladder that already have a club rating, for the public Ratings tab. */
  const clubRatingRows = useMemo<ClubRatingRow[]>(() => {
    if (!ratingOn || !clubRatings) return [];
    return (ladderRows || [])
      .map((p: any): ClubRatingRow | null => {
        const r = p.club_member_id ? clubRatings.get(p.club_member_id) : null;
        if (!r) return null;
        return {
          id: p.club_member_id ?? p.id,
          name: p.name ?? "Player",
          rating: Number(r.rating),
          ratedResults: Number(r.rated_results ?? 0),
          seededFromLadder: !!r.seeded_from_ladder && activeLadderConfig?.rating_seeded_final !== false,
          ladderPosition: p.saved_ladder_position ?? p.ladder_position ?? null,
          gender: p.gender ?? null,
        };
      })
      .filter((r): r is ClubRatingRow => !!r);
  }, [ratingOn, clubRatings, ladderRows, activeLadderConfig?.rating_seeded_final]);

  const renderUnranked = () =>
    (
      <section className="border-t pt-4" aria-label="Unranked players">
        <h2 className="text-sm font-heading font-bold text-foreground mb-2 uppercase tracking-wide">
          Unranked players<span className="text-muted-foreground font-normal ml-1.5">({unrankedPlayers.length})</span>
        </h2>
        {unrankedPlayers.length === 0 && <p className="text-xs text-muted-foreground">No unranked players.</p>}
        <div className="flex flex-wrap gap-1.5">
          {unrankedPlayers.map((p) => (
            <Button
              key={p.id}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => (p.club_member_id === myMemberId ? navigate("/profile") : navigate(`/players/${p.club_member_id}`))}
              className="h-auto min-h-7 px-2.5 py-1 text-[11px] flex-wrap max-w-full whitespace-normal"
            >
              {p.name}{rpEnabled && <span className="text-muted-foreground ml-1">{p.ranking_points} points</span>}
              <ClubRatingBadge value={ratingFor(p.club_member_id)} />
            </Button>
          ))}
        </div>
      </section>
    );

  const memberPage = useMemberFrame();
  const showMyChallenges = memberPage && !!myMemberId;
  const renderColumn = (title: string, list: LadderPlayer[]) => {
    if (config.format === "pyramid" && viewMode === "pyramid") return renderPyramid(title, list);
    const filtered = applyFilter(list);
    return (

      <div>
        <h2 className="text-sm font-heading font-bold text-foreground mb-2 uppercase tracking-wide">
          {title}{!memberPage && " — Ranked players"}
          <span className="text-muted-foreground font-normal ml-1.5">({filtered.length})</span>
        </h2>
        <div className="member-lines space-y-1.5">
          {filtered.map((player, index) => (
            <LadderPlayerCard
              key={player.id}
              player={player}
              index={index}
              isMe={isMe(player)}
              isAdmin={false}
              onNavigate={(playerId, isMePlayer) => {
                if (isMePlayer) navigate("/profile");
                else navigate(`/players/${playerId}`);
              }}
              onChallenge={() => handleChallengeClick(player)}
              challengeBlocked={!isChallengeable(player)}
              highlightChallengeable={isChallengeable(player)}
              leagues={getPlayerLeagues(player)}
              sportyHqRating={sportyHqRatings?.get(player.club_member_id)}
              clubRating={ratingFor(player.club_member_id)}
              associationNumbers={associationNumbers?.get(player.club_member_id)}
              onLeagueClick={handleLeagueClick}
              activeLeagueFilter={activeLeagueFilter}
            />
          ))}
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground py-4 text-center">No players</p>
          )}
        </div>
      </div>
    );
  };

  // ---- Grouped-by-league rendering ----
  const renderGrouped = (genderTitle: string, list: LadderPlayer[]) => {
    const filteredList = applyFilter(list);
    // Build sections: one per league, then a 'Social' section for un-registered
    const sections: Array<{ key: string; label: string; players: LadderPlayer[] }> = [];
    leaguesList.forEach((lg) => {
      const players = filteredList.filter((p) =>
        (memberLeagueMap.get(p.club_member_id) || []).some((c) => c.id === lg.id)
      );
      if (players.length > 0) sections.push({ key: lg.id, label: `${lg.name} (${lg.shortLabel})`, players });
    });
    if (!activeLeagueFilter) {
      const social = filteredList.filter(
        (p) => (memberLeagueMap.get(p.club_member_id) || []).length === 0
      );
      if (social.length > 0) sections.push({ key: "__social", label: "Social Players", players: social });
    }

    return (
      <div>
        <h2 className="text-sm font-heading font-bold text-foreground mb-2 uppercase tracking-wide">
          {genderTitle}
          <span className="text-muted-foreground font-normal ml-1.5">({filteredList.length})</span>
        </h2>
        <div className="space-y-4">
          {sections.length === 0 && (
            <p className="text-xs text-muted-foreground py-4 text-center">No players</p>
          )}
          {sections.map((sec) => (
            <div key={sec.key}>
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-primary mb-1.5 flex items-center gap-1.5">
                <span className="h-px flex-1 bg-primary/20" />
                <span>{sec.label}</span>
                <span className="text-muted-foreground font-normal">({sec.players.length})</span>
                <span className="h-px flex-1 bg-primary/20" />
              </h3>
              <div className="member-lines space-y-1.5">
                {sec.players.map((player, index) => (
                  <LadderPlayerCard
                    key={player.id}
                    player={player}
                    index={index}
                    isMe={isMe(player)}
                    isAdmin={false}
                    onNavigate={(playerId, isMePlayer) => {
                      if (isMePlayer) navigate("/profile");
                      else navigate(`/players/${playerId}`);
                    }}
                    onChallenge={() => handleChallengeClick(player)}
                    challengeBlocked={!isChallengeable(player)}
                    highlightChallengeable={isChallengeable(player)}
                    leagues={getPlayerLeagues(player)}
                    sportyHqRating={sportyHqRatings?.get(player.club_member_id)}
              clubRating={ratingFor(player.club_member_id)}
                    associationNumbers={associationNumbers?.get(player.club_member_id)}
                    onLeagueClick={handleLeagueClick}
                    activeLeagueFilter={activeLeagueFilter}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // On a phone the second ladder is far down, so a member's own one comes first.
  const renderBoth = () => {
    const both: Array<[string, LadderPlayer[]]> = [["Ladies' Ladder", ladiesPlayers], ["Men's Ladder", menPlayers]];
    if (memberPage && myGenderGroup === "men") both.reverse();
    return both.map(([title, list]) => <div key={title}>{groupByLeague ? renderGrouped(title, list) : renderColumn(title, list)}</div>);
  };

  return (
    <div className="bottom-nav-safe">
      <SEO title="Player Ladder" description="See the latest squash ladder rankings." path="/ladder" noIndex />
      <PageHeader
        title="Player Ladder"
        subtitle={`${ladderRows ? `${(players || []).length} players ranked · ` : ""}${describeLadderRule(config)}`}
      />

      {/* Controls: my challenges + filter chip + group toggle */}
      {(leaguesList.length > 0 || showMyChallenges) && !isLoading && !isLadderSettingsLoading && (
        <div className="px-4 mt-3 flex flex-wrap items-center gap-3">
          {/* The only way to that page besides a message about a challenge. */}
          {showMyChallenges && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate("/challenges")}>
              <Swords className="w-3.5 h-3.5" /> My challenges
            </Button>
          )}
          {activeLeagueChip && (
            <button
              type="button"
              onClick={() => setActiveLeagueFilter(null)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <span>{activeLeagueChip.name}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {leaguesList.length > 0 && <label className="ml-auto inline-flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
            <Layers className="w-3.5 h-3.5" />
            <span>Group by league</span>
            <Switch checked={groupByLeague} onCheckedChange={setGroupByLeague} />
          </label>}
        </div>
      )}

      {/* Pyramid / list view switch (pyramid ladders only) */}
      {config.format === "pyramid" && !isLoading && !isLadderSettingsLoading && (
        <div className="px-4 mt-3 flex items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground mr-1">View</span>
          <div className="inline-flex rounded-full border bg-muted/40 p-0.5">
            <button
              type="button"
              aria-pressed={shownView === "list"}
              onClick={() => chooseViewMode("list")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${shownView === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <List className="w-3 h-3" /> List
            </button>
            <button
              type="button"
              aria-pressed={shownView === "pyramid"}
              onClick={() => chooseViewMode("pyramid")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${shownView === "pyramid" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Triangle className="w-3 h-3" /> Pyramid
            </button>
          </div>
        </div>
      )}



      {isLoading || isLadderSettingsLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : rpEnabled || ratingOn ? (
        <RankingTabs
          showPoints={rpEnabled}
          pyramidContent={
            mixedLadderEnabled ? (
              <div className="grid grid-cols-1 gap-4">
                {groupByLeague ? renderGrouped("Club Ladder", allPlayers) : renderColumn("Club Ladder", allPlayers)}
                {renderUnranked()}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {renderBoth()}
                {unknownGenderPlayers.length > 0 &&
                  (groupByLeague ? renderGrouped("Gender not set", unknownGenderPlayers) : renderColumn("Gender not set", unknownGenderPlayers))}
                {renderUnranked()}
              </div>
            )
          }
          rpBoard={rpBoard.filter((m) => players.some((p) => p.club_member_id === m.id)) as any}
          clubRatingRows={clubRatingRows}
          splitByGender={!mixedLadderEnabled}
          provisionalThreshold={activeLadderConfig?.rating_provisional_results ?? 3}
          clubId={clubId}
          onPlayerClick={(memberId) => {
            if (memberId === myMemberId) navigate("/profile");
            else navigate(`/players/${memberId}`);
          }}
        />
      ) : mixedLadderEnabled ? (
        <div className="px-4 mt-3 mb-4 grid grid-cols-1 gap-4">
          {groupByLeague ? renderGrouped("Club Ladder", allPlayers) : renderColumn("Club Ladder", allPlayers)}
          {renderUnranked()}
        </div>
      ) : (
        <div className="px-4 mt-3 mb-4 grid grid-cols-1 gap-4">
          {renderBoth()}
          {unknownGenderPlayers.length > 0 &&
            (groupByLeague ? renderGrouped("Gender not set", unknownGenderPlayers) : renderColumn("Gender not set", unknownGenderPlayers))}
          {renderUnranked()}
        </div>
      )}

      {/* Challenge Dialog */}
      <Dialog open={challengeDialog.open} onOpenChange={(open) => setChallengeDialog((s) => ({ ...s, open }))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Swords className="w-4 h-4" />
              Challenge {challengeDialog.player?.name}
            </DialogTitle>
            <DialogDescription>
              Propose a date and time. Your opponent can accept, decline, or suggest an alternative.
            </DialogDescription>
          </DialogHeader>

          {challengeDialog.player && (
            <>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border">
                <PlayerAvatar initials={getInitials(challengeDialog.player.name)} size="sm" avatarUrl={challengeDialog.player.avatar_url} />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{challengeDialog.player.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    #{positionMap.get(challengeDialog.player.id)} on ladder · {challengeDialog.player.wins}W-{challengeDialog.player.losses}L
                  </p>
                </div>
              </div>
              {challengeDialog.player.club_member_id && myMemberId && (
                <OpponentStatsInline memberId={challengeDialog.player.club_member_id} myMemberId={myMemberId} />
              )}
            </>
          )}

          <div className="space-y-3">
            <div>
              <Label className="text-xs">Proposed Date</Label>
              <Input
                type="date"
                value={proposedDate}
                min={format(addDays(new Date(), 1), "yyyy-MM-dd")}
                onChange={(e) => setProposedDate(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Proposed Time</Label>
              <Input
                type="time" step={300}
                value={proposedTime}
                onChange={(e) => setProposedTime(e.target.value)}
                className="mt-1"
              />
            </div>
            {courts.length > 0 && (
              <div>
                <Label className="text-xs">Court</Label>
                <Select value={courtId} onValueChange={setCourtId}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {courts.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setChallengeDialog({ open: false, player: null })}>
              Cancel
            </Button>
            <Button onClick={handleSendChallenge} disabled={sending || !proposedDate || !proposedTime}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Swords className="w-4 h-4 mr-2" />}
              Send Challenge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Blocked reason dialog */}
      <Dialog open={blockedChallenge.open} onOpenChange={(open) => setBlockedChallenge((s) => ({ ...s, open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Can't challenge this player</DialogTitle>
            <DialogDescription>{blockedChallenge.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {memberPage && myOpenOutgoing > 0 && <Button variant="outline" onClick={() => navigate("/challenges")}>My challenges</Button>}
            <Button onClick={() => setBlockedChallenge((s) => ({ ...s, open: false }))}>OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BackToDashboard />
    </div>
  );
}
