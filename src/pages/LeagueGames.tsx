import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { PageHeader } from "@/components/PageHeader";
import { useMemberFrame } from "@/lib/member-frame";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SEO } from "@/components/SEO";
import { BackToDashboard } from "@/components/BackToDashboard";
import { useMemberContext } from "@/contexts/MemberContext";
import { useMyClub, useMyLeagueRegistration, useIsClubAdmin } from "@/hooks/use-club";
import { useMyPermissions } from "@/hooks/use-club-permissions";
import { useMyRoles } from "@/hooks/use-data";
import { JuniorSquadsBoard } from "@/components/juniors/JuniorSquadsBoard";

import { UpcomingFixturesTab } from "@/components/league-games/UpcomingFixturesTab";
import { StandingsTab } from "@/components/league-games/StandingsTab";
import { IndividualStandingsTab } from "@/components/league-games/IndividualStandingsTab";
import { FillUpLeaguesTab } from "@/components/league-games/FillUpLeaguesTab";
import { LeagueQuestion } from "@/components/LeagueQuestion";
import { FixturesTab } from "@/components/league-games/FixturesTab";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { format, startOfWeek, addDays } from "date-fns";
import { buildTeamNameIndex } from "@/lib/leagues/fixture-display";
import { useLeagueSeasons } from "@/hooks/use-league-seasons";
import { pickSeasonScoped } from "@/lib/leagues/seasons";
import { useMatchDayDevice } from "@/contexts/MatchDayDevice";


type AssocRow = {
  id: string;
  name: string;
  abbreviation?: string | null;
  scope?: "internal" | "region" | null;
  platform_association_id?: string | null;
  week_start_dow?: number | null;
  external_source?: string | null;
  external_club_id?: string | null;
  fill_up_leagues_enabled?: boolean | null;
};

export default function LeagueGames() {
  // Match Day secure link: same page, scoped to the link's club + association, no member.
  const md = useMatchDayDevice();
  const { activeMember: memberCtxActive } = useMemberContext();
  const activeMember = md ? null : memberCtxActive;
  const { data: clubData } = useMyClub();
  const { data: myPrimaryLeagueReg } = useMyLeagueRegistration(activeMember?.id);
  const clubId = md ? md.clubId : clubData?.club?.id;
  // Junior squads: club admins, Leagues permission holders and platform admins (server re-checks).
  const isClubAdmin = useIsClubAdmin();
  const myPermissions = useMyPermissions();
  const { data: myRoles = [] } = useMyRoles();
  const showJuniors = !md && !!clubId && (isClubAdmin || myPermissions.has("leagues") || myRoles.includes("admin"));

  // Fetch club's configured squash week start day + fill-up-leagues toggle.
  const { data: clubSettings } = useQuery({
    queryKey: ["club-league-settings", clubId],
    queryFn: async () => {
      if (!clubId) return { league_week_start_dow: 3, fill_up_leagues_enabled: true };
      const { data } = await supabase
        .from("clubs")
        .select("league_week_start_dow, fill_up_leagues_enabled")
        .eq("id", clubId)
        .maybeSingle();
      return {
        league_week_start_dow: data?.league_week_start_dow ?? 3,
        fill_up_leagues_enabled: data?.fill_up_leagues_enabled ?? true,
      };
    },
    enabled: !!clubId,
  });
  const clubWeekDow = clubSettings?.league_week_start_dow ?? 3;

  // Get club's league associations (with scope + per-league week start + external link)
  const { data: clubAssociations } = useQuery({
    queryKey: ["league-associations-with-week", clubId],
    queryFn: async () => {
      if (!clubId) return [];
      const { data, error } = await fromExt("league_associations")
        .select("id, name, abbreviation, scope, discipline, platform_association_id, week_start_dow, external_source, external_club_id, fill_up_leagues_enabled")
        .eq("club_id", clubId!);
      if (error) throw error;
      return (data || []) as AssocRow[];
    },
    enabled: !!clubId,
  });

  // Get club's leagues (with code + id + association_id + NSA mapping)
  const { data: clubLeagues } = useQuery({
    queryKey: ["club-leagues-codes-assoc", clubId],
    queryFn: async () => {
      if (!clubId) return [];
      const { data, error } = await fromExt("leagues")
        .select("id, code, name, association_id, nsa_team_code, division, category, season_id, logo_url")
        .eq("club_id", clubId!);
      if (error) throw error;
      return (data || []) as Array<{ id: string; code: string | null; name: string; association_id: string | null; nsa_team_code: string | null; season_id?: string | null }>;
    },
    enabled: !!clubId,
  });

  const associations = useMemo(
    () => (clubAssociations || []).filter((a) => !md || a.id === md.associationId),
    [clubAssociations, md],
  );

  // Selected association (segmented pills). Persisted per-user in localStorage.
  const storageKey = `league-games:selected-assoc:${clubId || "none"}`;
  const [searchParams, setSearchParams] = useSearchParams();
  const urlAssoc = searchParams.get("assoc");
  const urlTab = searchParams.get("tab");
  const [selectedAssocId, setSelectedAssocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>(urlTab || "fixtures");

  useEffect(() => {
    if (!associations.length) return;
    // 0. URL param wins
    if (urlAssoc && associations.some((a) => a.id === urlAssoc)) {
      setSelectedAssocId(urlAssoc);
      if (typeof window !== "undefined") localStorage.setItem(storageKey, urlAssoc);
      return;
    }
    // 1. Restore last used if still valid
    const stored = typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;
    if (stored && associations.some((a) => a.id === stored)) {
      setSelectedAssocId(stored);
      return;
    }
    // 2. Default to the association the member plays in
    const myAssocId = (myPrimaryLeagueReg as any)?.association_id as string | undefined;
    const myAssoc = associations.find((a) => a.id === myAssocId);
    setSelectedAssocId((myAssoc || associations[0]).id);
  }, [associations, myPrimaryLeagueReg, storageKey, urlAssoc]);

  useEffect(() => {
    if (urlTab) setActiveTab(urlTab);
  }, [urlTab]);

  const handleSelect = (id: string) => {
    setSelectedAssocId(id);
    if (typeof window !== "undefined") localStorage.setItem(storageKey, id);
  };

  const handleTabChange = (v: string) => {
    setActiveTab(v);
    const next = new URLSearchParams(searchParams);
    next.set("tab", v);
    setSearchParams(next, { replace: true });
  };

  const selectedAssoc = useMemo(
    () => associations.find((a) => a.id === selectedAssocId) || null,
    [associations, selectedAssocId]
  );

  // Per-league squash week — fall back to club setting
  const weekRange = useMemo(() => {
    const dow = selectedAssoc?.week_start_dow ?? clubWeekDow ?? 3;
    const today = new Date();
    const monday = startOfWeek(today, { weekStartsOn: 1 });
    let endCandidate = addDays(monday, (dow + 6) % 7);
    if (endCandidate < today) endCandidate = addDays(endCandidate, 7);
    const startCandidate = addDays(endCandidate, -6);
    return { start: format(startCandidate, "yyyy-MM-dd"), end: format(endCandidate, "yyyy-MM-dd") };
  }, [selectedAssoc, clubWeekDow]);

  // Filter platform-linked assoc IDs to the selected one (for fixture queries)
  const platformAssocIds = useMemo<string[]>(() => {
    if (!selectedAssoc?.platform_association_id) return [];
    return [selectedAssoc.platform_association_id];
  }, [selectedAssoc]);

  // Season context for the selected association (Phase 3 read path).
  const { currentSeasonId } = useLeagueSeasons({
    associationId: selectedAssocId ?? undefined,
    platformAssociationId: selectedAssoc?.platform_association_id ?? undefined,
  });

  // Filter leagues to the selected association, then to the active season.
  // Teams that predate seasons (NULL season_id) are kept as the fallback set,
  // so nothing changes for clubs that are not season-linked yet.
  const leaguesInScope = useMemo(
    () =>
      pickSeasonScoped(
        (clubLeagues || []).filter((l) => l.association_id === selectedAssocId),
        currentSeasonId,
      ),
    [clubLeagues, selectedAssocId, currentSeasonId]
  );


  const clubTeamCodes = useMemo<string[]>(() => {
    return leaguesInScope.map((l) => l.code).filter((c): c is string => typeof c === "string" && c.length > 0);
  }, [leaguesInScope]);

  // Map of team code -> custom league name (only when admin renamed it from the
  // auto-generated "Men's Nth League YYYY" / "Ladies Nth League YYYY" pattern).
  // Phase 2.1: codes are NOT unique across competitions (e.g. CSI001 exists in
  // Men's 2nd AND Ladies 1st), so the index is division-scoped and falls back to
  // a code-only map only when that code is unambiguous.
  const teamNameByCode = useMemo(() => {
    const isDefaultName = (n: string) =>
      /^\s*(?:men'?s?|ladies|ladie|women|mixed)\b.*\bleague\b/i.test(n || "") ||
      /reserves?/i.test(n || "");
    return buildTeamNameIndex(
      leaguesInScope
        .filter((l) => l.name && !isDefaultName(l.name))
        .map((l) => ({
          code: l.code,
          nsa_team_code: l.nsa_team_code,
          name: l.name,
          division: (l as any).division ?? null,
        })),
    );
  }, [leaguesInScope]);


  const teamLogoByCode = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const l of leaguesInScope) {
      if (l.code && (l as any).logo_url) {
        map[l.code.toUpperCase()] = (l as any).logo_url;
      }
    }
    return map;
  }, [leaguesInScope]);

  const myTeamCodes = useMemo(() => {
    const assocId = (myPrimaryLeagueReg as any)?.association_id as string | undefined;
    const code = (myPrimaryLeagueReg as any)?.leagues?.code as string | undefined;
    if (!code) return new Set<string>();
    if (selectedAssocId && assocId && selectedAssocId !== assocId) return new Set<string>();
    return new Set([code]);
  }, [myPrimaryLeagueReg, selectedAssocId]);

  const memberPage = useMemberFrame();
  const showSwitcher = associations.length > 1;

  // Hide Fill-Up Leagues based on the CLUB's setting (Club Admin → Leagues).
  // Falls back to the legacy NIL hardcode only if the club row is still loading.
  // Per-association override wins; otherwise fall back to the club default.
  const assocFillUp = (selectedAssoc as any)?.fill_up_leagues_enabled as boolean | null | undefined;
  const hideFillUp = md ? true : assocFillUp === true
    ? false
    : assocFillUp === false
      ? true
      : clubSettings
        ? clubSettings.fill_up_leagues_enabled === false
        : (selectedAssoc?.abbreviation || "").toUpperCase() === "NIL";

  // If the active tab is Fill-Up but it's hidden for this association, fall back.
  useEffect(() => {
    if (hideFillUp && activeTab === "leagues") setActiveTab("fixtures");
  }, [hideFillUp, activeTab]);

  return (
    <div className="bottom-nav-safe">
      <SEO title="League Games" description="Upcoming league fixtures, lineups & standings" path="/league-games" noIndex />
      <PageHeader
        title={md ? md.name : memberPage ? "Leagues" : "League Games"}
        showBack={md ? false : undefined}
        subtitle={md ? `${md.clubName} · Match Day${md.court != null ? ` · ${md.courts.find((c) => c.id === md.court)?.name ?? `Court ${md.court}`}` : " · All courts"}` : "Fixtures, lineups & standings"}
      />

      <div className="px-4 pb-8">
        {showSwitcher && (
          <div className="mb-4 flex flex-wrap gap-2 p-1 rounded-lg bg-muted/50">
            {associations.map((a) => {
              const active = a.id === selectedAssocId;
              return (
                <Button
                  key={a.id}
                  size="sm"
                  variant={active ? "default" : "ghost"}
                  onClick={() => handleSelect(a.id)}
                  className="h-8"
                >
                  <span className="font-medium">{a.abbreviation || a.name}</span>
                  {a.scope === "internal" && (
                    <Badge variant={active ? "secondary" : "outline"} className="ml-2 text-[9px] px-1 py-0">
                      Internal
                    </Badge>
                  )}
                  {(a as any).discipline === "doubles" && (
                    <Badge variant={active ? "secondary" : "outline"} className="ml-1 text-[9px] px-1 py-0">
                      Doubles
                    </Badge>
                  )}
                </Button>
              );
            })}
          </div>
        )}

        {clubAssociations && associations.length === 0 ? (
          <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
            No league associations set up yet. An admin can add one in Club Admin → Leagues.
          </div>
        ) : null}
        {associations.length === 0 ? (
          showJuniors && clubId ? <div className="mt-4"><h2 className="text-sm font-semibold mb-2">Junior squash</h2><JuniorSquadsBoard clubId={clubId} /></div> : null
        ) : (
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
            <TabsList className={`grid w-full gap-1 ${
              ["grid-cols-3", "grid-cols-4", "grid-cols-5", "grid-cols-6"][
                (selectedAssoc?.scope === "internal" ? 1 : 0) + (hideFillUp ? 0 : 1) + (showJuniors ? 1 : 0)
              ]
            } h-auto`}>
              <TabsTrigger
                value="fixtures"
                className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-sky-500 data-[state=active]:text-white data-[state=active]:shadow"
              >
                Upcoming
              </TabsTrigger>
              {!hideFillUp && (
                <TabsTrigger
                  value="leagues"
                  className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-violet-500 data-[state=active]:text-white data-[state=active]:shadow"
                >
                  <span className="sm:hidden">Fill Up</span>
                  <span className="hidden sm:inline">Fill Up Leagues</span>
                </TabsTrigger>
              )}
              {selectedAssoc?.scope === "internal" && (
                <TabsTrigger
                  value="rounds"
                  className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-amber-500 data-[state=active]:text-white data-[state=active]:shadow"
                >
                  Rounds
                </TabsTrigger>
              )}
              <TabsTrigger
                value="standings"
                className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-emerald-500 data-[state=active]:text-white data-[state=active]:shadow"
              >
                <span className="sm:hidden">Standings</span>
                <span className="hidden sm:inline">Team Standings</span>
              </TabsTrigger>
              <TabsTrigger
                value="individuals"
                className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-rose-500 data-[state=active]:text-white data-[state=active]:shadow"
              >
                {(selectedAssoc as any)?.discipline === "doubles" ? "Pair Standings" : "Player Standings"}
              </TabsTrigger>
              {showJuniors && (
                <TabsTrigger
                  value="juniors"
                  className="text-[10px] sm:text-sm px-1 py-2 font-medium whitespace-normal leading-tight text-center data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow"
                >
                  <span className="sm:hidden">Juniors</span>
                  <span className="hidden sm:inline">Junior squash</span>
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="fixtures" className="mt-4">
              <UpcomingFixturesTab
                platformAssocIds={platformAssocIds}
                clubTeamCodes={clubTeamCodes}
                myTeamCodes={myTeamCodes}
                teamNameByCode={teamNameByCode}
                teamLogoByCode={teamLogoByCode}
                weekStart={weekRange.start}
                weekEnd={weekRange.end}
                associationScope={selectedAssoc?.scope ?? "region"}
                clubId={clubId ?? undefined}
                associationId={selectedAssocId ?? undefined}
                externalSource={selectedAssoc?.external_source ?? null}
                externalClubId={selectedAssoc?.external_club_id ?? null}
                weekStartDow={selectedAssoc?.week_start_dow ?? clubWeekDow ?? 3}
              />
            </TabsContent>

            {!hideFillUp && (
              <TabsContent value="leagues" className="mt-4">
                {clubId && selectedAssocId && (
                  <FillUpLeaguesTab
                    clubId={clubId}
                    activeMemberId={activeMember?.id}
                    associationId={selectedAssocId}
                    rulesAssociationId={selectedAssocId}
                    weekStartDow={selectedAssoc?.week_start_dow ?? clubWeekDow ?? 3}
                  />
                )}
              </TabsContent>
            )}

            {selectedAssoc?.scope === "internal" && (
              <TabsContent value="rounds" className="mt-4">
                {clubId && selectedAssocId && (
                  <FixturesTab clubId={clubId} associationId={selectedAssocId} />
                )}
              </TabsContent>
            )}

            <TabsContent value="standings" className="mt-4">
              <StandingsTab
                clubLeagues={leaguesInScope}
                myLeagueCode={(myPrimaryLeagueReg as any)?.leagues?.code ?? null}
                associationScope={selectedAssoc?.scope ?? "region"}
                externalSource={selectedAssoc?.external_source ?? null}
                clubId={clubId}
                associationId={selectedAssocId}
              />
            </TabsContent>

            <TabsContent value="individuals" className="mt-4">
              {clubId && selectedAssocId ? (
                <IndividualStandingsTab
                  clubId={clubId}
                  associationId={selectedAssocId}
                  platformAssocId={selectedAssoc?.platform_association_id ?? null}
                  clubLeagues={leaguesInScope}
                  isDoubles={(selectedAssoc as any)?.discipline === "doubles"}
                />
              ) : (
                <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
                  Select an association to view individual contributions.
                </div>
              )}
            </TabsContent>

            {showJuniors && clubId && (
              <TabsContent value="juniors" className="mt-4">
                <JuniorSquadsBoard clubId={clubId} />
              </TabsContent>
            )}
          </Tabs>
        )}
      </div>

      {!md && <BackToDashboard />}
      {!md && <LeagueQuestion />}
    </div>
  );
}
