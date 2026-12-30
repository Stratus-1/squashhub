import { PageHeader } from "@/components/PageHeader";
import { dayRange } from "@/lib/day-range";
import { useMemberFrame } from "@/lib/member-frame";
import { useIsMobile } from "@/hooks/use-mobile";
import { foldDoublesEntries } from "@/lib/tournaments/doubles-display-entries";
import { hydrateTournamentNames } from "@/lib/tournament-names";
import { stageSchedules, stageSchedulesForUnit } from "@/lib/tournaments/round-scheduling";
import { isTournamentViewPilotClub } from "@/lib/tournaments/pilot-clubs";
import { supabase } from "@/integrations/supabase/client";
import * as React from "react";
import { KnockoutNextActions } from "@/components/smart-builder/KnockoutNextActions";
import { useMatchDayDevice, useMdNavigate } from "@/contexts/MatchDayDevice";
import { JoinWhatsAppGroupButton } from "@/components/tournaments/JoinWhatsAppGroupButton";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { useChampMarkerLocks } from "@/hooks/use-champ-marker-lock";
import { withdrawnMemberIds } from "@/hooks/use-champ-withdrawn";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CollapsibleCard, CollapsibleSection } from "@/components/ui/collapsible-card";
import { splitTournamentsByLifecycle } from "@/lib/tournaments/lifecycle";

import { DiamondStandings } from "@/components/tournaments/DiamondStandings";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, ArrowLeft, FileSpreadsheet, Printer, User, CalendarClock, CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, Settings2 } from "lucide-react";
import { format, eachDayOfInterval, getDay } from "date-fns";
import { useMemberContext } from "@/contexts/MemberContext";
import { useAuth } from "@/contexts/AuthContext";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { useIsClubAdmin } from "@/hooks/use-club";
import { TournamentRegisterCard } from "@/components/TournamentRegisterCard";
import { toast } from "sonner";
import { isVoidResult } from "@/lib/tournaments/forfeit";
import { classifyEntrant, type EntrantCategory } from "@/lib/tournaments/entrant-status";
import { cn } from "@/lib/utils";
import { eliminatedSide, ELIMINATED_NAME_CLASS } from "@/lib/tournaments/elimination";
import { configuredKnockoutPools } from "@/lib/tournaments/active-draw";
import { activeField, fieldSizeForStage, playoffSteps } from "@/lib/tournaments/paced-knockout";
import { tournamentSummary, type SummaryFixture } from "@/lib/tournaments/tournament-summary";
import { unitKeyOf } from "@/lib/smart-builder/step-draw";
import { divisionPools } from "@/lib/tournaments/active-draw";
import { formatLabelForGroup, scoringLabelForGroup } from "@/lib/tournaments/format-label";

import { getTournamentFormat } from "@/lib/tournament-formats";
import { getGroupLabel, shownGroupLabel } from "@/lib/tournament-formats/group-labels";
import { attachCategoryRenames } from "@/lib/tournament-formats/category-renames";
import { loadLeagueAverageStandings } from "@/lib/tournament-formats/league-average-handicap";
import { SwapFixtureButton } from "@/components/tournaments/SwapFixtureButton"
import { isByeFixture } from "@/lib/tournaments/bye-side";
import { NoShowInjuredDialog } from "@/components/tournaments/NoShowInjuredDialog";
import { KnockoutCard } from "@/components/tournaments/KnockoutCard";
import { TournamentProgressCard } from "@/components/tournaments/TournamentProgressCard";
import { TournamentNextActionBar } from "@/components/tournaments/TournamentNextActionBar";


import { useChampRounds } from "@/hooks/use-champ-rounds";
import { parseRoundDeadlines, mergeRoundDeadlines, deadlineForStage, playByNudge } from "@/lib/tournaments/round-deadlines";
import { parseMilestones as parseMilestonesForDates } from "@/lib/tournaments/round-definitions";
import { assignFixedSlots, isPlayoffGame, playoffDeadline, playoffKeyForLabel, playoffModeFor, stageModeForGame, stageSchedulingFromChamp, type PlayoffKey } from "@/lib/tournaments/round-plan";
import { ChampLadderSuggestions } from "@/components/tournaments/ChampLadderSuggestions";
import { RequestCorrectionDialog } from "@/components/tournaments/RequestCorrectionDialog";
import { EnterResultDialog } from "@/components/tournaments/EnterResultDialog";
import { CorrectResultDialog } from "@/components/tournaments/CorrectResultDialog";
import { ResetResultDialog } from "@/components/tournaments/ResetResultDialog";
import { EnterResultConfirmDialog } from "@/components/tournaments/EnterResultConfirmDialog";
import { canEnterChampResult } from "@/lib/tournaments/quick-result";
import { isParticipant } from "@/lib/tournaments/self-schedule";
import { looksLikePhone } from "@/lib/member-display";
import { hasKnockoutStage, winnerMemberIds, winnerRows, eliminatedMemberIds } from "@/lib/tournaments/survivors";


import { ScheduleMatchDialog } from "@/components/tournaments/ScheduleMatchDialog";
import { scheduleDraws, slotOnlyDraw, timeSlots, type FixtureSchedule } from "@/lib/tournaments/swiss-positional-draw";
import { appliedRoundPlayBy, resolveFixtureSchedule, stageScheduleIndex } from "@/lib/tournaments/stage-schedule";
import {
  canScheduleFixture,
  canUnscheduleFixture,
  fixtureScheduleState,
  scheduleActionLabel,
  scheduleActionShortLabel,
} from "@/lib/tournaments/fixture-scheduling";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserX, Trophy, Shuffle, RotateCcw, MoreVertical, UserCog, Star, Utensils, Info, Download } from "lucide-react";
import { topRowLabel, downloadStandingsLogPdf, downloadStandingsLogExcel, type StandingsLog, type LogCategory } from "@/lib/tournaments/standings-log-export";
import { getPrintBranding } from "@/lib/tournaments/print-branding";
import { ReplacePlayerDialog } from "@/components/tournaments/ReplacePlayerDialog";

import { assignPools, poolsFromGames, poolStandings, pairNextRound, hintedPairProposals, entityIdForEntry, type Entry as SwissEntry, type Match as SwissMatch } from "@/lib/swiss-pairing";
import { plannedStandingsPools, standingsPoolCount } from "@/lib/tournaments/planned-standings-pools";
import { preDrawEntryOrder } from "@/lib/tournaments/pre-draw-entry-order";
import { isProvisionalSwissSlot, splitFixtures, tabFromParam, type TournamentTab } from "@/lib/tournaments/fixture-split";
import { computeFinalPlacements, placementSlotLabel } from "@/lib/tournaments/final-standings";
import { StructuredEnginePanel } from "@/components/smart-builder/StructuredEnginePanel";
import { buildPlayoffMatches, buildRegisteredPairMap, enforceRegisteredPairs, isPlayoffRowLocked, shouldAutoFillPlayoffs, type StandingEntity } from "@/lib/tournament-playoffs";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

import { getRankRowStyle } from "@/lib/standings-rank-style";
import { rankUnits, gameSetsOf } from "@/lib/tournaments/tie-breaks";
import { divisionGroup } from "@/lib/tournaments/engine-service";
import { swissTable } from "@/lib/tournaments/swiss-standings";
import { buildSwissProgression } from "@/lib/tournaments/swiss-progression-view";
import { usesUitsigMensCChart } from "@/lib/tournaments/swiss-uitsig-mens-c-chart";
import { usesAabbEighteenChart, usesAabbSixteenChart, RIVERSIDE_CLUB_ID } from "@/lib/tournaments/swiss-riverside-aabb-charts";
import { usesUitsigLadiesAChart } from "@/lib/tournaments/swiss-uitsig-ladies-a-chart";
import { SwissProgressionPilotView } from "@/components/tournaments/SwissProgressionPilotView";
import { readRoundHints, type SwissRoundHints } from "@/lib/tournaments/swiss-round-hints";
import { SwissRrFinishStandings } from "@/components/tournaments/SwissRrFinishStandings";
import { rrFinishStandings } from "@/lib/tournaments/swiss-rr-standings";
import { swissRrDisplay } from "@/lib/tournaments/swiss-rr-display";
import { hybridSwissTable, rrFinishOn, RR_FINISH_FROM_ROUND } from "@/lib/tournaments/swiss-rr-finish";
import { rrFinalRanking } from "@/lib/tournaments/rr-final-ranking";
import { uitsigLadiesBRoundLabels } from "@/lib/tournaments/uitsig-ladies-b-round-labels";
import { CategoryFixtureCalendar } from "@/components/tournaments/CategoryFixtureCalendar";
import type { CategoryCalendarFixture } from "@/lib/tournaments/category-calendar";
import { fixtureScoreDetails, fixtureState } from "@/lib/tournaments/club-fixtures";
import { TournamentPlayerInfoNotice } from "@/components/tournaments/TournamentPlayerInfo";
import { SwissPilotBoundary } from "@/components/tournaments/SwissPilotBoundary";
import { RoundRobinCombinedPilotView, RoundRobinPilotView, poolRankTone } from "@/components/tournaments/RoundRobinPilotView";
import type { RRPoolView } from "@/lib/tournaments/round-robin-view";
import { KnockoutBracketView } from "@/components/tournaments/KnockoutBracketView";
import { OverallStandingsPanel } from "@/components/tournaments/OverallStandingsPanel";
import { overallStandings } from "@/lib/tournaments/overall-standings";
import { twoPoolFinalRanking } from "@/lib/tournaments/two-pool-final-ranking";
import { TournamentInteractiveViewer } from "@/components/tournaments/viewer/TournamentInteractiveViewer";
import { rrSeedOrder, buildRoundRobinView, rrCurrentHonours } from "@/lib/tournaments/round-robin-view";
import { plannedPlayoffBracket, overlayRealPlayoffWinners } from "@/lib/tournaments/planned-playoff-bracket";
import { PlannedPlayoffBracketView } from "@/components/tournaments/PlannedPlayoffBracketView";
import { useClubBetaFeature } from "@/hooks/use-club-beta-feature";
import { SwissCurrentPositionsTable } from "@/components/tournaments/SwissPositionGrid";
import { swissStandingsStatus, type SwissStandingsStatus } from "@/lib/tournaments/swiss-round-gate";
import { resolveTieBreaks } from "@/lib/tournaments/structured-persist";
import { historicalPoolStatuses, playoffDisplayStages, playoffResult, structuredProgressHeadline, stageShort, type HistoricalPoolStatus } from "@/lib/tournaments/historical-pool-progress";
import { StandingsAwardsSection } from "@/components/smart-builder/StandingsAwardsSection";
import { MatchDayAccessCard } from "@/components/match-day/MatchDayAccessCard";
import { readStandingsAwards, teamOutcome, individualAwards, fixturesComplete, OUTCOME_LABEL, type OutcomeRow } from "@/lib/tournaments/standings-outcome";
import { structuredMatchups, matchupForGroup, matchupHeading, validateStandingsUnits } from "@/lib/tournaments/structured-matchups";
import { parentProgressionGroups, parentProgressionEnabled, parentFixtureLanes } from "@/lib/tournaments/parent-progression";
import { ParentCategoryProgression, type ParentFixtureDisplay } from "@/components/tournaments/ParentCategoryProgression";
import { rrWhen } from "@/lib/tournaments/round-robin-view";
import { useProjectedChampFixtures } from "@/hooks/use-projected-champ-fixtures";

export interface InlineStandingsData {
  champ: any;
  entries: any[];
  matches: any[];
  rounds: any[];
  arch: any;
}

/** embeddedChampId: render only this tournament's progression/standings body (Riverside Tournaments pilot tab). Same data + logic as the full page. */
export default function ClubChampsView({ inlineStandings, embeddedChampId }: { inlineStandings?: InlineStandingsData; embeddedChampId?: string } = {}) {
  const memberPage = useMemberFrame(), isMobile = useIsMobile();
  const md = useMatchDayDevice();
  const { champId: routeChampId } = useParams<{ champId: string }>();
  const champId = inlineStandings?.champ.id ?? embeddedChampId ?? (md?.kind === "tournament" ? md.competitionId : routeChampId);
  // Diamond League (team) tournaments show team standings only — the
  // per-player league tables don't apply. Shares DiamondStandings' cache key.
  const { data: diamondEvent, isLoading: diamondLoading } = useQuery({
    queryKey: ["team-league-event-for-tournament", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("team_league_events").select("*").eq("tournament_id", champId!).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    enabled: !!champId && !inlineStandings,
  });
  const { activeMember: sessionMember } = useMemberContext();
  const { user: authUser } = useAuth();
  const activeMember = md ? null : sessionMember;
  const myMemberId = activeMember?.id;

  const { data: fetchedChamp, isLoading } = useQuery({
    queryKey: ["club-champ", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs").select("*").eq("id", champId!).single();
      if (error) throw error;
      return (await attachCategoryRenames([data]))[0];
    },
    enabled: !!champId && !inlineStandings,
  });
  const champ = inlineStandings?.champ ?? fetchedChamp;
  const { data: printBranding } = useQuery({
    queryKey: ["tournament-print-branding", champ?.club_id],
    queryFn: () => getPrintBranding(champ?.club_id),
    enabled: !!champ?.club_id,
    staleTime: 5 * 60 * 1000,
  });
  const { data: projectedFixtures = [] } = useProjectedChampFixtures(champ);

  const { data: fetchedEntries = [] } = useQuery({
    queryKey: ["club-champ-entries", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_entries")
        .select(md ? "*" : "*, club_members:club_member_id(id, name, user_id, ladder_position, profiles:user_id(name, avatar_url)), partner:partner_member_id(id, name, ladder_position, profiles:user_id(name))")
        .eq("champ_id", champId!);
      if (error) throw error;
      return hydrateTournamentNames((data || []) as any[]);
    },
    enabled: !!champId && !inlineStandings,
  });
  const entries = inlineStandings?.entries ?? fetchedEntries;

  const { data: fetchedRounds = [] } = useChampRounds(inlineStandings ? null : champId);
  const champRounds = inlineStandings?.rounds ?? fetchedRounds;

  // Architecture discriminator: structured (Beta) tournaments never use the legacy generators below.
  const { data: fetchedArch } = useQuery({
    queryKey: ["club-champ-arch", champId, "category-scoring-v3"],
    queryFn: async () => {
      if (!champId) return null;
      const { data, error } = await fromExt("tournaments").select("builder_architecture,builder_spec,beta_lifecycle,league_scoring_modes,league_points_per_game,league_best_of,start_time,end_time,match_duration_minutes,default_break_minutes,court_ids").eq("id", champId).maybeSingle();
      if (error) throw error;
      return data as { builder_architecture?: string; builder_spec?: any; beta_lifecycle?: any } | null;
    },
    enabled: !!champId && !inlineStandings,
  });
  const arch = inlineStandings?.arch ?? fetchedArch;
  // Organiser round hints: preview only. Saved beside the other Step-by-Step settings; never creates or changes games.
  const saveRoundHints = async (gn: number, hints: SwissRoundHints) => {
    if (!champId) return;
    try {
      const { count, error: countError } = await fromExt("club_champs_matches").select("id", { count: "exact", head: true }).eq("champ_id", champId).eq("group_number", gn);
      if (countError) throw countError;
      if (count) throw new Error("This category already has games, so its rounds can no longer be changed by hints.");
      const { data: t, error: readError } = await fromExt("tournaments").select("beta_lifecycle").eq("id", champId).maybeSingle();
      if (readError) throw readError;
      const bl = (t as any)?.beta_lifecycle;
      if (!bl || typeof bl !== "object") throw new Error("Round hints are not available for this tournament.");
      const all = { ...(bl.round_hints ?? {}) };
      if (Object.keys(hints).length) all[String(gn)] = hints; else delete all[String(gn)];
      const { data: saved, error } = await fromExt("tournaments").update({ beta_lifecycle: { ...bl, round_hints: all } } as any).eq("id", champId).select("id");
      if (error) throw error;
      if (!saved?.length) throw new Error("The hints were not saved. Please check that you may manage this tournament.");
      await qc.invalidateQueries({ queryKey: ["club-champ-arch", champId] });
      toast.success("Round hints saved");
    } catch (e: any) {
      toast.error(e?.message || "Could not save the round hints");
    }
  };
  const isStructured = arch?.builder_architecture === "structured";
  // Organiser contact shown under the tournament name — display only.
  // The club_champs view has no beta_lifecycle; category renames (e.g. "Mixed 2" → "Mixed") live there.
  const labelChamp = useMemo(
    () => (champ ? { ...(champ as any), beta_lifecycle: (champ as any).beta_lifecycle ?? arch?.beta_lifecycle } : champ),
    [champ, arch],
  );
  const organiserMeta = (arch?.beta_lifecycle as any)?.answers?.organiser as { memberId?: string; name?: string } | null | undefined;
  const { data: organiserMember } = useQuery({
    queryKey: ["champ-organiser-contact", champId, organiserMeta?.memberId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_members").select("id,name,phone").eq("id", organiserMeta!.memberId!).maybeSingle();
      if (error) throw error;
      return data as { id: string; name: string; phone: string | null } | null;
    },
    enabled: !!champId && !!organiserMeta?.memberId && !inlineStandings,
  });
  // Stage lookup (id → kind/order) so multi-stage tournaments can split the Swiss log from later-stage logs.
  const { data: stageRows = [] } = useQuery({
    queryKey: ["club-champ-stages", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("tournament_stages").select("id, kind, label, stage_order").eq("tournament_id", champId!);
      if (error) throw error;
      return (data || []) as { id: string; kind: string; label: string | null; stage_order: number }[];
    },
    enabled: !!champId && isStructured && !inlineStandings,
  });
  const stageKindById = useMemo(() => new Map(stageRows.map((s) => [s.id, s.kind])), [stageRows]);
  const stageLabelById = useMemo(() => new Map(stageRows.map((s) => [s.id, s.label ?? s.kind])), [stageRows]);
  // Riverside pilot: read-only Swiss progression view needs BOTH its own switch and the viewer switch.
  const { data: pilotViewerOn = false } = useClubBetaFeature(inlineStandings ? undefined : champ?.club_id, "tournament_viewer_shell");
  const { data: pilotSwissOn = false } = useClubBetaFeature(inlineStandings ? undefined : champ?.club_id, "tournament_swiss_progression_view");
  // Saved per-category scoring lives on the tournaments row; the club_champs
  // row doesn't carry it, so merge (tournament values win) for scoring labels.
  const champForScoring = useMemo(() => ({ ...(champ as any), ...(arch as any) }), [champ, arch]);
  const stageSched = useMemo(() => stageScheduleIndex(arch?.builder_spec), [arch?.builder_spec]);
  const centrallyScheduled = (m: any) =>
    resolveFixtureSchedule(m, {
      stage: (m?.stage_key && stageSched.get(m.stage_key)) || null,
      organiserScheduled: !m?.stage_key && !m?.booking_id && !!m?.scheduled_date && !!m?.scheduled_time &&
        stageModeForGame(m, stageSchedulingFromChamp(champ as any), (champ as any)?.scheduling_mode) === "club",
      rows: champRounds as any[],
    }).mode === "scheduled";
  // Beta "between subcategories" matchups: several entry groups share one set of games.
  const matchups = useMemo(() => (isStructured ? structuredMatchups(arch?.builder_spec) : []), [isStructured, arch?.builder_spec]);

  const { data: fetchedMatches = [] } = useQuery({
    queryKey: ["club-champ-matches", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_matches")
        .select(md ? "*" : "*, player_a:player_a_member_id(id, name, profiles:user_id(name)), player_b:player_b_member_id(id, name, profiles:user_id(name)), partner_a:partner_a_member_id(id, name, profiles:user_id(name)), partner_b:partner_b_member_id(id, name, profiles:user_id(name)), court:court_id(name)")
        .eq("champ_id", champId!)
        .order("scheduled_date")
        .order("scheduled_time");
      if (error) throw error;
      const rows = (data || []) as any[];
      if (md) {
        const named = await hydrateTournamentNames(rows);
        for (const m of named) m.court = md.courts.find((c) => c.id === m.court_id) ?? null;
        return named;
      }
      // Players from other clubs come back blank under club privacy rules;
      // fill their names from the tournament-scoped lookup.
      const needs = rows.some((m) =>
        (m.player_a_member_id && !m.player_a) || (m.player_b_member_id && !m.player_b) ||
        (m.partner_a_member_id && !m.partner_a) || (m.partner_b_member_id && !m.partner_b));
      if (needs) {
        const { data: names } = await rpcExt("tournament_member_names", { p_champ_id: champId });
        const byId = new Map(((names || []) as any[]).map((n) => [n.id, { id: n.id, name: n.name }]));
        for (const m of rows) {
          for (const k of ["player_a", "player_b", "partner_a", "partner_b"]) {
            const id = m[`${k}_member_id`];
            if (id && !m[k] && byId.has(id)) m[k] = byId.get(id);
          }
        }
      }
      return rows;
    },
    enabled: !!champId && !inlineStandings,
    refetchInterval: 5000,
  });
  // Day-by-day planning: the server withholds unreleased games from everyone but organisers,
  // so whatever arrives here may be shown as saved.
  const matches = inlineStandings?.matches ?? fetchedMatches;

  const isDoubles = champ?.match_type === "doubles";

  // Arriving from an invitation accept (`?pay=1`): jump straight to the entry-fee card.
  useEffect(() => {
    if (inlineStandings) return;
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("pay") !== "1") return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById("tournament-register-card");
      tries += 1;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        window.clearInterval(timer);
      } else if (tries > 20) {
        window.clearInterval(timer);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [champId]);


  // Only badge a match LIVE while a marker is actually present (fresh heartbeat).
  const { freshMatchIds, offlineMatchIds } = useChampMarkerLocks(
    (matches as any[]).filter((m: any) => m.status === "in_progress").map((m: any) => m.id),
  );


  // Riverside pilot: club courts for PROPOSED per-match slots (read only).
  const { data: pilotCourts = [] } = useQuery({
    queryKey: ["pilot-swiss-courts", champ?.club_id],
    enabled: !inlineStandings && isTournamentViewPilotClub(champ?.club_id),
    queryFn: async () => {
      const { data } = await supabase.from("courts").select("id, name, active").eq("club_id", champ!.club_id).order("id");
      return (data ?? []).filter((c: any) => c.active !== false && !(c as any).is_external);
    },
  });
  const { data: clubInfo } = useQuery({
    queryKey: ["club-payment-gateway", champ?.club_id],
    queryFn: async () => {
      const { data } = await fromExt("clubs").select("payment_gateway").eq("id", champ!.club_id).maybeSingle();
      return data as { payment_gateway: string | null } | null;
    },
    enabled: !!champ?.club_id && !inlineStandings,
  });

  // Sections on this page open by default only when the club runs a single
  // current tournament; with several championships/leagues running, they stay
  // collapsed so the page stays navigable (uses the shared lifecycle rules).
  const { data: clubChampLifecycle = [] } = useQuery({
    queryKey: ["club-champs-lifecycle-count", champ?.club_id],
    queryFn: async () => {
      const { data } = await fromExt("club_champs")
        .select("id,status,start_date,end_date")
        .eq("club_id", champ!.club_id!);
      return (data || []) as { id?: string; status?: string | null; start_date?: string | null; end_date?: string | null }[];
    },
    enabled: !!champ?.club_id && !inlineStandings,
  });
  const singleCurrentTournament = useMemo(() => {
    const { current } = splitTournamentsByLifecycle(clubChampLifecycle);
    return current.length === 1 && current[0].id === champId;
  }, [clubChampLifecycle, champId]);


  const { data: registrations = [] } = useQuery({
    queryKey: ["club-champ-registrations", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select(md ? "champ_id, id, status, partner_confirmed, club_member_id, partner_member_id, confirmed_at, division_choices, withdrawn_keep_position" : "champ_id, id, status, partner_confirmed, club_member_id, partner_member_id, confirmed_at, division_choices, withdrawn_keep_position, member:club_member_id(id, name, ladder_position, profiles:user_id(name, avatar_url)), partner:partner_member_id(id, name, ladder_position, profiles:user_id(name))")
        .eq("champ_id", champId!)
        .neq("status", "cancelled");
      if (error) throw error;
      const rows = (data || []) as any[];
      if (md) return hydrateTournamentNames(rows);
      if (rows.some((r) => (r.club_member_id && !r.member) || (r.partner_member_id && !r.partner))) {
        const { data: names } = await rpcExt("tournament_member_names", { p_champ_id: champId });
        const byId = new Map(((names || []) as any[]).map((n) => [n.id, { id: n.id, name: n.name }]));
        for (const r of rows) {
          if (r.club_member_id && !r.member && byId.has(r.club_member_id)) r.member = byId.get(r.club_member_id);
          if (r.partner_member_id && !r.partner && byId.has(r.partner_member_id)) r.partner = byId.get(r.partner_member_id);
        }
      }
      return rows;
    },
    enabled: !!champId && !inlineStandings,
  });

  // Admin-only: include cancelled (declined) rows so admins can see who said no
  const { data: allRegistrations = [] } = useQuery({
    queryKey: ["club-champ-registrations-all", champId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_registrations")
        .select("id, status, partner_confirmed, club_member_id, invited_at, confirmed_at, confirmation_source, paid_at, fee_paid_cents, registration_status, fee_status, registration_source, withdrawn_keep_position, member:club_member_id(id, name, profiles:user_id(name))")
        .eq("champ_id", champId!);
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!champId && !inlineStandings && !md,
  });

  // Doubles pairings (names only) so a doubles tournament lists teams, not singles.
  const { data: doublesPairs = [] } = useQuery({
    queryKey: ["champ-pair-list", champId],
    queryFn: async () => {
      const { data, error } = await rpcExt("tournament_pair_list", { p_champ_id: champId });
      if (error) throw error;
      return (Array.isArray(data) ? data : []) as any[];
    },
    enabled: !!champId && !inlineStandings,
  });

  /**
   * Everyone who accepted their entry should be visible in the standings, even
   * before the draw puts them into a division. Accepted registrations that have
   * no entry row yet are shown as provisional rows (all zeros) so members can
   * see who has entered. In a doubles tournament, players who have paired up are
   * listed as the team; anyone still unpaired shows on their own. These rows are
   * display-only: they are never fed to the draw, pool assignment or seeding
   * logic, which keeps using `entries`.
   */
  /**
   * Real entry rows, with the doubles partner filled in from THIS category's pairing
   * (a player may have a different partner per category). One row per team per category.
   */
  const displayEntries = useMemo(
    () => foldDoublesEntries(entries as any[], doublesPairs as any[]),
    [entries, doublesPairs],
  );

  const provisionalEntries = useMemo(() => {
    // Known per category: a player entered in Mens may still be a provisional pair in Mixed.
    const knownKeys = new Set<string>();
    (displayEntries as any[]).forEach((e: any) => {
      const g = Number(e.group_number) || 0;
      if (e.club_member_id) knownKeys.add(`${g}:${e.club_member_id}`);
      if (e.partner_member_id) knownKeys.add(`${g}:${e.partner_member_id}`);
    });
    const fallbackGroup = (entries as any[])[0]?.group_number ?? 1;
    const accepted = new Map<string, any>();
    for (const r of registrations as any[]) {
      if (!r.confirmed_at) continue;
      if (r.status === "cancelled" || r.status === "withdrawn") continue;
      if (r.club_member_id) accepted.set(String(r.club_member_id), r);
    }

    const seen = new Set<string>();
    const out: any[] = [];

    // Pairs first, so both names land on one row.
    for (const p of doublesPairs as any[]) {
      const a = String(p.member_a || "");
      const b = String(p.member_b || "");
      if (!a || !b) continue;
      const pg = Number(p.group_number) || Number(fallbackGroup) || 0;
      const known = { has: (id: string) => knownKeys.has(`${pg}:${id}`) };
      if (known.has(a) || known.has(b) || seen.has(`${pg}:${a}`) || seen.has(`${pg}:${b}`)) continue;
      if (!accepted.has(a) && !accepted.has(b)) continue;
      seen.add(`${pg}:${a}`);
      seen.add(`${pg}:${b}`);
      out.push({
        id: `pair-${p.id}`,
        champ_id: champId,
        club_member_id: a,
        partner_member_id: b,
        group_number: Number(p.group_number) || fallbackGroup,
        order_index: 9000,
        club_members: { id: a, name: p.member_a_name },
        partner: { id: b, name: p.member_b_name },
        is_provisional_entry: true,
      });
    }

    for (const r of registrations as any[]) {
      if (!r.confirmed_at) continue;
      if (r.status === "cancelled" || r.status === "withdrawn") continue;
      const mid = r.club_member_id as string | null;
      const rg = Number(Array.isArray(r.division_choices) ? r.division_choices[0] : null) || fallbackGroup;
      const k = (id: string) => `${Number(rg) || 0}:${id}`;
      if (!mid || knownKeys.has(k(mid)) || seen.has(k(mid))) continue;
      const pid: string | null =
        r.partner_member_id && !knownKeys.has(k(r.partner_member_id)) && !seen.has(k(r.partner_member_id))
          ? r.partner_member_id
          : null;
      seen.add(k(mid));
      if (pid) seen.add(k(pid));
      out.push({
        id: `reg-${r.id}`,
        champ_id: champId,
        club_member_id: mid,
        partner_member_id: pid,
        group_number: rg,
        order_index: 9500,
        club_members: r.member,
        partner: pid ? r.partner : null,
        is_provisional_entry: true,
      });
    }
    return out;
  }, [entries, displayEntries, registrations, doublesPairs, champId]);


  // Entry list used for standings display only (real entries + accepted registrations).
  const standingsEntries = useMemo(
    () => preDrawEntryOrder([...(displayEntries as any[]), ...provisionalEntries], arch?.beta_lifecycle?.answers, matches as any[]),
    [displayEntries, provisionalEntries, arch?.beta_lifecycle?.answers, matches],
  );

  // Use the same regional league index as Allocate players for tied standings.
  // Tournament results still decide the table once matches have been played.
  const averageMemberIds = useMemo(
    () => [...new Set(standingsEntries.map((e: any) => String(e.club_member_id || "")).filter(Boolean))].sort().join(","),
    [standingsEntries],
  );
  const averageSeason = new Date().getFullYear();
  const { data: averageStandings } = useQuery({
    queryKey: ["tournament-league-average-standings", averageMemberIds, averageSeason],
    queryFn: () => loadLeagueAverageStandings(averageMemberIds.split(","), averageSeason),
    enabled: (champ as any)?.handicap_mode === "league_average" && champ?.match_type === "singles" && !!averageMemberIds,
    staleTime: 5 * 60 * 1000,
  });

  // Real league ranks (player_rank from member_league_registrations) for the source leagues.
  // Used to order players within each league group by their actual league position
  // (e.g. Terence = #1 in 7th League) instead of the entry insertion order.
  const sourceLeagueIds: string[] = useMemo(
    () => ((champ as any)?.source_league_ids as string[] | undefined) || [],
    [champ],
  );
  const { data: leagueRanks = [] } = useQuery({
    queryKey: ["club-champ-league-ranks", champId, sourceLeagueIds.join(",")],
    queryFn: async () => {
      if (sourceLeagueIds.length === 0) return [] as any[];
      const { data, error } = await fromExt("member_league_registrations")
        .select("club_member_id, league_id, player_rank")
        .in("league_id", sourceLeagueIds);
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!champId && sourceLeagueIds.length > 0,
  });
  const playerRankByMember = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of leagueRanks as any[]) {
      if (r.player_rank == null) continue;
      const prev = m.get(r.club_member_id);
      if (prev == null || r.player_rank < prev) m.set(r.club_member_id, r.player_rank);
    }
    return m;
  }, [leagueRanks]);



  /**
   * Pulled out by an organiser = knocked out. Their played history stays, but
   * their name is struck through and they contest no further round.
   */
  const withdrawnIds = useMemo(() => withdrawnMemberIds(allRegistrations as any[]), [allRegistrations]);
  const isPulledOut = (row: any) =>
    withdrawnIds.has(String(row?.club_member_id || "")) ||
    (!!row?.partner_member_id && withdrawnIds.has(String(row.partner_member_id)));

  const getPlayerName = (player: any) => {
    const raw = player?.name || player?.profiles?.name;
    return looksLikePhone(raw) ? "Unknown" : raw || "Unknown";
  };

  const getTeamName = (player: any, partner: any) => {
    if (!partner) return getPlayerName(player);
    return `${getPlayerName(player)} & ${getPlayerName(partner)}`;
  };

  /**
   * Doubles is decided per division, not per tournament: a single event can hold
   * a "Doubles Bells" league alongside a "Singles Bells" one. We trust the
   * configured match type, and fall back to the entries themselves (a division
   * whose entries carry partners is a doubles division) so mislabelled setups
   * still show both names of a pair.
   */
  const leagueMatchTypes: Record<string, string> =
    ((champ as any)?.league_match_types as Record<string, string>) || {};
  const isDoublesLeague = (gn: number | null | undefined) => {
    if (isDoubles) return true;
    if (gn == null) return false;
    const cfg = String(leagueMatchTypes[String(gn)] || "").toLowerCase();
    if (cfg === "doubles") return true;
    return (entries as any[]).some(
      (e: any) => e.group_number === gn && !!e.partner_member_id,
    ) || (doublesPairs as any[]).some((p: any) => Number(p.group_number) === Number(gn));
  };


  // Build standings per league (includes substitutes who appear in completed matches but were not in original entries)
  const byeHandling: string = (champ as any)?.bye_handling || "no_match";
  const tournamentFormat = getTournamentFormat((champ as any)?.scoring_mode);
  const standingsColumns = tournamentFormat.standingsColumns;
  const isBells = tournamentFormat.key === "time_capped_points";

  // Chronological sort for per-game point columns
  const sortMatchesChrono = (arr: any[]) =>
    [...arr].sort((a, b) => {
      const aKey = `${a.scheduled_date || "9999-12-31"} ${a.scheduled_time || "23:59:59"} ${String(a.round_number ?? 99).padStart(3, "0")}`;
      const bKey = `${b.scheduled_date || "9999-12-31"} ${b.scheduled_time || "23:59:59"} ${String(b.round_number ?? 99).padStart(3, "0")}`;
      return aKey.localeCompare(bKey);
    });


  const isCrossLeague = (champ as any)?.round_format === "cross_league";

  const leagueFormatsCfg: Record<string, string> = ((champ as any)?.league_formats as Record<string, string>) || {};
  const isSwissMode = (champ as any)?.round_format === "swiss" || (champ as any)?.scoring_mode === "swiss";
  const isSwissForLeague = (gn: number) => {
    const perLeague = leagueFormatsCfg?.[String(gn)];
    if (perLeague) return perLeague === "swiss";
    return isSwissMode;
  };
  const swissPoolsCfg: Record<string, number> = ((champ as any)?.swiss_pools as Record<string, number>) || {};
  /**
   * Is this group's main stage Swiss? Structured tournaments decide per stage from the spec (the
   * legacy `scoring_mode` may still say "standard" and must not decide Swiss ranking); legacy
   * tournaments fall back to their Swiss config. Returns the tie-break order and round count.
   */
  // Per-render: Swiss standings heading status per group, filled by the standings calculation.
  const swissStatusByGroup = new Map<number, SwissStandingsStatus>();
  const swissStageFor = (gn: number): { tieBreaks?: string[]; rounds: number | null; schedule?: any; rrFinish?: any; criteria?: any; swissSequencing?: any } | null => {
    if (isStructured) {
      const spec = arch?.builder_spec;
      const d = (spec?.divisions ?? []).find((x: any) => divisionGroup(spec, x) === gn);
      const st = [...(d?.stages ?? [])].sort((x: any, y: any) => x.order - y.order)[0];
      if (st?.kind !== "swiss") return null;
      // The saved round timeline (Stages & Scheduling) is authoritative for how many rounds are played and
      // each round's week; stale per-stage copies (e.g. 6 rounds, R3–R6 all on one date) must not win.
      const timeline = stageSchedulesForUnit(arch?.beta_lifecycle?.format_plan ?? null, d?.label);
      if (!timeline.length) return { tieBreaks: st.tieBreaks, rounds: st.swissRounds ?? null, schedule: st.schedule ?? null, rrFinish: st.rrFinish ?? null, criteria: resolveTieBreaks(spec, d), swissSequencing: spec.swissSequencing };
      const roundDates = timeline.map((t) => t.deadline ?? t.windows[t.windows.length - 1]?.date ?? null);
      // The stage's own configured Swiss round count wins when set — the timeline can span later
      // follow-up stages too, and those must not inflate the Swiss round count (final standing locks after the Swiss rounds).
      const swissRoundCount = Number(st.swissRounds);
      return { tieBreaks: st.tieBreaks, rounds: Number.isFinite(swissRoundCount) && swissRoundCount > 0 ? swissRoundCount : timeline.length, schedule: { ...(st.schedule ?? {}), roundDates }, rrFinish: st.rrFinish ?? null, criteria: resolveTieBreaks(spec, d), swissSequencing: spec.swissSequencing };
    }
    if (!isSwissForLeague(gn)) return null;
    const r = Number(((champ as any)?.swiss_rounds as Record<string, number> | null)?.[String(gn)]);
    return { rounds: Number.isFinite(r) && r > 0 ? r : null };
  };
  /** Riverside pilot: one tournament-wide PROPOSED per-match slot plan across all Swiss categories (rounds 2+). */
  let pilotSlotsCache: Record<string, FixtureSchedule> | null = null;
  const pilotSlots = (): Record<string, FixtureSchedule> => {
    if (pilotSlotsCache) return pilotSlotsCache;
    const a: any = arch ?? {};
    const groups = [...new Set((entries as any[]).map((e: any) => e.group_number))].filter((gn) => swissStageFor(gn)?.rounds && !isDoublesLeague(gn));
    const draws = groups.map((gn) => slotOnlyDraw(String(gn), (entries as any[]).filter((e: any) => e.group_number === gn).length, swissStageFor(gn)!.rounds!)).filter((d) => !d.issues.length);
    const allowed = (a.court_ids ?? []).map(Number);
    const courts = (pilotCourts as any[]).filter((c) => !allowed.length || allowed.includes(Number(c.id))).map((c) => ({ id: c.id, name: c.name ?? `Court ${c.id}` }));
    const busy = (matches as any[]).filter((m: any) => m.scheduled_date && m.scheduled_time && m.court_id).map((m: any) => ({ date: m.scheduled_date, time: String(m.scheduled_time).slice(0, 5), courtId: m.court_id }));
    // Saved round timeline (Stages & Scheduling) is authoritative: its windows, courts and match length.
    const plan = a.beta_lifecycle?.format_plan ?? null;
    const planStages = stageSchedules(plan);
    const roundWindows: Record<number, Array<{ date: string; from: string; to: string; courtIds: number[] }>> = {};
    planStages.forEach((st, i) => { if (i > 0 && st.mode === "scheduled" && st.windows.length) roundWindows[i + 1] = st.windows; });
    const planCourtIds = [...new Set(planStages.flatMap((st) => st.windows.flatMap((w) => w.courtIds)))];
    const courtsAll = planCourtIds.length ? (pilotCourts as any[]).filter((c) => planCourtIds.includes(Number(c.id))).map((c) => ({ id: c.id, name: c.name ?? `Court ${c.id}` })) : courts;
    const dur = Number(plan?.scheduling?.singles) || Number(a.match_duration_minutes) || 30;
    pilotSlotsCache = scheduleDraws(draws, {
      roundWindows,
      roundDates: Object.fromEntries(draws.map((d) => [d.categoryKey, (swissStageFor(Number(d.categoryKey))?.schedule?.roundDates ?? []).map((x: any, i: number) => (i === 0 ? null : x))])),
      courts: courtsAll, times: timeSlots(a.start_time, a.end_time, dur, Number(a.default_break_minutes) || 0), matchMinutes: dur, restMinutes: Number(plan?.scheduling?.rest ?? a.default_break_minutes) || 0, busy,
    });
    return pilotSlotsCache;
  };
  /** Round number → applied Play by deadline from the live round rows of this category (authoritative). */
  const appliedPlayByFor = (gn: number): Record<number, string> => {
    const out: Record<number, string> = {};
    for (const r of (champRounds as any[]) ?? []) {
      if (r.group_number != null && Number(r.group_number) !== gn) continue;
      const pb = appliedRoundPlayBy(r);
      if (pb && !out[Number(r.round_number)]) out[Number(r.round_number)] = pb;
    }
    // Round settings apply across categories: a round applied in one category governs its sibling rounds too.
    for (const r of (champRounds as any[]) ?? []) { const pb = appliedRoundPlayBy(r); if (pb && !out[Number(r.round_number)]) out[Number(r.round_number)] = pb; }
    return out;
  };
  const pilotSlotsFor = (gn: number) => Object.fromEntries(Object.entries(pilotSlots()).filter(([k]) => k.startsWith(`${gn}:`)).map(([k, v]) => [k.slice(String(gn).length + 1), v]));
  /** Human label for a group's playing format, shown next to the group name so
   * players know whether their category is a round robin, Swiss, etc. */
  const formatLabelFor = (gn: number): string | null =>
    formatLabelForGroup(champ as any, arch, gn);
  /** Round robin divisions can also be split into pools (post-pool playoffs). */
  const isRoundRobinForLeague = (gn: number) => {
    const perLeague = leagueFormatsCfg?.[String(gn)];
    if (perLeague) return ["round_robin", "single_round_robin", "double_round_robin"].includes(perLeague);
    return !isSwissMode && (champ as any)?.round_format !== "knockout";
  };
  // Pools actually generated (structured/Beta tournaments persist pool_number but no swiss_pools config):
  // independent pools always get their own table and positions, never one combined ladder.
  const persistedPoolCount = (gn: number) =>
    Math.max(1, ...((matches as any[]) || [])
      .filter((m: any) => m.group_number === gn && (m.stage || "group") === "group" && m.pool_number != null)
      .map((m: any) => Number(m.pool_number) || 1));
  const savedPoolPicksFor = (gn: number): string[][] | undefined => {
    const answers = arch?.beta_lifecycle?.answers;
    const key = answers?.originalStructure?._unit_keys?.[gn - 1] ?? answers?.categories?.[gn - 1];
    return key ? answers?.poolPicks?.[key] : undefined;
  };
  const hasPoolGamesFor = (gn: number) => (matches as any[]).some(m => m.group_number === gn && (m.stage || "group") === "group");
  const poolCountFor = (gn: number) =>
    isSwissForLeague(gn) || isRoundRobinForLeague(gn)
      ? standingsPoolCount(Number(swissPoolsCfg[String(gn)]), persistedPoolCount(gn), savedPoolPicksFor(gn), hasPoolGamesFor(gn))
      : 1;

  const poolLabel = (p: number) => String.fromCharCode(64 + p); // 1→A, 2→B
  /** Organiser's saved pool name inside ONE category (structured spec), falling back to "Pool A/B…". */
  const poolName = (gn: number, p: number): string => {
    const spec = isStructured ? arch?.builder_spec : null;
    const d = spec?.divisions?.find((x: any) => divisionGroup(spec, x) === gn);
    const saved = d?.poolLabels?.[p - 1] ?? (!hasPoolGamesFor(gn)
      ? arch?.beta_lifecycle?.answers?.originalStructure?.league_pool_names?.[String(gn)]?.[p - 1]
      : undefined);
    return typeof saved === "string" && saved.trim() ? saved.trim() : `Pool ${poolLabel(p)}`;
  };
  // Standings must follow the pool games actually created, not a re-derived split.
  const plannedPoolProjection = (groupNum: number, pc: number, dbl: boolean) => {
    const saved = savedPoolPicksFor(groupNum);
    return plannedStandingsPools(standingsEntries as SwissEntry[], groupNum, dbl, saved, pc,
      hasPoolGamesFor(groupNum));
  };
  const playedPoolMap = (groupNum: number, pc: number, dbl: boolean) =>
    plannedPoolProjection(groupNum, pc, dbl)?.pools ?? poolsFromGames(assignPools(entries as SwissEntry[], groupNum, pc, dbl), entries as SwissEntry[], matches as any[], groupNum, dbl);

  // Resolve a match's pool number. Prefers persisted pool_number, else derives
  // from the pool assignment of player_a's entry (Swiss with >1 pool). Returns
  // null when pools don't apply.
  const resolvePoolNumber = (m: any, groupNum: number): number | null => {
    if (m?.pool_number != null) return m.pool_number as number;
    if (m?.section_number != null) return m.section_number as number;
    const pc = poolCountFor(groupNum);
    if (pc <= 1) return null;
    const memberIds: string[] = [m.player_a_member_id, m.partner_a_member_id, m.player_b_member_id, m.partner_b_member_id].filter(Boolean);
    if (memberIds.length === 0) return null;
    const poolMap = playedPoolMap(groupNum, pc, isDoubles);
    for (const mid of memberIds) {
      const e = (entries as any[]).find(
        (x) => x.group_number === groupNum && (x.club_member_id === mid || x.partner_member_id === mid),
      );
      if (!e) continue;
      const p = poolMap.get(entityIdForEntry(e as SwissEntry, isDoubles));
      if (p) return p;
    }
    return null;
  };


  const getGroupStandings = (groupNum: number, poolNumber?: number | null) => {
    const tournamentFormat = getTournamentFormat((champForScoring as any)?.league_scoring_modes?.[String(groupNum)] ?? (champ as any)?.scoring_mode);
    const isBells = tournamentFormat.key === "time_capped_points";
    // Per-division doubles: a "Doubles Bells" league must list both names.
    const isDoubles = isDoublesLeague(groupNum);
    let groupEntries = standingsEntries.filter((e: any) => e.group_number === groupNum);
    // Pool-scoped filtering (multiple pools per league — Swiss or round robin).
    // Players who have entered but are not yet drawn have no pool, so they are
    // listed under the first pool rather than disappearing.
    if (poolNumber != null && (isSwissForLeague(groupNum) || isRoundRobinForLeague(groupNum))) {
      const poolCount = poolCountFor(groupNum);
      const poolMap = playedPoolMap(groupNum, poolCount, isDoubles);
      groupEntries = groupEntries.filter((e: any) => {
        const p = poolMap.get(entityIdForEntry(e as SwissEntry, isDoubles));
        if (p == null) return e.is_provisional_entry ? poolNumber === 1 : false;
        return p === poolNumber;
      });
    }

    const groupMemberIds = new Set<string>(
      groupEntries.flatMap((e: any) => [e.club_member_id, e.partner_member_id].filter(Boolean) as string[])
    );
    // For cross-league play, a match "belongs" to this league if any of the league's
    // members took part. Otherwise we filter by group_number as before.
    const mu = matchupForGroup(matchups, groupNum);
    const matchBelongsToGroup = (m: any) => {
      if (mu) {
        // Games are stored under the matchup's group; credit only this subcategory's pairs.
        if (m.group_number !== mu.groupNumber) return false;
        return [m.player_a_member_id, m.partner_a_member_id, m.player_b_member_id, m.partner_b_member_id]
          .some((id) => id && groupMemberIds.has(id));
      }
      if (!isCrossLeague) {
        if (m.group_number !== groupNum) return false;
        if (poolNumber != null && resolvePoolNumber(m, groupNum) !== poolNumber) return false;
        return true;

      }
      return (
        groupMemberIds.has(m.player_a_member_id) ||
        groupMemberIds.has(m.player_b_member_id) ||
        (isDoubles && (groupMemberIds.has(m.partner_a_member_id) || groupMemberIds.has(m.partner_b_member_id)))
      );
    };
    // Exclude byes from standings entirely; we'll add walkover credit separately.
    // Play-off / knockout games share the group_number but are NOT pool games —
    // counting them adds a phantom extra game and reshuffles play-off seeding.
    const isPoolStage = (m: any) => (m.stage || "group") === "group";
    const groupMatchesAll = matches.filter(
      (m: any) => matchBelongsToGroup(m) && !m.is_bye && isPoolStage(m),
    );

    // "No result" forfeits (per-league neutral rule) are closed out but must not
    // help or hurt anyone in the standings — or in playoff qualification, which
    // ranks off these same rows.
    const groupMatches = sortMatchesChrono(
      groupMatchesAll.filter((m: any) => m.status === "completed" && !isVoidResult(m)),
    );
    const groupByes = matches.filter(
      (m: any) => matchBelongsToGroup(m) && m.is_bye,
    );
    // For per-game columns, count scheduled slots per pair (completed or not)
    const scheduledForMember = (memberId: string) =>
      sortMatchesChrono(groupMatchesAll).filter((m: any) =>
        m.player_a_member_id === memberId ||
        m.player_b_member_id === memberId ||
        (isDoubles && (m.partner_a_member_id === memberId || m.partner_b_member_id === memberId))
      );

    const computeFor = (memberId: string) => {
      const stats = {
        played: 0, won: 0, lost: 0,
        gamesWon: 0, gamesLost: 0, byes: 0,
        pointsFor: 0, pointsAgainst: 0,
      };
      groupByes.forEach((m: any) => {
        if (m.bye_member_id === memberId || m.player_a_member_id === memberId) stats.byes++;
      });
      groupMatches.forEach((m: any) => {
        tournamentFormat.applyMatchToStats(stats, m, memberId, isDoubles);
      });
      // Per-game points for the member, in chronological order across ALL scheduled matches
      // (so an unplayed slot leaves a gap = '-')
      const gamePoints: (number | null)[] = scheduledForMember(memberId).map((m: any) => {
        if (m.status !== "completed" || isVoidResult(m)) return null;
        const isA =
          m.player_a_member_id === memberId ||
          (isDoubles && m.partner_a_member_id === memberId);
        const a = Number(m.side_a_points) || 0;
        const b = Number(m.side_b_points) || 0;
        return isA ? a : b;
      });
      return { ...stats, gamePoints };
    };

    const buildRow = (stats: ReturnType<typeof computeFor>) => {
      const byeWins = byeHandling === "walkover_win" ? stats.byes : 0;
      const totalPlayed = stats.played + byeWins;
      const totalWon = stats.won + byeWins;
      return {
        ...stats,
        played: totalPlayed,
        won: totalWon,
        gameDiff: stats.gamesWon - stats.gamesLost,
        pointsDiff: stats.pointsFor - stats.pointsAgainst,
        // Standard tournament points: 1 point per game (set) won.
        // e.g. 2-1 win → winner 2 pts / loser 1 pt; 3-0 win → 3 / 0.
        // Byes handled as walkover wins get a full 3-game credit.
        points: tournamentFormat.key === "first_to_target" ? stats.won : isBells ? stats.pointsFor : stats.gamesWon + byeWins * 3,

      };
    };

    const rows = groupEntries.map((e: any) => {
      const stats = computeFor(e.club_member_id);
      // Club ladder position is the single source of truth for club rank.
      // For doubles, a pair takes the stronger (lowest) of its two ladder spots.
      const ladders = [e.club_members?.ladder_position, isDoubles ? e.partner?.ladder_position : null]
        .filter((n: any) => typeof n === "number" && n > 0) as number[];
      return {
        ...e,
        ...buildRow(stats),
        name: isDoubles
          ? (e.partner
              ? getTeamName(e.club_members, e.partner)
              : `${getPlayerName(e.club_members)}${e.is_provisional_entry ? " (awaiting partner)" : ""}`)
          : getPlayerName(e.club_members),
        leaguePlayerRank: playerRankByMember.get(e.club_member_id) ?? null,
        clubLadderRank: ladders.length ? Math.min(...ladders) : null,
      };
    });

    // Add any competitors who played but have no entry row (e.g. late replacements
    // or visitor pairs added after the draw). They are full players, not "subs":
    // rank them alongside everyone else. For doubles we pair them up so they show
    // as a team rather than two single names, and we skip a player whose side
    // partner already has an entry row (their results are counted there).
    // Players entered in ANY league count as known: in cross-league events
    // (e.g. 6th v 7th League) opponents belong to the other league's table and
    // must never be duplicated here as "extra" rows.
    const knownIds = new Set<string>();
    standingsEntries.forEach((e: any) => {
      if (e.club_member_id) knownIds.add(e.club_member_id);
      if (e.partner_member_id) knownIds.add(e.partner_member_id);
    });

    const extraRows = new Map<string, { ids: string[]; names: string[] }>();
    groupMatches.forEach((m: any) => {
      const sides: Array<["a" | "b"]> = [["a"], ["b"]];
      sides.forEach(([side]) => {
        const pid = m[`player_${side}_member_id`];
        const partId = isDoubles ? m[`partner_${side}_member_id`] : null;
        const pObj = m[`player_${side}`];
        const partObj = isDoubles ? m[`partner_${side}`] : null;

        if (isDoubles) {
          const pUnknown = pid && !knownIds.has(pid);
          const partUnknown = partId && !knownIds.has(partId);
          if (!pUnknown && !partUnknown) return;
          // One of the two is an entered player — their team row already covers this match.
          if (!pUnknown || !partUnknown) return;
          const key = [pid, partId].sort().join("|");
          if (!extraRows.has(key)) {
            extraRows.set(key, { ids: [pid, partId], names: [getPlayerName(pObj), getPlayerName(partObj)] });
          }
        } else {
          if (!pid || knownIds.has(pid)) return;
          if (!extraRows.has(pid)) extraRows.set(pid, { ids: [pid], names: [getPlayerName(pObj)] });
        }
      });
    });

    extraRows.forEach((info, key) => {
      const stats = computeFor(info.ids[0]);
      if (stats.played === 0 && stats.byes === 0) return;
      rows.push({
        id: `extra-${key}`,
        club_member_id: info.ids[0],
        partner_member_id: info.ids[1] || null,
        ...buildRow(stats),
        name: info.names.join(" & "),
      } as any);
    });

    // Before any fixture exists, the organiser's saved player board is the Log's ranking.
    if (rows.some((r: any) => r.setupRanked)) {
      const planned = plannedPoolProjection(groupNum, poolCountFor(groupNum), isDoubles);
      return rows.sort((a: any, b: any) => planned
        ? planned.orderOf(a) - planned.orderOf(b)
        : (a.order_index ?? 0) - (b.order_index ?? 0));
    }

    // Swiss stages (structured or legacy): the SAME shared table the next-round pairing uses —
    // match wins, then Buchholz → Sonneborn-Berger (or the stage's configured order), then seed.
    // Games won / game difference stay on the row as information only.
    const swiss = !mu && !isCrossLeague ? swissStageFor(groupNum) : null;
    if (swiss) {
      const keyOf = (r: any) => (isDoubles && r.partner_member_id ? `${r.club_member_id}+${r.partner_member_id}` : r.club_member_id);
      const byMember = new Map<string, string>();
      rows.forEach((r: any) => { byMember.set(r.club_member_id, keyOf(r)); if (r.partner_member_id) byMember.set(r.partner_member_id, keyOf(r)); });
      const seeded = [...groupEntries].sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0)).map(keyOf);
      const seedOrder = [...seeded, ...rows.map(keyOf).filter((k: string) => !seeded.includes(k))];
      const games = [
        ...groupMatches.map((m: any) => ({
          a: byMember.get(m.player_a_member_id) ?? null,
          b: byMember.get(m.player_b_member_id) ?? null,
          winner: m.winner_member_id ? byMember.get(m.winner_member_id) ?? null : null,
          round: Number(m.round_number) || null,
        })).filter((g) => g.a && g.b),
        ...groupByes.filter((m: any) => isPoolStage(m)).map((m: any) => ({ a: byMember.get(m.bye_member_id || m.player_a_member_id) ?? null, b: null, winner: null })).filter((g) => g.a),
      ];
      const table = hybridSwissTable(seedOrder, games, swiss.rrFinish, swiss.tieBreaks);
      const byKey = new Map(table.map((t) => [t.id, t]));
      const swissGames = groupMatchesAll.filter((m: any) => (m.round_number ?? 0) > 0);
      const lastRound = Math.max(0, ...swissGames.map((m: any) => Number(m.round_number) || 0));
      const status = swissStandingsStatus(
        swissGames.map((m: any) => ({
          a: m.player_a_member_id ?? m.bye_member_id ?? null,
          b: m.is_bye ? null : m.player_b_member_id ?? null,
          round: Number(m.round_number) || 1, status: m.status, winner: m.winner_member_id, score: m.score,
        })),
        swiss.rounds ?? lastRound,
      );
      swissStatusByGroup.set(groupNum, status);
      const finished = status.state === "final";
      return rows
        .map((r: any) => {
          const t = byKey.get(keyOf(r));
          return { ...r, points: t?.points ?? 0, won: t?.wins ?? r.won, buchholz: t?.buchholz ?? 0, sonnebornBerger: t?.sonnebornBerger ?? 0, swissPosition: t?.position ?? 1e9, swissInProgress: !finished };
        })
        .sort((a: any, b: any) => a.swissPosition - b.swissPosition);
    }

    // Structured (Beta) pools/round robins: the SAME tie-break engine as play-off qualification, so the
    // table can never show a different order from the one the next stage is built from.
    const spec = isStructured ? arch?.builder_spec : null;
    const sdiv = spec && !mu && !isCrossLeague ? (spec.divisions ?? []).find((d: any) => divisionGroup(spec, d) === groupNum) : null;
    if (sdiv && !isBells) {
      const keyOf = (r: any) => (isDoubles && r.partner_member_id ? `${r.club_member_id}+${r.partner_member_id}` : r.club_member_id);
      const byMember = new Map<string, string>();
      rows.forEach((r: any) => { byMember.set(r.club_member_id, keyOf(r)); if (r.partner_member_id) byMember.set(r.partner_member_id, keyOf(r)); });
      const games = groupMatches.flatMap((m: any) => {
        const a = byMember.get(m.player_a_member_id), b = byMember.get(m.player_b_member_id);
        if (!a || !b) return [];
        const winner = !m.winner_member_id ? null : byMember.get(m.winner_member_id) ?? null;
        return [{ a, b, winner, ...gameSetsOf(m) }];
      });
      const firstStage = [...(sdiv.stages ?? [])].sort((x: any, y: any) => x.order - y.order)[0];
      const saved: string[] = (spec.positionOrders?.[`${sdiv.divisionId}/${firstStage?.id}`]?.[(poolNumber ?? 1) - 1] ?? [])
        .map((u: string) => byMember.get(u.split("+")[0])).filter(Boolean);
      const base = [...rows].sort((a: any, b: any) => (a.clubLadderRank ?? 1e9) - (b.clubLadderRank ?? 1e9) || (a.order_index ?? 0) - (b.order_index ?? 0));
      const ranked = rankUnits(base.map(keyOf), games, resolveTieBreaks(spec, sdiv), saved);
      const pos = new Map(ranked.order.map((k, i) => [k, i]));
      const tied = new Set(ranked.ties.flatMap((t) => t.ids));
      return rows.map((r: any) => ({ ...r, tiedUnresolved: tied.has(keyOf(r)) })).sort((a: any, b: any) => (pos.get(keyOf(a)) ?? 1e9) - (pos.get(keyOf(b)) ?? 1e9));
    }

    const planned = plannedPoolProjection(groupNum, poolCountFor(groupNum), isDoubles);
    if (planned && !rows.some((r: any) => r.played > 0)) {
      return rows.sort((a: any, b: any) => planned.orderOf(a) - planned.orderOf(b));
    }

    // Strategy-driven ranking. When stats are equal (e.g. before any games are
    // played) use the regional average index for league-average handicap events,
    // just as Allocate players does. Other tournaments still use club ladder.
    return rows.sort((a: any, b: any) => {
      const primary = tournamentFormat.rankStandings(a, b);
      if (primary !== 0) return primary;
      if ((champ as any)?.handicap_mode === "league_average" && !isDoubles) {
        const aa = averageStandings?.get(a.club_member_id)?.index ?? Number.MAX_SAFE_INTEGER;
        const ab = averageStandings?.get(b.club_member_id)?.index ?? Number.MAX_SAFE_INTEGER;
        if (aa !== ab) return aa - ab;
        // Unknown averages stay at the bottom, not ranked by the host club ladder.
        return (a.order_index ?? 0) - (b.order_index ?? 0);
      }
      const la = a.clubLadderRank ?? Number.MAX_SAFE_INTEGER;
      const lb = b.clubLadderRank ?? Number.MAX_SAFE_INTEGER;
      if (la !== lb) return la - lb;
      const ra = a.leaguePlayerRank ?? Number.MAX_SAFE_INTEGER;
      const rb = b.leaguePlayerRank ?? Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return (a.order_index ?? 0) - (b.order_index ?? 0);
    });
  };


  // Renders a standings <table>. Reused across My-Fixtures and All-Leagues views.
  const renderStandingsTable = (standings: any[], opts?: { highlightMe?: boolean; poolLabels?: Map<string, string>; historical?: boolean; statuses?: Map<string, HistoricalPoolStatus>; koStatus?: boolean; plain?: boolean; pilotPoolColours?: boolean; complete?: boolean }) => {
    // The member design: the same rank colours, but soft ones, and none before the first result.
    if (memberPage && !opts?.historical && !opts?.koStatus && !opts?.plain) opts = { ...opts, pilotPoolColours: true };
    const maxGames = Math.max(0, ...standings.map((s: any) => s.gamePoints?.length || 0));
    const highlightMe = opts?.highlightMe !== false;
    const poolLabels = opts?.poolLabels;
    const poolFor = (s: any): string | null =>
      poolLabels
        ? poolLabels.get(s.club_member_id) || (s.partner_member_id ? poolLabels.get(s.partner_member_id) : null) || null
        : null;
    const showPool = !!poolLabels && standings.some((s) => !!poolFor(s));
    // Everyone who played is a competitor.
    const competitors = standings;
    const allPlayed = competitors.length > 1 && competitors.every((s: any) => (s.played || 0) > 0);
    const anyPlayed = standings.some((s: any) => (s.played || 0) > 0);
    const hasProgress = opts?.plain ? false : opts?.koStatus ? !!opts.statuses : opts?.historical && Array.from(opts.statuses?.values() ?? []).some((status) => status.eliminated || status.label);

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="pb-2 font-medium w-7">#</th>
              <th className="pb-2 font-medium">
                {isDoubles || standings.some((s: any) => !!s.partner_member_id) ? "Team" : "Player"}
              </th>
              {showPool && <th className="pb-2 font-medium text-center w-10" title="Pool / section">Pool</th>}

              {isBells ? (
                <>
                  <th className="pb-2 font-medium text-center w-10" title="Games played">GP</th>
                  <th className="pb-2 font-medium text-center w-10" title="Games won">W</th>
                  <th className="pb-2 font-medium text-center w-10" title="Games lost">L</th>
                  <th className="pb-2 font-medium text-center w-10" title="Points for (scored) — used for ranking">PF</th>
                  <th className="pb-2 font-medium text-center w-10" title="Points against (conceded)">PA</th>
                  <th className="pb-2 font-medium text-center w-10" title="Points difference">+/-</th>
                  {Array.from({ length: maxGames }).map((_, gi) => (
                    <th key={`g${gi}`} className="pb-2 font-medium text-center text-muted-foreground w-9" title={`Game ${gi + 1} points scored`}>G{gi + 1}</th>
                  ))}
                </>
              ) : (
                <>
                  <th className="pb-2 font-medium text-center w-10">P</th>
                  <th className="pb-2 font-medium text-center w-10">W</th>
                  <th className="pb-2 font-medium text-center w-10">L</th>
                  {!opts?.koStatus && standingsColumns.map((col) => (
                    <th key={col.key} className="pb-2 font-medium text-center w-10" title={col.title}>{col.label}</th>
                  ))}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {standings.map((s: any, i: number) => {
              const isMe = highlightMe && myMemberId && (s.club_member_id === myMemberId || s.partner_member_id === myMemberId);
              const rowStyle = getRankRowStyle(i, competitors.length);
              const tinted = !!opts?.pilotPoolColours || !(opts?.historical || opts?.koStatus || (opts?.plain && !anyPlayed));
              const isWinner = !opts?.koStatus && allPlayed && i === 0;
              const isLast = !opts?.koStatus && allPlayed && i === competitors.length - 1;
              const progress = opts?.statuses?.get(s.club_member_id) ?? (s.partner_member_id ? opts?.statuses?.get(s.partner_member_id) : undefined);
              return (
                <Fragment key={s.id}>
                <tr key={s.id} data-pool-tone={opts?.pilotPoolColours ? poolRankTone(i, competitors.length) : undefined} data-provisional={opts?.pilotPoolColours && !anyPlayed ? "true" : undefined} style={opts?.pilotPoolColours || opts?.historical || opts?.koStatus || (opts?.plain && !anyPlayed) ? undefined : rowStyle} className={cn(
                  "border-b border-border/30",
                  opts?.pilotPoolColours && "riverside-pool-rank",
                  hasProgress && (progress?.eliminated ? "bg-pool-eliminated" : "bg-pool-survivor"),
                  isMe && "font-semibold ring-2 ring-inset ring-primary/60"
                )}>
                  <td className={cn("py-2 tabular-nums", !opts?.pilotPoolColours && "text-muted-foreground")}>{i + 1}</td>
                  <td className="py-2 font-medium min-w-24">
                    <span className={cn((isPulledOut(s) || progress?.eliminated) && "line-through decoration-2", opts?.koStatus && progress?.eliminated ? "text-destructive" : (isPulledOut(s) || progress?.eliminated) && "text-muted-foreground")}>{s.name}</span>
                    {isPulledOut(s) && <Badge variant="outline" className="text-[9px] ml-1">Withdrawn</Badge>}
                    {isMe && <Badge variant="secondary" className="text-[9px] ml-1">You</Badge>}{isWinner && !isPulledOut(s) && (s.swissInProgress ? <Badge variant="outline" className="text-[9px] ml-1 whitespace-nowrap" title="Swiss rounds still to play — the winner is decided after the last round">Current leader</Badge> : opts?.complete === false ? <Badge variant="outline" className="text-[9px] ml-1 whitespace-nowrap" title="Games still to play — the winner is decided once every game is finished">{topRowLabel({ complete: false })}</Badge> : <Badge variant="secondary" className="text-[9px] ml-1 whitespace-nowrap">🏆 {topRowLabel({ complete: true, historical: opts?.historical })}</Badge>)}{!opts?.historical && isLast && <Badge variant="outline" className="text-[9px] ml-1">Last</Badge>}
                    {progress?.label && <span className="block text-[10px] font-normal text-muted-foreground no-underline leading-tight mt-0.5">{progress.label}</span>}
                  </td>
                  {showPool && (
                    <td className="py-2 text-center">
                      <Badge variant="outline" className="text-[10px]">{poolFor(s) || "–"}</Badge>
                    </td>
                  )}

                  {isBells ? (
                    <>
                      <td className="py-2 text-center tabular-nums">{s.played}</td>
                      <td className="py-2 text-center tabular-nums">{s.won}</td>
                      <td className="py-2 text-center tabular-nums">{s.lost}</td>
                      <td className="py-2 text-center font-semibold tabular-nums">{s.pointsFor}</td>
                      <td className="py-2 text-center tabular-nums">{s.pointsAgainst}</td>
                      <td className="py-2 text-center tabular-nums">{s.pointsDiff > 0 ? `+${s.pointsDiff}` : s.pointsDiff}</td>
                      {Array.from({ length: maxGames }).map((_, gi) => {
                        const v = s.gamePoints?.[gi];
                        return (
                          <td key={`g${gi}`} className="py-2 text-center tabular-nums text-muted-foreground">
                            {v == null ? "–" : v}
                          </td>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <td className="py-2 text-center">{s.played}</td>
                      <td className="py-2 text-center">{s.won}</td>
                      <td className="py-2 text-center">{s.lost}</td>
                      {!opts?.koStatus && standingsColumns.map((col) => (
                        // On rank-tinted rows, muted text fails contrast — inherit the row's readable colour instead.
                        <td key={col.key} className={cn("py-2 text-center", tinted ? col.cellClassName?.replace("text-muted-foreground", "") : col.cellClassName)}>{col.render(s)}</td>
                      ))}
                    </>
                  )}
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  // Knockout pools (sections) for a division, derived from the draw itself —
  // entries carry no section, the match rows do.
  const koPoolsFor = (gn: number) => divisionPools(matches as any[], gn);

  /**
   * Standings answer "who is still active?". A player knocked out of THIS
   * division drops off its table (their matches stay in Results and the draw);
   * the same player stays untouched in every other division they entered.
   */
  const renderKnockoutStandings = (gn: number) => {
    // A round robin with later play-offs keeps its normal points table — the
    // play-off placeholders must never hijack the standings.
    const hasGroupStage = (matches as any[]).some(
      (m: any) => Number(m.group_number) === Number(gn) && ["group", "pool", "league"].includes(String(m.stage || "")),
    );
    if (hasGroupStage) return null;
    // Configured pools (saved allocation) are the stable display boundary for
    // every Pools + Knockout category, played or not. Status is result-only.
    const kdiv = isStructured ? arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn) : null;
    const kstage = kdiv?.stages?.find((st: any) => st.kind === "knockout" && Array.isArray(st.poolMembers) && st.poolMembers.length > 1);
    if (kstage) {
      const { pools: cpools } = configuredKnockoutPools(kstage.poolMembers, matches as any[], gn);
      const allRows = getGroupStandings(gn);
      return (
        <div className="space-y-4">
          {cpools.map((pool) => {
            const inPool = (r: any) => pool.memberIds.includes(r.club_member_id) || (r.partner_member_id && pool.memberIds.includes(r.partner_member_id));
            // Knockout P/W/L from completed, non-bye knockout games of this division only.
            const koDone = (matches as any[]).filter((m: any) => Number(m.group_number) === Number(gn) && ["ko", "playoff_sf", "playoff_final"].includes(String(m.stage || "")) && !m.is_bye && m.status === "completed" && m.winner_member_id);
            const rows = allRows.filter(inPool).map((r: any) => {
              const mine = koDone.filter((m: any) => [m.player_a_member_id, m.player_b_member_id, m.partner_a_member_id, m.partner_b_member_id].includes(r.club_member_id));
              const won = mine.filter((m: any) => m.winner_member_id === r.club_member_id || (r.partner_member_id && m.winner_member_id === r.partner_member_id)).length;
              return { ...r, played: mine.length, won, lost: mine.length - won };
            }).sort((a: any, b: any) => {
              const ix = (r: any) => { const i = pool.memberIds.indexOf(r.club_member_id); return i >= 0 ? i : pool.memberIds.indexOf(r.partner_member_id); };
              return ix(a) - ix(b);
            });
            const statuses = new Map<string, HistoricalPoolStatus>();
            rows.forEach((r: any) => {
              const out = pool.eliminatedIds.includes(r.club_member_id) || (r.partner_member_id && pool.eliminatedIds.includes(r.partner_member_id));
              statuses.set(r.club_member_id, { eliminated: !!out, label: out ? "Eliminated" : null });
            });
            const outCount = rows.filter((r: any) => statuses.get(r.club_member_id)?.eliminated).length;
            return (
              <CollapsibleSection
                key={pool.index}
                className="space-y-2"
                defaultOpen
                header={
                  <>
                    <Badge variant="outline" className="text-xs font-semibold">Pool {pool.letter}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {rows.length - outCount} still in{outCount > 0 ? ` · ${outCount} eliminated` : ""}
                    </span>
                  </>
                }
              >
                {rows.length > 0
                  ? renderStandingsTable(rows, { statuses, koStatus: true })
                  : <p className="text-xs text-muted-foreground italic">No players in this pool.</p>}
              </CollapsibleSection>
            );
          })}
        </div>
      );
    }
    const pools = koPoolsFor(gn).filter((p) => p.entrantIds.length > 0);
    if (pools.length === 0) return null;
    const all = getGroupStandings(gn);
    const multi = pools.filter((p) => p.section > 0).length > 1;
    // Once the play-off (section 0) exists, decided pools are history — show
    // them collapsed so the standings focus on who is still playing.
    const playoffStarted = pools.some((p) => p.section === 0);
    // Everyone still alive in the division, whatever pool they came from. The
    // play-off board must show every survivor — including a pool winner who is
    // waiting for their next opponent and has not played a play-off match yet.
    const divisionAlive = new Set<string>(
      pools.filter((p) => p.section !== 0).flatMap((p) => p.activeIds),
    );
    pools
      .filter((p) => p.section === 0)
      .forEach((p) => p.activeIds.forEach((id) => divisionAlive.add(id)));
    pools.forEach((p) => {
      if (p.section === 0) return;
      p.eliminated.forEach((e) => divisionAlive.delete(e.memberId));
    });

    return (
      <div className="space-y-4">
        {pools.map((pool) => {
          const inPool = (r: any) =>
            pool.entrantIds.includes(r.club_member_id) ||
            (r.partner_member_id && pool.entrantIds.includes(r.partner_member_id));
          const active =
            pool.section === 0
              ? all.filter((r: any) => divisionAlive.has(r.club_member_id))
              : all.filter(
                  (r: any) => inPool(r) && pool.activeIds.includes(r.club_member_id),
                );
          const out = pool.eliminated.length;
          const title = pool.section === 0 ? "Finals" : multi ? `Pool ${pool.letter}` : "Draw";
          return (
            <CollapsibleSection
              key={pool.section}
              className="space-y-2"
              defaultOpen={!(playoffStarted && pool.section !== 0 && pool.complete)}
              header={
                <>
                  <Badge variant="outline" className="text-xs font-semibold">{title}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {active.length} still in · {pool.matchesDone}/{pool.matchesTotal} matches played
                  </span>
                  {pool.complete && (
                    <Badge className="text-[10px]">
                      {pool.qualifierIds.length === 1 ? "Pool decided" : "Pool complete"}
                    </Badge>
                  )}
                  {/* Only advertise a pool winner who is still in the division —
                      a pool winner beaten in the play-off is out and must not
                      keep appearing as "Winner". */}
                  {pool.complete && pool.survivingQualifierIds.length > 0 && (
                    <Badge variant="secondary" className="text-[10px]">
                      {pool.survivingQualifierIds.length === 1 ? "Winner" : "Qualified"}:{" "}
                      {pool.survivingQualifierIds
                        .map((id) => all.find((r: any) => r.club_member_id === id)?.name || "—")
                        .join(", ")}
                    </Badge>
                  )}
                </>
              }
            >
              {active.length > 0 ? renderStandingsTable(active) : (
                <p className="text-xs text-muted-foreground italic">No active players left in this pool.</p>
              )}
              {out > 0 && (
                <p className="text-[11px] text-muted-foreground italic">
                  {out} eliminated — results kept in the draw and Results.
                </p>
              )}
            </CollapsibleSection>
          );
        })}
      </div>
    );
  };

  // Renders either a single standings table for a league, or one table per pool
  // (Swiss with multiple pools, or knockout sections). Pool headers appear as
  // "Pool A", "Pool B" etc.
  // Riverside Swiss pilot: models built while rendering standings, reused on the Results tab (same data, no recalculation).
  const pilotSwissModels: Record<number, any> = {};
  // Standard read-only round-robin view for every club, from the same saved matches.
  const rrPilotOn = (gn: number) => !swissStageFor(gn) && !isSwissForLeague(gn) && isRoundRobinForLeague(gn) && !matchupForGroup(matchups, gn);
  /** A log's "Winner" is only final once every pool game of that log is finished (display only). */
  const logComplete = (gn: number, pn: number | null) => fixturesComplete((matches as any[]).filter((m: any) =>
    m.group_number === gn && (m.stage || "group") === "group" && (pn == null || poolCountFor(gn) <= 1 || resolvePoolNumber(m, gn) === pn)));
  /** Read-only round-robin pool views for one category, from the saved matches. */
  const rrPoolViewsFor = (gn: number): { pn: number; view: RRPoolView }[] => {
    const pc = poolCountFor(gn);
    const gm = (matches as any[]).filter((m: any) => m.group_number === gn && (m.stage || "group") === "group");
    const rrDivision = isStructured ? arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn) : null;
    const rrStage = rrDivision?.stages?.find((s: any) => s.kind === "round_robin");
    const bells = ((champForScoring as any)?.league_scoring_modes?.[String(gn)] ?? (champ as any)?.scoring_mode) === "time_capped_points";
    return Array.from({ length: pc }, (_, i) => i + 1).map((pn) => {
      const rows = getGroupStandings(gn, pc > 1 ? pn : null) as any[];
      const pm = gm.filter((m: any) => pc <= 1 || resolvePoolNumber(m, gn) === pn);
      if (!pm.length) return null;
      // Partners resolve to their existing team row; display mapping only.
      const byMember = new Map<string, string>();
      rows.forEach((r: any) => {
        byMember.set(r.club_member_id, r.club_member_id);
        if (r.partner_member_id) byMember.set(r.partner_member_id, r.club_member_id);
      });
      const unit = (id: string | null | undefined) => id ? byMember.get(id) ?? id : null;
      const poolMatches = pm.map((m: any) => ({ id: m.id, round: m.round_number ?? null, a: unit(m.player_a_member_id ?? m.bye_member_id), b: m.is_bye ? null : unit(m.player_b_member_id), winner: unit(m.winner_member_id), score: m.score, gameScores: m.game_scores, sideAPoints: m.side_a_points, sideBPoints: m.side_b_points, forfeitMemberId: unit(m.forfeit_member_id), status: m.status, isBye: !!m.is_bye, date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, playBy: m.play_by }));
      const view = buildRoundRobinView({
        players: rows.map((r: any) => ({ id: r.club_member_id, name: r.name })),
        rankOrder: rows.map((r: any) => r.club_member_id),
        seedOrder: rrSeedOrder(poolMatches, rows.map((r: any) => r.club_member_id)),
        matches: poolMatches,
        stageRoundCount: rrStage?.schedule?.roundDates?.length,
        pointsScoring: bells,
      });
      return { pn, view };
    }).filter((p): p is { pn: number; view: RRPoolView } => !!p);
  };
  const renderRoundRobinPilot = (gn: number) => {
    if (!rrPilotOn(gn)) return null;
    const pc = poolCountFor(gn);
    const gm = (matches as any[]).filter((m: any) => m.group_number === gn && (m.stage || "group") === "group");
    const rrDivision = isStructured ? arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn) : null;
    const rrStage = rrDivision?.stages?.find((s: any) => s.kind === "round_robin");
    const bells = ((champForScoring as any)?.league_scoring_modes?.[String(gn)] ?? (champ as any)?.scoring_mode) === "time_capped_points";
    // Quick events only (Bells, or a round robin played within a week): show the current champion leader / wooden spooner.
    const spanDays = (champ as any)?.start_date && (champ as any)?.end_date ? (new Date((champ as any).end_date).getTime() - new Date((champ as any).start_date).getTime()) / 86400000 : null;
    const quickHonours = bells || (spanDays != null && spanDays >= 0 && spanDays <= 7);
    if (!gm.length) return null;
    // Round robin finished (or play-offs running): play-offs go on top, pool results move below.
    const rrDone = gm.every((m: any) => m.is_bye || !!m.winner_member_id || m.status === "completed") || (matches as any[]).some((m: any) => m.group_number === gn && (m.stage || "group") !== "group");
    return (
      <SwissPilotBoundary fallback={null}>
        <div className="flex flex-col gap-4">
          {(() => {
            const poolViews = rrPoolViewsFor(gn);
            // Several pools share one set of colour-banded round tables; a single pool keeps its own view.
            if (poolViews.length > 1) {
              return <RoundRobinCombinedPilotView title={getGroupLabel(labelChamp, gn)} pools={poolViews.map((p) => ({ view: p.view, group: p.pn, groupLabel: poolName(gn, p.pn) }))} calendar={renderCategoryCalendar(gn)} honours={quickHonours} />;
            }
            return poolViews.map((p) => <RoundRobinPilotView key={p.pn} title={getGroupLabel(labelChamp, gn)} view={p.view} showSlots withCalendar calendar={renderCategoryCalendar(gn)} group={p.pn} groupLabel={getGroupLabel(labelChamp, gn)} honours={quickHonours} />);
          })()}
          {(() => {
            // Play-offs after the pools (quarterfinals → final) as a knockout draw below the pool logs.
            const ko = (matches as any[]).filter((m: any) => m.group_number === gn && (m.stage === "ko" || String(m.stage ?? "").startsWith("playoff_")));
            const playoffMade = (matches as any[]).some((m: any) => m.group_number === gn && (m.stage || "group") !== "group");
            // The approved pool-to-play-off bracket stays the view even once real play-off games exist
            // (display only); the generic knockout draw is only a fallback when no planned play-offs exist.
            const plannedRowsNow = plannedPlayoffBracket((arch?.beta_lifecycle?.format_plan ? { ...arch.beta_lifecycle.format_plan, originalStructure: arch.beta_lifecycle.format_plan.originalStructure ?? arch?.beta_lifecycle?.answers?.originalStructure } : arch?.beta_lifecycle?.answers ?? null), unitKeyOf(rrDivision?.label ?? champ?.group_labels?.[String(gn)] ?? ""), pc, null);
            if (!ko.length && playoffMade && !plannedRowsNow.length) return null;
            if (!ko.length || plannedRowsNow.length) {
              // Planned play-offs shown upfront: positions until the round robin is complete, then names.
              const plan = (arch?.beta_lifecycle?.format_plan ? { ...arch.beta_lifecycle.format_plan, originalStructure: arch.beta_lifecycle.format_plan.originalStructure ?? arch?.beta_lifecycle?.answers?.originalStructure } : arch?.beta_lifecycle?.answers ?? null);
              const done = gm.every((m: any) => m.is_bye || !!m.winner_member_id || m.status === "completed");
              const live = Array.from({ length: Math.max(1, pc) }, (_, i) => (getGroupStandings(gn, pc > 1 ? i + 1 : null) as any[]).map((r: any) => r.name as string));
              const standings = done ? live : null;
              const rows = overlayRealPlayoffWinners(plannedPlayoffBracket(plan, unitKeyOf(rrDivision?.label ?? champ?.group_labels?.[String(gn)] ?? ""), pc, standings), ko);
              if (!rows.length) return null;
              const firstStage = rows.filter((r) => r.stage === rows[0].stage);
              const pairingSet = firstStage.some((r) => r.sides.some((s) => s.pool || s.rank != null));
              const perPoolMax = (L: string) => Math.max(0, ...firstStage.flatMap((r) => r.sides).filter((s) => (s.pool ?? "A") === L && s.rank != null).map((s) => s.rank as number));
              const fallbackQ = Math.ceil((firstStage.length * 2) / Math.max(1, pc));
              const poolCards = live.map((names, i) => {
                const L = String.fromCharCode(65 + i);
                return { pool: L, title: pc > 1 ? poolName(gn, i + 1) : getGroupLabel(labelChamp, gn), names, qualifiers: pairingSet ? perPoolMax(L) : fallbackQ };
              });
              return (
                <div className={cn("space-y-2 rounded-lg border p-3", rrDone && "order-first", rrDone ? "border-primary" : "border-border")} data-testid={`planned-playoffs-${gn}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-sm font-semibold">{getGroupLabel(labelChamp, gn)} · Play-offs</div>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", done ? "bg-success/20 text-success" : "bg-muted text-muted-foreground")}>{done ? "Pool games complete" : "Pools in progress"}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {!pairingSet
                      ? "Who plays whom in the first play-off round isn't chosen yet (\"Decide pairing later\"). Choose a pairing, e.g. Pool crossover, in the play-off settings and the qualifiers fill in here."
                      : done ? "Qualifiers confirmed from the final pool standings." : "Pool standings are live; each play-off game fills in as soon as both its places are certain."}
                  </div>
                  <PlannedPlayoffBracketView rows={rows} pools={poolCards} confirmed={done && pairingSet} champion={(() => {
                    const fin = ko.find((m: any) => String(m.stage_label ?? "").toLowerCase().replace(/[^a-z]/g, "") === "final" && m.winner_member_id);
                    if (!fin) return null;
                    return fin.winner_member_id === fin.player_a_member_id ? fin.player_a?.name ?? null : fin.player_b?.name ?? null;
                  })()} />
                </div>
              );
            }
            const koNames: Record<string, string> = {};
            for (let pn = 1; pn <= Math.max(1, pc); pn++) for (const r of getGroupStandings(gn, pc > 1 ? pn : null) as any[]) if (r.club_member_id) koNames[r.club_member_id] = r.name;
            ko.forEach((m: any) => { if (m.player_a_member_id && m.player_a?.name) koNames[m.player_a_member_id] ??= m.player_a.name; if (m.player_b_member_id && m.player_b?.name) koNames[m.player_b_member_id] ??= m.player_b.name; });
            const rank = (l: string) => { const x = l.toLowerCase(); return x.includes("16") ? 0 : x.includes("quarter") ? 1 : x.includes("semi") ? 2 : x.includes("final") ? 3 : 4; };
            const order = [...new Set(ko.map((m: any) => m.stage_label ?? "Play-offs"))].sort((a: any, b: any) => rank(a) - rank(b));
            return (
              <div className={cn("space-y-2", rrDone && "order-first")} data-testid={`pool-playoffs-${gn}`}>
                <div className="text-xs text-muted-foreground">Play-offs — from the final pool standings. Winners move on until the final.</div>
                <TournamentInteractiveViewer title={`${getGroupLabel(labelChamp, gn)} · Play-offs — knockout draw`} inlineHeight={460} defaultFit="none" wheelZoom="direct">
                  <KnockoutBracketView title={`${getGroupLabel(labelChamp, gn)} · Play-offs`} names={koNames} seedOf={() => null}
                    matches={ko.map((m: any) => ({ id: m.id, round: m.stage_label ? order.indexOf(m.stage_label) + 1 : (m.round_number ?? 1), slot: m.bracket_position ?? null, bracket: null, a: m.player_a_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null, winner: m.winner_member_id ?? null, score: m.score, date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, thirdPlace: m.stage_label === "3rd place" }))} />
                </TournamentInteractiveViewer>
                {(() => {
                  // Overall order: play-offs, then pool finish (A1, B1, A2, B2 …).
                  const per = Array.from({ length: Math.max(1, pc) }, (_, i) => (getGroupStandings(gn, pc > 1 ? i + 1 : null) as any[]).map((r: any) => r.club_member_id).filter(Boolean));
                  const seedOrder: string[] = [];
                  for (let k = 0; k < Math.max(0, ...per.map((x) => x.length)); k++) for (const p of per) if (p[k]) seedOrder.push(p[k]);
                  const os = overallStandings(seedOrder, ko.filter((m: any) => m.stage_label !== "3rd place").map((m: any) => ({ bracket: 1, round: m.stage_label ? order.indexOf(m.stage_label) + 1 : (m.round_number ?? 1), a: m.player_a_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null, winner: m.winner_member_id ?? null })));
                  return <OverallStandingsPanel title={getGroupLabel(labelChamp, gn)} rows={os.rows} complete={os.complete} names={koNames} clubId={champ.club_id} canManage={canManage} tournamentId={champ.id} groupNumber={gn} />;
                })()}
              </div>
            );
          })()}
        </div>
      </SwissPilotBoundary>
    );
  };
  const renderGroupStandings = (gn: number) => {
    const ko = renderKnockoutStandings(gn);
    if (ko) return ko;
    const pc = poolCountFor(gn);
    // Pool / section badge per player, derived from the matches they appear in,
    // so a single stacked table still shows who sits in which pool.
    const poolLabels = new Map<string, string>();
    (matches as any[]).forEach((m: any) => {
      if (!isCrossLeague && m.group_number !== gn) return;
      const p = resolvePoolNumber(m, gn);
      if (p == null) return;
      [m.player_a_member_id, m.partner_a_member_id, m.player_b_member_id, m.partner_b_member_id]
        .filter(Boolean)
        .forEach((mid: string) => {
          if (!poolLabels.has(mid)) poolLabels.set(mid, poolLabel(p));
        });
    });
    // Between-group round robins (e.g. League A v League B) are tables, not knockouts:
    // no active/eliminated colouring; rank tint only once results exist.
    if (matchupForGroup(matchups, gn)) return renderStandingsTable(getGroupStandings(gn), { poolLabels, plain: true });
    if (pc <= 1 || isCrossLeague) {
      const specDivision = isStructured ? arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn) : null;
      const rows = getGroupStandings(gn);
      const statuses = specDivision ? historicalPoolStatuses(specDivision, (matches as any[]).filter((m: any) => m.group_number === gn), rows.map((r: any) => ({ memberId: r.club_member_id, partnerId: r.partner_member_id }))) : undefined;
      // Swiss groups keep the live rank heat colours (and the Current leader /
      // Winner badge logic) even in structured tournaments — they are ongoing,
      // not historical pools. Round robin divisions get the same treatment
      // while any of their matches are still unplayed; only once every match
      // is decided does the table become a historical (untinted) final.
      const divisionDone = fixturesComplete((matches as any[]).filter((m: any) => m.group_number === gn));
      const classic = renderStandingsTable(rows, { poolLabels, historical: !!specDivision && !swissStageFor(gn) && divisionDone, statuses, complete: logComplete(gn, null) });
      const swissSt = swissStageFor(gn);
      if (!swissSt || !pilotViewerOn || !pilotSwissOn || isDoublesLeague(gn)) return classic;
      const gEntries = ((rows.some((r: any) => r.setupRanked) ? standingsEntries : entries) as any[]).filter((e: any) => e.group_number === gn).sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0));
      const names: Record<string, string> = {};
      const withdrawnIds = new Set((registrations as any[]).filter((r: any) => r.withdrawn_keep_position).map((r: any) => r.club_member_id));
      rows.forEach((r: any) => { names[r.club_member_id] = withdrawnIds.has(r.club_member_id) ? `${r.name} (withdrawn – bye)` : r.name; });
      const toProgressionMatch = (m: any) => ({
        id: m.id, round: Number(m.round_number),
        a: m.player_a_member_id ?? m.bye_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null,
        winner: m.winner_member_id, isBye: !!m.is_bye, status: m.status, score: m.score,
        sideAPoints: m.side_a_points, sideBPoints: m.side_b_points, gameScores: m.game_scores, forfeitMemberId: m.forfeit_member_id,
        date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, playBy: m.play_by,
        placeholderA: m.placeholder_a, placeholderB: m.placeholder_b,
      });
      // Multi-stage tournaments: later-stage games (e.g. the Stage 2 round robin) restart at round 1
      // and must not mix into the Swiss log — each stage gets its own progression log.
      const gMatches = (matches as any[]).filter((m: any) => m.group_number === gn && (m.round_number ?? 0) > 0);
      const isLaterStage = (m: any) => m.stage_id && stageKindById.has(m.stage_id) && stageKindById.get(m.stage_id) !== "swiss";
      const swissMatches = gMatches.filter((m: any) => !isLaterStage(m));
      const laterMatches = gMatches.filter(isLaterStage);
      const seedOrder = [...new Set([...gEntries.map((e: any) => e.club_member_id), ...rows.map((r: any) => r.club_member_id)])].filter(Boolean);
      const model = buildSwissProgression({
        seedOrder,
        names,
        totalRounds: swissSt.rounds,
        tieBreaks: swissSt.tieBreaks,
        rrFinish: swissSt.rrFinish,
        ...(swissSt.swissSequencing ? { swissSequencing: swissSt.swissSequencing, tournamentId: champId } : {}),
        matches: swissMatches.map(toProgressionMatch),
      });
      const laterModel = laterMatches.length ? buildSwissProgression({
        seedOrder,
        names,
        totalRounds: null,
        matches: laterMatches.map(toProgressionMatch),
      }) : null;
      const laterLabel = laterMatches[0]?.stage_id ? stageLabelById.get(laterMatches[0].stage_id) ?? "Stage 2" : "Stage 2";
      // Round-robin follow-up stages render in the Uitsig pool-matrix format, not the Swiss grid.
      const laterIsRR = laterMatches.length > 0 && (laterMatches[0]?.stage_id ? stageKindById.get(laterMatches[0].stage_id) : null) === "pools";
      // Play-off chains (Quarterfinal → Semifinal → Final) are saved as "mapped" stages — always a knockout draw, never a round-robin grid.
      const laterKind = laterMatches[0]?.stage_id ? stageKindById.get(laterMatches[0].stage_id) : null;
      const laterIsKO = laterMatches.length > 0 && (laterKind === "knockout" || laterKind === "mapped" || laterMatches.every((m: any) => m.stage === "ko"));
      const koCode = (l?: string | null) => { const n = String(l ?? "").toLowerCase().replace(/[^a-z]/g, ""); return n.startsWith("quarterfinal") ? 1 : n.startsWith("semifinal") ? 2 : n === "final" ? 3 : null; };
      const koLabels = [...new Set(laterMatches.map((m: any) => koCode(m.stage_label)).filter((x: any) => x != null))].sort() as number[];
      const koRound = (m: any) => { const c = koCode(m.stage_label); return c != null && koLabels.length ? koLabels.indexOf(c) + 1 : m.round_number ?? 1; };
      // "Bottom half too": the first play-off round has twice the games of one bracket (e.g. 8 quarterfinals).
      // Each round's games are then split top/bottom by draw order, so each half ends in its own final winner.
      const koFirstCode = Math.min(...laterMatches.map((m: any) => koCode(m.stage_label) ?? 99));
      const koFirstCount = laterMatches.filter((m: any) => koCode(m.stage_label) === koFirstCode).length;
      const koSplit = laterIsKO && koFirstCode <= 3 && koFirstCount > 2 ** (3 - koFirstCode);
      const koHalf = (m: any): { bracket: number | null; slot: number | null } => {
        if (!koSplit) return { bracket: m.pool_number ?? null, slot: m.bracket_position ?? null };
        const same = laterMatches.filter((x: any) => koCode(x.stage_label) === koCode(m.stage_label)).sort((x: any, y: any) => (x.bracket_position ?? 0) - (y.bracket_position ?? 0));
        const i = same.findIndex((x: any) => x.id === m.id), half = Math.max(1, Math.ceil(same.length / 2));
        return { bracket: i < half ? 1 : 2, slot: i < half ? i + 1 : i - half + 1 };
      };
      const laterPools = laterIsRR ? [...new Set(laterMatches.map((m: any) => resolvePoolNumber(m, gn) ?? 1))].sort((a, b) => a - b) : [];
      const riversidePreview = isTournamentViewPilotClub(champ.club_id);
      if (rrFinishOn(swissSt.rrFinish)) model.rrFinish = swissSt.rrFinish;
      const exactMensCChart = usesUitsigMensCChart(champ.club_id, champId, gn, model.rows.length, model.totalRounds) || usesAabbEighteenChart(champ.club_id, champId, model.rows.length, model.totalRounds);
      const exactSixteenChart = usesAabbSixteenChart(champ.club_id, champId, model.rows.length, model.totalRounds);
      const exactLadiesAChart = usesUitsigLadiesAChart(champ.club_id, champId, gn, model.rows.length, model.totalRounds);
      if (riversidePreview) pilotSwissModels[gn] = model;
      // Riverside pilot: live round-robin group tables (Round 3+ only), snapshot = positions after Round 2.
      const rrDisplay = swissRrDisplay(model, champ.club_id);
      const rrOn = rrDisplay.showStandings && rrFinishOn(swissSt.rrFinish);
      const rrSnapshot = rrDisplay.snapshot;
      const rrGroups = rrOn ? rrFinishStandings({ snapshot: rrSnapshot, groups: swissSt.rrFinish.groups, criteria: swissSt.criteria, gameSets: gameSetsOf as any,
        matches: swissMatches.map((m: any) => ({ a: m.player_a_member_id, b: m.player_b_member_id, winner: m.winner_member_id, round: Number(m.round_number), status: m.status, score: m.score, game_scores: m.game_scores })) })
        .map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, name: names[r.id] ?? "Unknown player" })) })) : [];
      const rrStandings = rrGroups.length ? <SwissRrFinishStandings compact groups={rrGroups} fromRound={RR_FINISH_FROM_ROUND} /> : null;
      return <SwissPilotBoundary fallback={classic}>{!riversidePreview && classic}<div className="mt-4"><SwissProgressionPilotView key={gn} clubId={champ.club_id} infoTournamentId={champId} title={getGroupLabel(labelChamp, gn)} model={model} positionalPreview={riversidePreview || exactMensCChart || exactLadiesAChart || exactSixteenChart} exactMensCChart={exactMensCChart} exactSixteenChart={exactSixteenChart} exactLadiesAChart={exactLadiesAChart} stageSchedule={swissSt.schedule ?? null} appliedPlayBy={appliedPlayByFor(gn)} slots={riversidePreview ? pilotSlotsFor(gn) : undefined} calendar={renderCategoryCalendar(gn)} classicStandings={riversidePreview || exactMensCChart || exactLadiesAChart ? classic : undefined} rrStandings={rrStandings} roundHints={readRoundHints(arch?.beta_lifecycle?.round_hints?.[String(gn)])} onSaveRoundHints={canManage && arch?.beta_lifecycle && !inlineStandings ? (hints) => saveRoundHints(gn, hints) : undefined} />{laterIsRR ? (
          <div className="mt-6 space-y-4" data-testid={`stage2-progression-${gn}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold">{getGroupLabel(labelChamp, gn)} · {laterLabel}</span>
              <span className="text-muted-foreground">Round robin — everyone plays everyone in their pool. Seeded from the final Swiss standings.</span>
            </div>
            {(() => {
              const laterPoolViews = laterPools.map((pn) => {
                const pm = laterMatches.filter((m: any) => (resolvePoolNumber(m, gn) ?? 1) === pn);
                const ids = [...new Set(pm.flatMap((m: any) => [m.player_a_member_id ?? m.bye_member_id, m.is_bye ? null : m.player_b_member_id]).filter(Boolean))] as string[];
                const rankOrder = model.rows.map((r: any) => r.id).filter((id: string) => ids.includes(id));
                const view = buildRoundRobinView({
                  players: ids.map((id) => ({ id, name: names[id] ?? "Unknown" })),
                  seedOrder: rankOrder,
                  matches: pm.map((m: any) => ({ id: m.id, round: m.round_number ?? null, a: m.player_a_member_id ?? m.bye_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null, winner: m.winner_member_id, score: m.score, gameScores: m.game_scores, forfeitMemberId: m.forfeit_member_id, status: m.status, isBye: !!m.is_bye, date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, playBy: m.play_by })),
                });
                return { pn, view };
              }).filter((p) => p.view.players.length > 0);
              // Several pools share one set of colour-banded round tables; a single pool keeps its own view.
              if (laterPoolViews.length > 1) {
                return <RoundRobinCombinedPilotView title={`${getGroupLabel(labelChamp, gn)} · ${laterLabel}`} pools={laterPoolViews.map((p) => ({ view: p.view, group: p.pn, groupLabel: `Pool ${poolLabel(p.pn)}` }))} calendar={renderCategoryCalendar(gn)} />;
              }
              return laterPoolViews.map((p) => <RoundRobinPilotView key={p.pn} title={`${getGroupLabel(labelChamp, gn)} · ${laterLabel}`} view={p.view} showSlots withCalendar calendar={renderCategoryCalendar(gn)} />);
            })()}
          </div>
        ) : laterIsKO ? (
          <div className="mt-6 space-y-2" data-testid={`stage2-progression-${gn}`}>
            <div className="text-xs text-muted-foreground">Knockout — seeded from the final Swiss standings{laterLabel.toLowerCase().startsWith("quarter") ? " (1 v 8, 4 v 5, 2 v 7, 3 v 6)" : ""}. Numbers are final Swiss positions. Winners move on until the final.</div>
            <TournamentInteractiveViewer title={`${getGroupLabel(labelChamp, gn)} · ${laterLabel} — knockout draw`} inlineHeight={460} defaultFit="none" wheelZoom="direct">
              <KnockoutBracketView title={`${getGroupLabel(labelChamp, gn)} · ${laterLabel}`} names={names}
                seedOf={(id) => { const i = model.rows.findIndex((r: any) => r.id === id); return i < 0 ? null : i + 1; }}
                matches={laterMatches.map((m: any) => ({ id: m.id, round: koRound(m), ...koHalf(m), a: m.player_a_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null, winner: m.winner_member_id ?? null, score: m.score, date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, thirdPlace: m.stage_label === "3rd place" }))} />
            </TournamentInteractiveViewer>
            {(() => {
              const os = overallStandings(model.rows.map((r: any) => r.id), laterMatches.filter((m: any) => m.stage_label !== "3rd place").map((m: any) => ({ bracket: koHalf(m).bracket ?? 1, round: koRound(m), a: m.player_a_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null, winner: m.winner_member_id ?? null })));
              return <OverallStandingsPanel title={getGroupLabel(labelChamp, gn)} rows={os.rows} complete={os.complete} names={names} clubId={champ.club_id} canManage={canManage} tournamentId={champ.id} groupNumber={gn} />;
            })()}
          </div>
        ) : laterModel ? <div className="mt-6" data-testid={`stage2-progression-${gn}`}><SwissProgressionPilotView key={`${gn}-stage2`} title={`${getGroupLabel(labelChamp, gn)} · ${laterLabel}`} model={laterModel} calendar={renderCategoryCalendar(gn)} stageNoun="Round robin" formatNote="Round robin — everyone plays everyone in their pool. Seeded from the final Swiss standings." classicStandings={riversidePreview ? classic : undefined} /></div> : null}</div></SwissPilotBoundary>;
    }

    // Lifecycle: once every placement play-off is decided, the primary view
    // is one combined FINAL table ordered by play-off outcomes; pool tables
    // stay below as qualification history.
    const poolRowsAll = Array.from({ length: pc }).flatMap((_, i) => getGroupStandings(gn, i + 1));
    const structuredDivision = isStructured ? arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn) : null;
    const divisionMatches = (matches as any[]).filter((m: any) => m.group_number === gn);
    const statuses = structuredDivision ? historicalPoolStatuses(structuredDivision, divisionMatches, poolRowsAll.map((r: any) => ({ memberId: r.club_member_id, partnerId: r.partner_member_id }))) : undefined;
    const stageDisplays = structuredDivision ? playoffDisplayStages(structuredDivision, divisionMatches) : [];
    const finals = computeFinalPlacements(matches as any[], gn, poolRowsAll.length);
    const nameFor = (pid: string, partner: string | null) => {
      const hit = poolRowsAll.find((s: any) =>
        s.club_member_id === pid || s.partner_member_id === pid ||
        (partner && (s.club_member_id === partner || s.partner_member_id === partner)));
      return hit?.name ?? "—";
    };
    const playoffName = (id: string | null | undefined) => {
      if (!id) return "—";
      for (const m of divisionMatches) {
        for (const side of ["player_a", "partner_a", "player_b", "partner_b"]) {
          if (m[`${side}_member_id`] === id && m[side]?.name) return m[side].name as string;
        }
      }
      return nameFor(id, null);
    };

    return (
      <div className="space-y-4">
        {!structuredDivision && finals && (
          <div className="space-y-2">
            <Badge className="text-xs font-semibold">Final Standings</Badge>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="pb-2 font-medium">#</th>
                    <th className="pb-2 font-medium">{isDoubles ? "Team" : "Player"}</th>
                    <th className="pb-2 font-medium text-center">Pool</th>
                    <th className="pb-2 font-medium">Decided by</th>
                  </tr>
                </thead>
                <tbody>
                  {finals.map((f) => (
                    <tr key={f.position} className="border-b border-border/30">
                      <td className="py-2 text-muted-foreground tabular-nums">{f.position}</td>
                      <td className="py-2 font-medium">
                        {nameFor(f.player_member_id, f.partner_member_id)}
                        {f.position === 1 && <Badge className="text-[9px] ml-1">🏆 Winner</Badge>}
                      </td>
                      <td className="py-2 text-center">
                        <Badge variant="outline" className="text-[10px]">{poolLabels.get(f.player_member_id) || "–"}</Badge>
                      </td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {f.won ? "Won" : "Lost"} {placementSlotLabel(f.decidedBySlot)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">Pool tables below show how teams qualified for each play-off.</p>
          </div>
        )}
        {Array.from({ length: pc }).map((_, i) => {
          const poolNumber = i + 1;
          const s = getGroupStandings(gn, poolNumber);
          return (
            <CollapsibleSection
              key={poolNumber}
              defaultOpen={!!structuredDivision || !finals}
              className="space-y-2"
              header={
                <>
                  <Badge variant="outline" className="text-xs font-semibold">{poolName(gn, poolNumber)}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {s.length} {isDoublesLeague(gn) ? (s.length === 1 ? "pair" : "pairs") : (s.length === 1 ? "player" : "players")}
                  </span>
                </>
              }
            >
              {s.length > 0 ? (rrPilotOn(gn) ? (
                <div className="space-y-1" data-testid="rr-classic-log-pool">
                  {!s.some((r: any) => (r.played || 0) > 0) ? <p className="text-[11px] text-muted-foreground italic">Provisional · draw order — no results yet, not earned rankings.</p> : <p className="text-[11px] text-muted-foreground">Current pool rankings · saved results</p>}
                  {renderStandingsTable(s, { plain: true, pilotPoolColours: true, complete: logComplete(gn, poolNumber) })}
                </div>
              ) : renderStandingsTable(s, { historical: !swissStageFor(gn), statuses, complete: logComplete(gn, poolNumber) })) : (
                <p className="text-xs text-muted-foreground italic">No entries in this pool yet.</p>
              )}
            </CollapsibleSection>
          );
        })}
        {stageDisplays.length > 0 && (
          <div className="space-y-3 border-t border-border pt-3">
            {stageDisplays.map((stage) => (
              <section key={stage.id} className="space-y-2" aria-label={`${stage.name} draw`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-semibold text-foreground">{stage.name}</h4>
                  {stage.projected && <Badge variant="outline" className="text-[10px]">Fixed bracket path · not generated</Badge>}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {stage.matches.map((m) => {
                    const result = playoffResult(m);
                    return (
                      <div key={m.displayId} className="border border-border rounded-sm p-2 text-xs min-w-0 space-y-1" data-testid={`playoff-${stageShort(stage.name)}-${m.bracket_position}`}>
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span className="font-medium">{stageShort(stage.name)}{m.bracket_position ?? ""}</span>
                          <span>{result.winnerSide ? "Completed" : "Pending"}</span>
                        </div>
                        {(["a", "b"] as const).map((side) => {
                          const id = side === "a" ? m.player_a_member_id : m.player_b_member_id;
                          const partner = side === "a" ? m.partner_a_member_id : m.partner_b_member_id;
                          const feeder = side === "a" ? m.feederA : m.feederB;
                          const won = result.winnerSide === side;
                          return <div key={side} className={cn("flex items-center justify-between gap-2 min-w-0 px-2 py-1 rounded-sm", won && "bg-pool-survivor font-semibold", result.winnerSide && !won && "text-muted-foreground")}>
                            <span className="min-w-0 break-words">{id ? [id, partner].filter(Boolean).map((pid) => playoffName(String(pid))).join(" & ") : <span className="italic">{feeder ?? "TBD"}</span>}</span>
                            {won && <span className="shrink-0">Winner</span>}
                          </div>;
                        })}
                        {result.score && <div className="text-muted-foreground tabular-nums break-words" aria-label={`Result ${result.score}`}>Score · {result.score}</div>}
                        {m.feederMismatch && <div role="alert" className="text-destructive font-medium">Fixture players differ from recorded feeder winners — review before progressing.</div>}
                        {m.feedsInto && <div className="text-muted-foreground">Winner → {m.feedsInto}</div>}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    );
  };





  // Groups come from entries AND from generated fixtures: players placed
  // straight into the draw (no entry row) must still see their schedule.
  const groupNumbers = [...new Set([
    ...standingsEntries.map((e: any) => e.group_number as number),
    ...matches.map((m: any) => m.group_number as number),
  ].filter((n) => n != null))].sort();

  const hcLabel = (h: any) => {
    const n = Number(h) || 0;
    return n !== 0 ? ` (HCP ${n > 0 ? "+" : ""}${n})` : "";
  };
  const matchIsDoubles = (m: any) =>
    !!m?.partner_a_member_id || !!m?.partner_b_member_id || isDoublesLeague(m?.group_number);
  const getMatchTeamA = (m: any) =>
    (m.player_a_member_id
      ? (matchIsDoubles(m) ? getTeamName(m.player_a, m.partner_a) : getPlayerName(m.player_a))
      : (m.placeholder_a || (isByeFixture(m) ? "BYE" : "TBD"))) + hcLabel(m.handicap_a);
  const getMatchTeamB = (m: any) =>
    (m.player_b_member_id
      ? (matchIsDoubles(m) ? getTeamName(m.player_b, m.partner_b) : getPlayerName(m.player_b))
      : (m.placeholder_b || (isByeFixture(m) ? "BYE" : "TBD"))) + hcLabel(m.handicap_b);

  // Calendar context is tournament-wide; progression stays category/stage-specific.
  const calendarFixtures: CategoryCalendarFixture[] = (matches as any[])
    .filter((m) => m.status !== "cancelled" && !isProvisionalSwissSlot(m, champ))
    .map((m) => {
      const category = getGroupLabel(labelChamp, m.group_number);
      return {
        id: m.id, group: m.group_number == null ? null : Number(m.group_number), category,
        date: m.scheduled_date ?? m.play_by ?? null,
        time: m.scheduled_date ? m.scheduled_time ?? null : null, court: m.court?.name ?? null,
        title: `${getMatchTeamA(m)} v ${getMatchTeamB(m)}`,
        subtitle: `${category}${m.stage_label ? ` · ${m.stage_label}` : m.round_number ? ` · R${m.round_number}` : ""}`,
        kind: m.scheduled_date ? "confirmed" : "play_by",
        state: fixtureState(m, m.status === "in_progress", m.status === "paused"),
        ...fixtureScoreDetails(m),
        durationMin: Number(m.match_duration_minutes ?? (arch as any)?.match_duration_minutes) || undefined,
      };
    });
  const renderCategoryCalendar = (gn: number) => <CategoryFixtureCalendar fixtures={calendarFixtures} group={gn} category={getGroupLabel(labelChamp, gn)} />;

  // Saved games, not pool rank/colour, determine the late-stage overview.
  const structuredSummary = isStructured && !diamondEvent && arch?.builder_spec?.divisions?.length ? (() => {
    const spec = arch.builder_spec;
    const plan = arch.beta_lifecycle?.format_plan ?? null;
    const categories = (spec.divisions as any[]).map((d: any) => {
      const group = divisionGroup(spec, d);
      const steps = playoffSteps(plan, unitKeyOf(d.label || ""));
      const first = steps[0];
      const firstStage = first ? /quarter|\bqf\b/i.test(first.label) ? "qf" as const : /semi|\bsf\b/i.test(first.label) ? "sf" as const : "final" as const : null;
      const field = activeField(
        (entries as any[]).filter((e: any) => Number(e.group_number) === group).map((e: any) => ({ id: e.club_member_id, partnerId: e.partner_member_id })),
        (matches as any[]).filter((m: any) => Number(m.group_number) === group && (m.stage === "ko" || /knockout/i.test(m.stage || ""))),
      );
      return { group, label: d.label || getGroupLabel(labelChamp, group), firstStage,
        fieldReady: !!first && field.active.length > 0 && field.active.length <= (fieldSizeForStage(first.label) ?? 0) && !field.roundOpen };
    });
    return tournamentSummary(categories, matches as SummaryFixture[]);
  })() : [];

  // Hide categories with no playoffs configured and no playoff fixtures (e.g. pure Swiss).
  const summaryRows = structuredSummary.filter((r) => r.category.firstStage || r.quarterfinals.length || r.semifinals.length || r.finals.length);
  // Playoffs "started" = a real playoff fixture with both sides filled, not just placeholders.
  const playoffsStarted = summaryRows.some((r) => [...r.quarterfinals, ...r.semifinals, ...r.finals].some((m: any) => m.player_a_member_id && m.player_b_member_id));
  // Categories that finish with a round robin instead of a playoff: their summary result is the
  // final 1..N ranking (group winners re-ranked by their own Rounds 3–5 games). Read-only.
  const rrFinalRankings = (() => {
    const groups = [...new Set((entries as any[]).map((e: any) => Number(e.group_number)))].filter(Boolean).sort((a, b) => a - b);
    return groups.flatMap((gn) => {
      const st = swissStageFor(gn);
      if (!st || !rrFinishOn(st.rrFinish)) return [];
      const rows = getGroupStandings(gn);
      if (!rows.length) return [];
      const withdrawnIds = new Set((registrations as any[]).filter((r: any) => r.withdrawn_keep_position).map((r: any) => r.club_member_id));
      const names: Record<string, string> = {};
      rows.forEach((r: any) => { names[r.club_member_id] = withdrawnIds.has(r.club_member_id) ? `${r.name} (withdrawn – bye)` : r.name; });
      const gEntries = ((rows.some((r: any) => r.setupRanked) ? standingsEntries : entries) as any[]).filter((e: any) => Number(e.group_number) === gn).sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0));
      const isLaterStage = (m: any) => m.stage_id && stageKindById.has(m.stage_id) && stageKindById.get(m.stage_id) !== "swiss";
      const seedOrder = [...new Set([...gEntries.map((e: any) => e.club_member_id), ...rows.map((r: any) => r.club_member_id)])].filter(Boolean);
      const model = buildSwissProgression({
        seedOrder, names, totalRounds: st.rounds, tieBreaks: st.tieBreaks, rrFinish: st.rrFinish,
        ...(st.swissSequencing ? { swissSequencing: st.swissSequencing, tournamentId: champId } : {}),
        matches: (matches as any[]).filter((m: any) => Number(m.group_number) === gn && (m.round_number ?? 0) > 0 && !isLaterStage(m)).map((m: any) => ({
          id: m.id, round: Number(m.round_number),
          a: m.player_a_member_id ?? m.bye_member_id ?? null, b: m.is_bye ? null : m.player_b_member_id ?? null,
          winner: m.winner_member_id, isBye: !!m.is_bye, status: m.status, score: m.score,
          sideAPoints: m.side_a_points, sideBPoints: m.side_b_points, gameScores: m.game_scores, forfeitMemberId: m.forfeit_member_id,
          date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name ?? null, playBy: m.play_by,
          placeholderA: m.placeholder_a, placeholderB: m.placeholder_b,
        })),
      });
      if (rrFinishOn(st.rrFinish)) model.rrFinish = st.rrFinish;
      const ranking = rrFinalRanking(model);
      return ranking?.length ? [{ group: gn, label: getGroupLabel(labelChamp, gn), rows: ranking }] : [];
    });
  })();

  // Configured championship outcome + awards (null = keep existing behaviour).
  const awardsCfg = isStructured && !diamondEvent ? readStandingsAwards(arch?.beta_lifecycle) : null;
  const toOutcomeRow = (g: number) => (r: any): OutcomeRow => ({
    id: r.club_member_id, partnerId: r.partner_member_id, name: r.name, group: g,
    played: Number(r.played) || 0, won: Number(r.won) || 0, lost: Number(r.lost) || 0,
    pointsFor: Number(r.pointsFor) || 0, pointsAgainst: Number(r.pointsAgainst) || 0,
    gamesWon: Number(r.gamesWon) || 0, gamesLost: Number(r.gamesLost) || 0,
  });
  const awardNames = (rows: OutcomeRow[]) => rows.map((r) => r.name).join(" & ");
  const renderOutcomeSummary = () => {
    if (!awardsCfg) return null;
    const cfg = awardsCfg;
    const awardLines = (rows: OutcomeRow[], complete: boolean) => {
      const a = individualAwards(rows, complete);
      return <>
        {cfg.topScorer && <div className="text-xs"><span className="text-muted-foreground">Top points scorer: </span>{a.topScorer
          ? <span className="font-semibold">{awardNames(a.topScorer.rows)} · {a.topScorer.rows[0].pointsFor} pts{a.topScorer.state === "current" ? " (current leader)" : ""}</span>
          : <span className="text-muted-foreground">pending</span>}</div>}
        {cfg.woodenSpoon && <div className="text-xs"><span className="text-muted-foreground">Wooden Spoon: </span>{a.woodenSpoon
          ? <span className="font-semibold">{awardNames(a.woodenSpoon.rows)} · {a.woodenSpoon.rows[0].pointsFor} pts</span>
          : <span className="text-muted-foreground">awarded when all games are complete</span>}</div>}
      </>;
    };
    if (cfg.outcome === "team" && matchups.length) {
      type AwardCard = { key: string; icon: any; title: string; name: string; value?: string; note?: string; highlight?: boolean; muted?: boolean };
      const AwardTile = ({ a }: { a: AwardCard }) => {
        const Icon = a.icon;
        return <div data-testid={`award-${a.key}`} className={cn("min-w-0 rounded-md border px-3 py-2.5 bg-muted/30", a.highlight && "border-primary/50 bg-primary/5")}>
          <div className={cn("flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider", a.highlight ? "text-primary" : "text-muted-foreground")}>
            <Icon className="h-3.5 w-3.5 shrink-0" />{a.title}
          </div>
          <div className={cn("mt-1 text-sm font-semibold leading-snug break-words", a.muted && "font-normal text-muted-foreground")}>{a.name}</div>
          {(a.value || a.note) && <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">{a.value}{a.value && a.note ? " · " : ""}{a.note}</div>}
        </div>;
      };
      return <Card data-testid="tournament-summary" data-outcome="team">
        <CardHeader className="py-3 px-4"><CardTitle className="flex items-center gap-2 text-base"><Trophy className="h-4 w-4 text-primary" />Tournament Summary</CardTitle></CardHeader>
        <CardContent className="px-4 pb-3 pt-0 space-y-4">
          {matchups.map((mu) => {
            const groups = mu.entryGroups.map((g, i) => ({ group: g, label: (mu.labels[i] || "").trim() || getGroupLabel(labelChamp, g) }));
            const rows = groups.flatMap((g) => getGroupStandings(g.group).map(toOutcomeRow(g.group)));
            const scoped = (matches as any[]).filter((m: any) => m.group_number === mu.groupNumber && (m.stage || "group") === "group");
            const complete = fixturesComplete(scoped);
            const done = scoped.filter((m: any) => m.status === "completed").length;
            const t = teamOutcome(groups, rows, complete);
            const ind = individualAwards(rows, complete);
            const isWinner = (g: number) => !t.tied && t.leader?.group === g && t.state !== "pending";
            const cards: AwardCard[] = [];
            if (cfg.champion) {
              cards.push(t.state === "pending"
                ? { key: "champion", icon: Trophy, title: "Team Champion", name: "Pending", muted: true }
                : t.tied
                ? { key: "champion", icon: Trophy, title: "Team Champion", name: t.state === "final" ? "Tied" : "Level", value: `${t.teams[0]?.points ?? 0} pts each` }
                : { key: "champion", icon: Trophy, title: t.state === "final" ? "Team Champion" : "Team Leader", name: t.leader!.label, value: `${t.leader!.points} pts`, note: t.state === "current" ? "current leader" : undefined, highlight: t.state === "final" });
            }
            if (cfg.topScorer) cards.push(ind.topScorer
              ? { key: "top-scorer", icon: Star, title: "Top Points Scorer", name: awardNames(ind.topScorer.rows), value: `${ind.topScorer.rows[0].pointsFor} pts`, note: ind.topScorer.state === "current" ? "current leader" : undefined }
              : { key: "top-scorer", icon: Star, title: "Top Points Scorer", name: "Pending", muted: true });
            if (cfg.woodenSpoon) cards.push(ind.woodenSpoon
              ? { key: "wooden-spoon", icon: Utensils, title: "Wooden Spoon", name: awardNames(ind.woodenSpoon.rows), value: `${ind.woodenSpoon.rows[0].pointsFor} pts` }
              : { key: "wooden-spoon", icon: Utensils, title: "Wooden Spoon", name: "Awarded when all games are complete", muted: true });
            return <div key={mu.groupNumber} className="space-y-3 border-b last:border-b-0 pb-4 last:pb-0">
              <div data-testid="summary-hero" className="rounded-lg border bg-muted/20 px-3 py-4 sm:px-6">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6">
                  {t.teams.slice(0, 2).map((tm, i) => <Fragment key={tm.group}>
                    {i > 0 && <span className="text-xl sm:text-3xl font-light text-muted-foreground">—</span>}
                    <div className={cn("min-w-0", i === 0 ? "text-right" : "text-left")}>
                      <div className={cn("flex items-center gap-1.5 text-xs sm:text-sm font-medium break-words", i === 0 ? "justify-end" : "justify-start", isWinner(tm.group) ? "text-primary" : "text-muted-foreground")}>
                        {isWinner(tm.group) && t.state === "final" && i === 0 && <Trophy className="h-3.5 w-3.5 shrink-0" />}
                        <span className="min-w-0">{tm.label}</span>
                        {isWinner(tm.group) && t.state === "final" && i === 1 && <Trophy className="h-3.5 w-3.5 shrink-0" />}
                      </div>
                      <div className={cn("text-4xl sm:text-5xl font-bold tabular-nums leading-tight", isWinner(tm.group) ? "text-primary" : "text-foreground")}>{tm.points}</div>
                    </div>
                  </Fragment>)}
                </div>
                {t.teams.length > 2 && <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
                  {t.teams.slice(2).map((tm) => <span key={tm.group} className={cn(isWinner(tm.group) && "text-primary font-semibold")}>{tm.label} <span className="tabular-nums font-bold">{tm.points}</span></span>)}
                </div>}
                <div className="mt-3 flex justify-center">
                  {complete
                    ? <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] text-muted-foreground"><CheckCircle2 className="h-3 w-3 text-primary" />Completed · {done}/{scoped.length} games</span>
                    : <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] text-muted-foreground"><Clock className="h-3 w-3" />In progress · {done}/{scoped.length} games</span>}
                </div>
              </div>
              {cards.length > 0 && <div className={cn("grid gap-2 grid-cols-1", cards.length === 2 && "sm:grid-cols-2", cards.length >= 3 && "sm:grid-cols-3")}>
                {cards.map((a) => <AwardTile key={a.key} a={a} />)}
              </div>}
            </div>;
          })}
          <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground/80"><Info className="h-3 w-3 mt-0.5 shrink-0" />Team result = each group's total points scored in these games. Player tables below show each contribution.</p>
        </CardContent>
      </Card>;
    }
    if (!cfg.topScorer && !cfg.woodenSpoon) return null;
    const gns: number[] = [...new Set((entries as any[]).map((e: any) => Number(e.group_number)).filter((n) => Number.isFinite(n)))];
    const rows = gns.flatMap((g) => getGroupStandings(g).map(toOutcomeRow(g)));
    const complete = fixturesComplete((matches as any[]));
    return <Card data-testid="tournament-awards"><CardContent className="px-4 py-3 space-y-1">
      <div className="text-xs text-muted-foreground">{OUTCOME_LABEL[cfg.outcome]} · Awards</div>
      {awardLines(rows, complete)}
    </CardContent></Card>;
  };

  const summaryMatch = (m: SummaryFixture) => {
    const row = m as any;
    const result = playoffResult(m);
    return <div key={m.id} className="text-xs leading-5 break-words">
      <span className={cn(result.winnerSide === "a" && "font-semibold")}>{getMatchTeamA(row)}</span>
      <span className="text-muted-foreground"> vs </span>
      <span className={cn(result.winnerSide === "b" && "font-semibold")}>{getMatchTeamB(row)}</span>
      {(m.score || result.score) && <span className="text-muted-foreground"> · {m.score || result.score}</span>}
    </div>;
  };

  /**
   * The player/pair that actually receives a bye. Byes can be stored on either
   * side of the row, so never assume side A — otherwise the fixture renders as
   * "TBD" and looks like a missing match.
   */
  const getByeTeam = (m: any) => {
    const onA = m.player_a_member_id && (!m.bye_member_id || m.bye_member_id === m.player_a_member_id);
    if (onA) return getMatchTeamA(m);
    if (m.player_b_member_id) return getMatchTeamB(m);
    return m.player_a_member_id ? getMatchTeamA(m) : "TBD";
  };

  const isMyMatch = (m: any) =>
    myMemberId && (m.player_a_member_id === myMemberId || m.player_b_member_id === myMemberId ||
      m.partner_a_member_id === myMemberId || m.partner_b_member_id === myMemberId ||
      m.bye_member_id === myMemberId);


  const myMatches = matches.filter(isMyMatch);
  const myGroupNumbers = [...new Set([
    ...entries.filter((e: any) => e.club_member_id === myMemberId || e.partner_member_id === myMemberId).map((e: any) => e.group_number as number),
    ...myMatches.map((m: any) => m.group_number as number),
  ].filter((n) => n != null))].sort();


  const getCrossLeagueCsvHeaders = () => {
    if (!champ || !isCrossLeague) return null;
    const sample = matches.find((m: any) => m.player_a_member_id && m.player_b_member_id);
    if (!sample) return null;
    const entryGroup = (memberId: string | null) => {
      if (!memberId) return null;
      const e = entries.find((entry: any) =>
        entry.club_member_id === memberId || entry.partner_member_id === memberId
      );
      return e?.group_number ?? null;
    };
    const gA = entryGroup(sample.player_a_member_id) ?? entryGroup(sample.partner_a_member_id);
    const gB = entryGroup(sample.player_b_member_id) ?? entryGroup(sample.partner_b_member_id);
    if (gA == null || gB == null) return null;
    return { a: getGroupLabel(labelChamp, gA), b: getGroupLabel(labelChamp, gB) };
  };

  const exportCSV = () => {
    if (!champ) return;
    const crossHeaders = getCrossLeagueCsvHeaders();
    const headerA = crossHeaders ? crossHeaders.a : (isDoubles ? "Team A" : "Player A");
    const headerB = crossHeaders ? crossHeaders.b : (isDoubles ? "Team B" : "Player B");
    const rows = [["Date", "Time", "Court", "League", headerA, headerB, "Status", "Winner", "Score"]];
    matches.forEach((m: any) => {
      rows.push([
        m.scheduled_date || "",
        m.scheduled_time || "",
        m.court?.name || "",
        `League ${m.group_number}`,
        getMatchTeamA(m),
        getMatchTeamB(m),
        m.status,
        m.winner_member_id ? (m.winner_member_id === m.player_a_member_id ? getMatchTeamA(m) : getMatchTeamB(m)) : "",
        m.score || "",
      ]);
    });
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${champ.name.replace(/\s+/g, "_")}_fixtures.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Set-up actions need "Set up tournaments"; result entry/correction also accepts "Enter or correct results".
  const hasChampsPermission = useHasPermission("champs.setup");
  const hasResultsPermission = useHasPermission("champs.results");
  const isClubAdminUser = useIsClubAdmin();
  const canManage = !md && (hasChampsPermission || isClubAdminUser);
  const canManageResults = canManage || (!md && hasResultsPermission);
  // Tournament officials (organisers named on the tournament) may move games too; server RLS
  // (can_manage_tournament / champs.setup / champs.results) stays the authority.
  const { data: isTournamentOfficial } = useQuery({
    queryKey: ["can-manage-tournament", champId],
    enabled: !!champId && !md,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("can_manage_tournament", { _tournament_id: champId });
      return !!data;
    },
  });
  // Switch game / Reschedule: anyone with tournament rights (set-up, results or tournament official).
  const canMoveGames = canManageResults || (!md && !!isTournamentOfficial);
  const qc = useQueryClient();
  const navigate = useMdNavigate();
  const [confirmationsOpen, setConfirmationsOpen] = useState(false);
  // Standings / Upcoming Fixtures / Results view: one category at a time, shared
  // across both tabs so switching tabs keeps the same category selected.
  // Standings | Upcoming Fixtures | Results — shared by the signed-in page and the public QR view.
  const [catTabState, setCatTab] = useState<TournamentTab>(() => typeof window === "undefined" ? "standings" : tabFromParam(new URLSearchParams(window.location.search).get("view")));
  // Embedded in the Tournaments "Progression & Log" tab: progression only (fixtures/results live in the top-level tabs).
  // New tournament layout (all clubs): fixtures/results live on the Tournaments page, so the full page shows progression only.
  const pilotLayout = !!embeddedChampId || (!md && !inlineStandings && isTournamentViewPilotClub(champ?.club_id));
  const catTab: TournamentTab = pilotLayout ? "standings" : catTabState;
  const [catGroup, setCatGroup] = useState<number | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [noShowMatch, setNoShowMatch] = useState<any | null>(null);
  const [replaceMatch, setReplaceMatch] = useState<any | null>(null);
  const [resultMatch, setResultMatch] = useState<any | null>(null);
  const [resetMatch, setResetMatch] = useState<any | null>(null);
  // Game the player is being asked to confirm before scoring (not a participant).
  const [confirmResultMatch, setConfirmResultMatch] = useState<any | null>(null);
  const [scheduleMatch, setScheduleMatch] = useState<any | null>(null);


  const unassignedCount = matches.filter(
    (m: any) => !m.is_bye && m.status === "scheduled" && (!m.scheduled_date || !m.scheduled_time || !m.court_id),
  ).length;

  const rescheduleUnassigned = useMutation({
    mutationFn: async () => {
      if (!champ) throw new Error("Tournament not loaded");

      // 1. Identify TBD matches needing slots
      const tbdMatches = matches.filter(
        (m: any) => !m.is_bye && m.status === "scheduled" && (!m.scheduled_date || !m.scheduled_time || !m.court_id),
      );
      if (tbdMatches.length === 0) {
        throw new Error("No unassigned matches to reschedule");
      }

      // 2. Determine candidate slots: play days × time slots × courts
      const playDaysSet = new Set((champ.play_days as number[]) || []);
      const todayStr = format(new Date(), "yyyy-MM-dd");
      // Never place a game on a date that has already passed — a past slot makes
      // the fixture look played/gone instead of still to be arranged.
      const allDates = eachDayOfInterval({
        start: new Date(champ.start_date),
        end: new Date(champ.end_date),
      })
        .filter((d) => playDaysSet.has(getDay(d)))
        .filter((d) => format(d, "yyyy-MM-dd") >= todayStr);
      if (allDates.length === 0) {
        throw new Error(
          "All of this tournament's play dates have passed. Extend the end date first, then try again.",
        );
      }

      const matchDuration = champ.match_duration_minutes || 30;
      const [sh, sm] = (champ.start_time || "18:00").split(":").map(Number);
      const [eh, em] = (champ.end_time || "20:00").split(":").map(Number);
      const startMins = sh * 60 + sm;
      const endMins = eh * 60 + em;
      const slotsPerSession = Math.max(0, Math.floor((endMins - startMins) / matchDuration));
      const timeSlots: string[] = [];
      for (let i = 0; i < slotsPerSession; i++) {
        const mins = startMins + i * matchDuration;
        timeSlots.push(
          `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`,
        );
      }

      // Reuse the courts already used by this tournament's existing matches
      const courtIds = [
        ...new Set(
          matches.map((m: any) => m.court_id).filter((c: any) => c != null) as number[],
        ),
      ];
      if (courtIds.length === 0) {
        throw new Error("This tournament has no courts assigned. Edit it from the admin panel first.");
      }

      // 3. Build the set of slots already taken (by THIS champ's other matches)
      const takenSlots = new Set<string>();
      matches.forEach((m: any) => {
        if (m.scheduled_date && m.scheduled_time && m.court_id) {
          takenSlots.add(`${m.scheduled_date}|${m.scheduled_time.slice(0, 5)}|${m.court_id}`);
        }
      });

      // 4. Track each player's last play date (2-day gap rule)
      const entityLastDate = new Map<string, string>();
      matches.forEach((m: any) => {
        if (!m.scheduled_date) return;
        [m.player_a_member_id, m.player_b_member_id, m.partner_a_member_id, m.partner_b_member_id]
          .filter(Boolean)
          .forEach((pid: string) => {
            const cur = entityLastDate.get(pid);
            if (!cur || new Date(m.scheduled_date) > new Date(cur)) {
              entityLastDate.set(pid, m.scheduled_date);
            }
          });
      });

      const canScheduleOn = (pid: string, dateStr: string) => {
        const last = entityLastDate.get(pid);
        if (!last) return true;
        const diff = Math.round(
          (new Date(dateStr).getTime() - new Date(last).getTime()) / (1000 * 60 * 60 * 24),
        );
        return Math.abs(diff) >= 2;
      };

      // 5. Allocate slots
      const updates: { id: string; date: string; time: string; courtId: number; players: string[] }[] = [];
      for (const m of tbdMatches) {
        const players = [
          m.player_a_member_id,
          m.player_b_member_id,
          m.partner_a_member_id,
          m.partner_b_member_id,
        ].filter(Boolean) as string[];

        let assigned = false;
        // Beta tournaments: a game already carrying its round date keeps that date (only time/court are filled).
        const pinned = isStructured && m.scheduled_date ? String(m.scheduled_date).slice(0, 10) : null;
        outer: for (const d of allDates) {
          const ds = format(d, "yyyy-MM-dd");
          if (pinned && ds !== pinned) continue;
          if (!pinned && !players.every((p) => canScheduleOn(p, ds))) continue;
          for (const ts of timeSlots) {
            for (const cid of courtIds) {
              const key = `${ds}|${ts}|${cid}`;
              if (takenSlots.has(key)) continue;
              updates.push({ id: m.id, date: ds, time: ts, courtId: cid, players });
              takenSlots.add(key);
              players.forEach((p) => entityLastDate.set(p, ds));
              assigned = true;
              break outer;
            }
          }
        }
        if (!assigned) break; // out of capacity
      }

      if (updates.length === 0) {
        throw new Error("No free slots available — try expanding the tournament window or adding courts.");
      }

      // 6. Persist match updates one by one
      for (const u of updates) {
        const { error } = await fromExt("club_champs_matches")
          .update({
            scheduled_date: u.date,
            scheduled_time: u.time,
            court_id: u.courtId,
          })
          .eq("id", u.id);
        if (error) throw error;
      }

      // 7. Create court bookings (best-effort)
      const allPlayerIds = [...new Set(updates.flatMap((u) => u.players))];
      const { data: memberUsers } = await fromExt("club_members")
        .select("id, user_id")
        .in("id", allPlayerIds);
      const userMap = new Map((memberUsers || []).map((m: any) => [m.id, m.user_id]));

      const bookings = updates
        .map((u) => {
          const bookerId = userMap.get(u.players[0]);
          if (!bookerId) return null;
          const [h, mn] = u.time.split(":").map(Number);
          const endTotal = h * 60 + mn + matchDuration;
          const endTimeStr = `${String(Math.floor(endTotal / 60)).padStart(2, "0")}:${String(endTotal % 60).padStart(2, "0")}`;
          return {
            user_id: bookerId,
            court_id: u.courtId,
            date: u.date,
            start_time: u.time,
            end_time: endTimeStr,
            status: "active",
            is_friendly: false,
          };
        })
        .filter(Boolean);

      if (bookings.length > 0) {
        const { error: bookErr } = await fromExt("bookings").insert(bookings);
        if (bookErr) console.warn("Some bookings could not be created:", bookErr.message);
      }

      return { scheduled: updates.length, remaining: tbdMatches.length - updates.length };
    },
    onSuccess: ({ scheduled, remaining }) => {
      if (remaining > 0) {
        toast.warning(`Scheduled ${scheduled} match${scheduled === 1 ? "" : "es"}; ${remaining} could not fit. Expand dates or add courts.`);
      } else {
        toast.success(`Scheduled ${scheduled} previously TBD match${scheduled === 1 ? "" : "es"}.`);
      }
      qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] });
      qc.invalidateQueries({ queryKey: ["bookings"] });
      qc.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to reschedule"),
  });

  // ── Swiss pairing ────────────────────────────────────────────────────────
  const isSwiss = (champ as any)?.round_format === "swiss" || (champ as any)?.scoring_mode === "swiss";
  const swissPools: Record<string, number> = ((champ as any)?.swiss_pools as Record<string, number>) || {};
  const swissRounds: Record<string, number> = ((champ as any)?.swiss_rounds as Record<string, number>) || {};

  const swissPairMutation = useMutation({
    mutationFn: async ({ groupNumber, poolNumber, roundNumber }: { groupNumber: number; poolNumber: number; roundNumber: number }) => {
      if (!champ) throw new Error("Tournament not loaded");
      const poolCount = Math.max(1, Number(swissPools[String(groupNumber)]) || 1);
      const isDoubles = (champ as any).match_type === "doubles";
      const pools = assignPools(entries as SwissEntry[], groupNumber, poolCount, isDoubles);

      // Entities in this specific pool (with lead + partner member ids for insert)
      const entityRows = (entries as any[])
        .filter((e) => e.group_number === groupNumber)
        .filter((e) => pools.get(entityIdForEntry(e as SwissEntry, isDoubles)) === poolNumber)
        .map((e) => ({
          entityId: entityIdForEntry(e as SwissEntry, isDoubles),
          memberId: e.club_member_id as string,
          partnerId: (e.partner_member_id as string | null) ?? null,
        }));

      if (entityRows.length < 2) throw new Error("Pool needs at least 2 players.");

      const standings = poolStandings(entityRows, matches as SwissMatch[], groupNumber, poolNumber, isDoubles);
      // The organiser's saved hint for this round wins over the score-based pairing while it still fits
      // the pool and avoids every rematch; otherwise the standard pairing stays.
      const hints = readRoundHints((arch?.beta_lifecycle as any)?.round_hints?.[String(groupNumber)]);
      const proposals = hintedPairProposals(standings, roundNumber, hints, Math.max(1, Number(swissRounds[String(groupNumber)]) || 0)) ?? pairNextRound(standings);

      const byMember = new Map(entityRows.map((r) => [r.entityId, r]));
      const rows = proposals.map((p) => {
        const a = byMember.get(p.entityA)!;
        const b = byMember.get(p.entityB)!;
        if (p.bye) {
          return {
            champ_id: champId,
            group_number: groupNumber,
            pool_number: poolNumber,
            round_number: roundNumber,
            player_a_member_id: a.memberId,
            partner_a_member_id: isDoubles ? a.partnerId : null,
            player_b_member_id: null,
            partner_b_member_id: null,
            status: "scheduled",
            is_bye: true,
            bye_member_id: a.memberId,
          };
        }
        return {
          champ_id: champId,
          group_number: groupNumber,
          pool_number: poolNumber,
          round_number: roundNumber,
          player_a_member_id: a.memberId,
          partner_a_member_id: isDoubles ? a.partnerId : null,
          player_b_member_id: b.memberId,
          partner_b_member_id: isDoubles ? b.partnerId : null,
          status: "scheduled",
          is_bye: false,
        };
      });

      const { error } = await fromExt("club_champs_matches").insert(rows as any);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n, vars) => {
      toast.success(`Paired round ${vars.roundNumber} — ${n} match${n === 1 ? "" : "es"} created (TBD slots).`);
      qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to pair round"),
  });

  // ── Play-offs ────────────────────────────────────────────────────────
  // Toggle `enable_playoffs` on the champ record drives whether this UI
  // shows at all. Play-offs are seeded PROVISIONALLY as soon as the first
  // group-stage result lands, then re-seeded automatically after every
  // further result until the last group match is played — at which point
  // the seeding becomes final. Completed play-off matches are never
  // touched; only unplayed rows are re-seeded.
  const enablePlayoffs = !!(champ as any)?.enable_playoffs;
  const groupMatchesAll = (matches as any[]).filter((m) => (m.stage || "group") === "group" && !m.is_bye);
  const groupComplete = groupMatchesAll.length > 0 && groupMatchesAll.every((m: any) => m.status === "completed");
  const groupResultsCount = groupMatchesAll.filter((m: any) => m.status === "completed").length;
  // Knockout ("ko") rows have their own card and phased generator — they must
  // never be swept into the play-off re-seeding logic.
  const playoffMatches = (matches as any[]).filter(
    (m) => (m.stage || "group") !== "group" && (m.stage || "") !== "ko",
  );
  const playoffsExist = playoffMatches.length > 0;
  // Lifecycle from persisted rows: every play-off row played → stage closed.
  const playoffsComplete = playoffsExist && playoffMatches.every((m: any) => m.status === "completed");

  const generatePlayoffs = useMutation({
    mutationFn: async (opts?: { silent?: boolean }) => {
      if (!champ) throw new Error("Tournament not loaded");
      if (!enablePlayoffs) throw new Error("Play-offs are not enabled for this tournament");
      if (groupResultsCount === 0) throw new Error("At least one group-stage result is needed to seed play-offs");
      if (playoffsComplete) throw new Error("Play-offs are already played — nothing to generate.");


      // Winner resolver for already-completed playoff rounds (SF → Final, etc.)
      const winnerOf = (m: any): string | null => {
        if (!m || m.status !== "completed") return null;
        if (m.winner_member_id) return m.winner_member_id;
        const a = Number(m.side_a_points) || 0;
        const b = Number(m.side_b_points) || 0;
        if (a === b) return null;
        return a > b ? m.player_a_member_id : m.player_b_member_id;
      };
      const loserOf = (m: any): string | null => {
        const w = winnerOf(m);
        if (!w) return null;
        return w === m.player_a_member_id ? m.player_b_member_id : m.player_a_member_id;
      };

      // Existing incomplete playoff rows are either (a) reserved placeholder
      // rows created at fixture-generation time (with placeholder_a/_b text
      // and pre-assigned court + time) or (b) leftovers from a previous
      // "Generate play-offs" run. We prefer to UPDATE placeholders in-place
      // so their scheduled slot is preserved. Anything left over after
      // matching gets deleted; anything we can't match gets inserted fresh.
      const incompletePlayoffs = playoffMatches.filter((m: any) => m.status !== "completed");

      // Build seed standings per league (and per-pool for Swiss with pools>1).
      const numLeagues = groupNumbers.length;
      const standingsByLeague = new Map<number, StandingEntity[]>();
      const swissPoolMode = (groupNumbers as number[]).some((gn) => poolCountFor(gn as number) > 1);
      const poolsByLeague: Record<number, number> = {};
      const standingsByLeaguePool = new Map<number, Map<number, StandingEntity[]>>();
      for (const gn of groupNumbers as number[]) {
        const rows = getGroupStandings(gn as number);
        standingsByLeague.set(
          gn as number,
          rows.map((r: any, i: number) => ({
            memberId: r.club_member_id,
            partnerId: r.partner_member_id ?? null,
            rank: i + 1,
          })),
        );
        if (swissPoolMode) {
          const pc = poolCountFor(gn as number);
          poolsByLeague[gn as number] = pc;
          const perPool = new Map<number, StandingEntity[]>();
          for (let p = 1; p <= pc; p++) {
            const poolRows = getGroupStandings(gn as number, p);
            perPool.set(
              p,
              poolRows.map((r: any, i: number) => ({
                memberId: r.club_member_id,
                partnerId: r.partner_member_id ?? null,
                rank: i + 1,
              })),
            );
          }
          standingsByLeaguePool.set(gn as number, perPool);
        }
      }

      const newRows = buildPlayoffMatches({
        champId: champId!,
        isDoubles,
        standingsByLeague,
        numLeagues,
        poolsByLeague: swissPoolMode ? poolsByLeague : undefined,
        standingsByLeaguePool: swissPoolMode ? standingsByLeaguePool : undefined,
        playoffModeByLeague: ((champ as any)?.league_playoff_modes as Record<number, any>) || undefined,
        qualifiersPerPoolByLeague:
          ((champ as any)?.league_playoff_qualifiers as Record<number, number>) || undefined,
        // Swiss: organiser-chosen knockout size after the Swiss rounds.
        topQualifiersByLeague:
          ((champ as any)?.swiss_knockout_qualifiers as Record<number, number>) || undefined,

        leagueLabels: (groupNumbers as number[]).map((gn) => shownGroupLabel(champ, gn) || `League ${gn}`),
      });


      // Any completed playoff rounds we kept? Fill their downstream
      // placeholders using the resolved winners/losers.
      const completedPlayoffs = playoffMatches.filter((m: any) => m.status === "completed");
      for (const row of newRows) {
        if (row.player_a_member_id && row.player_b_member_id) continue;
        // Final: winners of both SFs at same bracket_position.
        if (row.stage === "playoff_final") {
          const sfs = completedPlayoffs.filter(
            (m: any) => m.stage === "playoff_sf" && (m.bracket_position ?? null) === (row.bracket_position ?? null),
          );
          const winners = sfs.map(winnerOf).filter(Boolean) as string[];
          if (winners[0]) row.player_a_member_id = winners[0];
          if (winners[1]) row.player_b_member_id = winners[1];
        }
        if (row.stage === "playoff_3rd") {
          const sfs = completedPlayoffs.filter(
            (m: any) => m.stage === "playoff_sf" && (m.bracket_position ?? null) === (row.bracket_position ?? null),
          );
          const losers = sfs.map(loserOf).filter(Boolean) as string[];
          if (losers[0]) row.player_a_member_id = losers[0];
          if (losers[1]) row.player_b_member_id = losers[1];
        }
        if (row.stage === "playoff_sf") {
          // SF placeholders fed by QFs at the same bracket_position.
          const qfs = completedPlayoffs.filter(
            (m: any) => m.stage === "playoff_qf" && (m.bracket_position ?? null) === (row.bracket_position ?? null),
          );
          const winners = qfs.map(winnerOf).filter(Boolean) as string[];
          if (winners.length >= 2) {
            row.player_a_member_id = row.player_a_member_id ?? winners.shift()!;
            row.player_b_member_id = row.player_b_member_id ?? winners.shift()!;
          }
        }
      }

      if (newRows.length === 0) throw new Error("Not enough finishers to build a play-off bracket");

      // Each play-off game takes ITS play-off round's date (never a pool round's).
      const playoffMilestones = parseMilestonesForDates((champ as any)?.milestone_play_by);
      for (const row of newRows as any[]) {
        row.play_by = playoffDeadline(playoffMilestones, row.stage_label, row.stage);
      }
      // Play-off rounds the organiser set to "Fixed date & courts" also get a
      // court and time on that round's date (players don't book these).
      {
        const ss = stageSchedulingFromChamp(champ as any);
        const byKey = new Map<PlayoffKey, any[]>();
        for (const row of newRows as any[]) {
          const k = playoffKeyForLabel(row.stage_label, row.stage);
          if (!k || playoffModeFor(k, ss, (champ as any)?.scheduling_mode) !== "club" || !ss.playoffs?.[k]) continue;
          if (!byKey.has(k)) byKey.set(k, []);
          byKey.get(k)!.push(row);
        }
        for (const [k, rows] of byKey) {
          const slots = assignFixedSlots(rows.length, ss.playoffs![k], Number((champ as any)?.match_duration_minutes) || 45);
          rows.forEach((row, i) => {
            const slot = slots[i];
            if (!slot || !row.play_by) return;
            row.scheduled_date = row.play_by;
            row.scheduled_time = slot.scheduled_time;
            row.court_id = slot.court_id;
          });
        }
      }
      const slotFields = (row: any, target: any) =>
        target?.scheduled_date || !row.scheduled_date
          ? {}
          : { scheduled_date: row.scheduled_date, scheduled_time: row.scheduled_time, court_id: row.court_id };

      // Fixed-pair doubles: every side is always the exact registered pair.
      if (isDoubles) {
        enforceRegisteredPairs(newRows as any[], buildRegisteredPairMap(entries as any[]));
      }

      // Started/scored play-off rows are frozen: never re-seed, never delete.
      const lockedKeys = new Set(
        playoffMatches
          .filter((m: any) => isPlayoffRowLocked(m))
          .map((m: any) => `${m.stage}|${m.bracket_position ?? "null"}|${m.round_number}`),
      );

      // Try to match each newRow to an existing incomplete playoff row so we
      // keep its scheduled_date / scheduled_time / court_id.
      const buckets = new Map<string, any[]>();
      for (const m of incompletePlayoffs) {
        if (isPlayoffRowLocked(m)) continue;
        const key = `${m.stage}|${m.bracket_position ?? "null"}|${m.round_number}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(m);
      }
      const rowsToInsert: any[] = [];
      const usedExistingIds = new Set<string>();
      for (const row of newRows) {
        const key = `${row.stage}|${row.bracket_position ?? "null"}|${row.round_number}`;
        if (lockedKeys.has(key)) continue;
        const bucket = buckets.get(key) || [];
        const target = bucket.shift();
        if (target) {
          usedExistingIds.add(target.id);
          const { error: uErr } = await fromExt("club_champs_matches")
            .update({
              player_a_member_id: row.player_a_member_id,
              partner_a_member_id: row.partner_a_member_id,
              player_b_member_id: row.player_b_member_id,
              partner_b_member_id: row.partner_b_member_id,
              stage_label: row.stage_label,
              play_by: (row as any).play_by ?? null,
              ...slotFields(row, target),
              placeholder_a: row.placeholder_a ?? target.placeholder_a ?? null,
              placeholder_b: row.placeholder_b ?? target.placeholder_b ?? null,
            })
            .eq("id", target.id);
          if (uErr) throw uErr;
        } else {
          rowsToInsert.push(row);
        }
      }
      // Reserved slots whose key didn't match (e.g. format changed after the
      // schedule was generated) must keep their date/time/court. Re-use them
      // for unmatched rows instead of deleting the timed slot and inserting an
      // untimed row — that is how the Family Doubles playoff times vanished.
      const spareSlots = incompletePlayoffs
        .filter((m: any) => !isPlayoffRowLocked(m) && !usedExistingIds.has(m.id))
        .sort((a: any, b: any) =>
          String(a.scheduled_date ?? "").localeCompare(String(b.scheduled_date ?? "")) ||
          String(a.scheduled_time ?? "").localeCompare(String(b.scheduled_time ?? "")) ||
          (a.court_id ?? 0) - (b.court_id ?? 0));
      const stillToInsert: any[] = [];
      for (const row of rowsToInsert) {
        const target = spareSlots.shift();
        if (!target) { stillToInsert.push(row); continue; }
        usedExistingIds.add(target.id);
        const { error: uErr } = await fromExt("club_champs_matches")
          .update({
            stage: row.stage,
            round_number: row.round_number,
            bracket_position: row.bracket_position,
            player_a_member_id: row.player_a_member_id,
            partner_a_member_id: row.partner_a_member_id,
            player_b_member_id: row.player_b_member_id,
            partner_b_member_id: row.partner_b_member_id,
            stage_label: row.stage_label,
            play_by: (row as any).play_by ?? null,
            ...slotFields(row, target),
            placeholder_a: row.placeholder_a ?? null,
            placeholder_b: row.placeholder_b ?? null,
          })
          .eq("id", target.id);
        if (uErr) throw uErr;
      }
      // Delete only true surplus rows that carry no reserved time slot.
      const leftoverIds = incompletePlayoffs
        .filter((m: any) => !isPlayoffRowLocked(m) && !usedExistingIds.has(m.id))
        .filter((m: any) => !m.scheduled_time && !m.court_id)
        .map((m: any) => m.id);
      if (leftoverIds.length > 0) {
        const { error: delErr } = await fromExt("club_champs_matches").delete().in("id", leftoverIds);
        if (delErr) throw delErr;
      }

      if (stillToInsert.length > 0) {
        const { error: insErr } = await fromExt("club_champs_matches").insert(stillToInsert as any);
        if (insErr) throw insErr;
      }
      return newRows.length;
    },
    onSuccess: (n, vars) => {
      if (vars?.silent) {
        toast.success(
          groupComplete
            ? `Play-offs finalised — ${n} match${n === 1 ? "" : "es"} seeded.`
            : `Play-off seeding updated (provisional) — ${n} match${n === 1 ? "" : "es"}.`,
        );
      } else {
        toast.success(`Generated ${n} play-off match${n === 1 ? "" : "es"}${groupComplete ? "" : " (provisional — will update as pool games finish)"}.`);
      }
      qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] });
    },
    onError: (err: any, vars) => {
      if (vars?.silent) return; // auto-runs stay quiet on failure
      toast.error(err.message || "Failed to generate play-offs");
    },
  });

  // ── Stage transition: pools → play-offs ─────────────────────────────
  // Completion of every pool game is the stage boundary. Only then are the
  // (already reserved, timed) play-off slots filled from the final pool
  // standings, which count stage=group rows only and are therefore frozen.
  // Before the boundary slots stay TBD; after it, filled/started slots are
  // never re-seeded automatically. Editing slot times never triggers this.
  // Viewing results never fills playoff slots. Generation remains an explicit organiser action.





  const swissControlsFor = (groupNumber: number) => {
    if (!isSwissForLeague(groupNumber) || !canManage) return null;
    const poolCount = Math.max(1, Number(swissPools[String(groupNumber)]) || 1);
    const targetRounds = Math.max(1, Number(swissRounds[String(groupNumber)]) || 0);
    const isDoubles = (champ as any).match_type === "doubles";
    const pools = assignPools(entries as SwissEntry[], groupNumber, poolCount, isDoubles);

    return (
      <div className="flex flex-col gap-2 mb-3 p-2 rounded-md border bg-muted/30">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-2">
          <Shuffle className="w-3 h-3" /> Swiss pairing · {poolCount} pool{poolCount === 1 ? "" : "s"} · {targetRounds || "?"} rounds
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: poolCount }).map((_, pi) => {
            const poolNumber = pi + 1;
            const poolMemberIds = new Set(
              (entries as any[])
                .filter((e) => e.group_number === groupNumber)
                .filter((e) => pools.get(entityIdForEntry(e as SwissEntry, isDoubles)) === poolNumber)
                .map((e) => e.club_member_id as string),
            );
            const poolMatches = (matches as any[]).filter(
              (m) =>
                m.group_number === groupNumber &&
                (m.pool_number ?? m.section_number ?? null) === poolNumber,
            );
            const roundsDone = new Set(poolMatches.map((m: any) => m.round_number).filter(Boolean));
            const anyIncomplete = poolMatches.some((m: any) => m.status !== "completed" && !m.is_bye);
            const nextRound = (Math.max(0, ...Array.from(roundsDone))) + 1;
            const disabled =
              !poolMemberIds.size ||
              anyIncomplete ||
              (targetRounds > 0 && nextRound > targetRounds) ||
              swissPairMutation.isPending;
            const label = String.fromCharCode(64 + poolNumber);
            return (
              <Button
                key={poolNumber}
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => swissPairMutation.mutate({ groupNumber, poolNumber, roundNumber: nextRound })}
                title={
                  anyIncomplete
                    ? "Finish all current-round matches before pairing next round"
                    : targetRounds > 0 && nextRound > targetRounds
                    ? "All configured rounds have been paired"
                    : `Auto-pair pool ${label}, round ${nextRound}`
                }
              >
                Pool {label} · Pair round {Math.min(nextRound, targetRounds || nextRound)}
                <Badge variant="secondary" className="ml-2 text-[10px]">{poolMemberIds.size} {isDoubles ? "pairs" : "players"}</Badge>
              </Button>
            );
          })}
        </div>
        <p className="text-[10px] text-muted-foreground">
          Current live Swiss engine (score-based): pairs each round by current score and avoids rematches. A saved round hint for this round is used instead while it still fits the pool. This is not the new fixed-position Swiss. Slots created as TBD — use “Reschedule TBD” above to place courts and times.
        </p>
      </div>
    );
  };


  // Safety-net: if the tournament is not visible on the current host (typically
  // because the user opened the invite link on www.squashhub.co.za but the
  // tournament belongs to a club subdomain like nsc.squashhub.co.za), look up
  // the owning club's subdomain and redirect to the correct host.
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    if (isLoading || champ || !champId) return;
    const host = window.location.hostname.toLowerCase();
    // Only attempt cross-host redirect on the production root domain.
    if (host !== "www.squashhub.co.za" && host !== "squashhub.co.za") return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await rpcExt("get_champ_host", { _champ_id: champId });
        if (error || cancelled) return;
        const row = Array.isArray(data) ? data[0] : data;
        const sub = row?.subdomain as string | undefined;
        if (sub) {
          setRedirecting(true);
          window.location.replace(`https://${sub}.squashhub.co.za/club-champs/${champId}`);
        }
      } catch {
        /* swallow — falls through to "Tournament not found" */
      }
    })();
    return () => { cancelled = true; };
  }, [isLoading, champ, champId]);

  if (embeddedChampId && isLoading) return <div role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading progression…</div>;
  if (isLoading || redirecting) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>;
  }

  if (!champ) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Tournament not found.</div>;
  }

  const playedDates = dayRange(champ.start_date, champ.end_date);
  const selfArranged = String((champ as any).scheduling_mode || "") === "self", longName = champ.name.length > 22;
  const playedTimes = selfArranged ? "players arrange their own games"
      : [(champ.play_days as number[] | null)?.map((d) => DAY_NAMES[d]).join(", "), champ.start_time && champ.end_time && `${champ.start_time.slice(0, 5)} to ${champ.end_time.slice(0, 5)}`].filter(Boolean).join(", ");
  const playedWhen = [playedDates, playedTimes].filter(Boolean).join(" · ");

  if (inlineStandings) return renderAllGroups();
  if (embeddedChampId) return <div className="space-y-4" data-testid="embedded-progression">{renderAllGroups()}</div>;


  return (
    <div className={memberPage ? "member-tournament bottom-nav-safe" : "min-h-screen bg-background p-4 md:p-8 pb-24"}>
      {memberPage && <div className="print:hidden"><PageHeader title={champ.name} subtitle={isMobile ? playedDates : playedWhen} backTo="/tournaments" /></div>}
      <div className={memberPage ? "px-4 space-y-6 print:space-y-4" : "max-w-5xl mx-auto space-y-6 print:space-y-4"}>
        {!memberPage && <div className="flex items-center justify-between print:hidden">
          <button onClick={() => window.history.length > 1 ? window.history.back() : (window.location.href = "/league-games")} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div className="flex gap-2 flex-wrap justify-end">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-1" /> Print / PDF
            </Button>
            <Button variant="outline" size="sm" onClick={exportCSV}>
              <FileSpreadsheet className="w-4 h-4 mr-1" /> Export CSV
            </Button>
          </div>
        </div>}


        <div className="hidden print:flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
          <span className="max-w-52 text-right">{printBranding?.clubName}</span>
          {printBranding?.clubLogoUrl && <img src={printBranding.clubLogoUrl} alt="" className="h-8 w-8 object-contain" />}
        </div>
        <div className={memberPage && !organiserMeta?.name ? "hidden print:block" : "text-center"}>
          <div className={memberPage ? "hidden print:block" : undefined}>
            <h1 className="text-2xl md:text-3xl font-bold font-heading">{champ.name}</h1>
            {memberPage ? <p className="text-muted-foreground">{playedWhen}</p> : <>
              <p className="text-muted-foreground">
                {champ.start_date} to {champ.end_date}
              </p>
              <p className="text-sm text-muted-foreground">
                {String((champ as any).scheduling_mode || "") === "self"
                  ? "Players arrange their own games — no fixed court times"
                  : `${(champ.play_days as number[])?.map((d: number) => DAY_NAMES[d]).join(", ")} · ${champ.start_time?.slice(0, 5)} – ${champ.end_time?.slice(0, 5)}`}
              </p>
            </>}
          </div>
          {organiserMeta?.name && (
            <p className="text-sm text-muted-foreground mt-1" data-testid="tournament-organiser-line">
              Organiser: {organiserMeta.name}
              {organiserMember?.phone && <> · <a href={`tel:${organiserMember.phone}`} className="hover:text-foreground underline-offset-2 hover:underline">{organiserMember.phone}</a></>}
            </p>
          )}
        </div>
        {/* The top has one line for the name and one for the dates; what doesn't fit there stands here. */}
        {memberPage && isMobile && (longName || playedTimes) && <p className="-mb-3 text-sm text-muted-foreground print:hidden">{longName && <strong className="block text-base text-foreground">{champ.name}</strong>}{playedTimes && (selfArranged ? "Players arrange their own games" : `Played on ${playedTimes}`)}</p>}
        <TournamentPlayerInfoNotice tournamentId={champId} />

        {canManage && (
          <Card className="print:hidden border-primary/40" data-testid="tournament-admin">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Settings2 className="w-4 h-4" /> Tournament Administration
                <Badge variant="outline" className="text-[10px]">Admin only</Badge>
                <Button size="sm" variant="ghost" className="ml-auto h-7 px-2" onClick={() => setAdminOpen((v) => !v)}
                  aria-label={adminOpen ? "Hide tournament administration" : "Show tournament administration"}>
                  {adminOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </Button>
              </CardTitle>
            </CardHeader>
            {adminOpen && (
              <CardContent className="space-y-4">
                <div className="flex gap-2 flex-wrap">
            {canManage && unassignedCount > 0 && (
              <Button
                variant="default"
                size="sm"
                onClick={() => rescheduleUnassigned.mutate()}
                disabled={rescheduleUnassigned.isPending}
              >
                {rescheduleUnassigned.isPending ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <CalendarClock className="w-4 h-4 mr-1" />
                )}
                Reschedule {unassignedCount} TBD match{unassignedCount === 1 ? "" : "es"}
              </Button>
            )}
            {canManage && !isStructured && enablePlayoffs && !playoffsComplete && String((champ as any)?.status || "").toLowerCase() !== "completed" && (
              <Button
                variant={groupComplete ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  const filled = playoffMatches.some((m: any) => m.player_a_member_id || m.player_b_member_id);
                  if (filled && !window.confirm(
                    "Play-offs are already filled from the pool standings. Rebuild them? Started or scored play-off games will not be changed.",
                  )) return;
                  generatePlayoffs.mutate({});
                }}
                disabled={groupResultsCount === 0 || generatePlayoffs.isPending}
                title={
                  groupResultsCount === 0
                    ? "Play at least one group match first"
                    : groupComplete
                      ? "Final seeding — pool stage complete"
                      : "Provisional seeding from current positions; updates automatically after every pool result"
                }
              >
                {generatePlayoffs.isPending ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Trophy className="w-4 h-4 mr-1" />
                )}
                {playoffsExist
                  ? groupComplete ? "Regenerate play-offs" : "Re-seed play-offs (provisional)"
                  : "Generate play-offs"}
              </Button>

            )}
                  {isStructured && (
                    <Button size="sm" variant="outline" onClick={() => navigate(`/beta-tournament/${champId}`)}>Open the tournament control page</Button>
                  )}
                </div>
                <MatchDayAccessCard kind="tournament" competitionId={champId!} competitionName={String((champ as any)?.name || "Tournament")} />
                {isStructured && <KnockoutNextActions champId={champId!} />}
                {isStructured && arch?.builder_spec && (
                  <StructuredEnginePanel
                    collapsibleStageProgress
                    champId={champId!}
                    spec={arch.builder_spec}
                    matches={matches as any[]}
                    nameOf={(id) => {
                      const e: any = (entries as any[]).find((x: any) => x.club_member_id === id || x.partner_member_id === id);
                      if (!e) return "Player";
                      return e.club_member_id === id ? (e.club_members?.name || "Player") : (e.partner?.name || "Player");
                    }}
                  />
                )}
                {isStructured && !diamondEvent && (
                  <div className="space-y-1">
                    <StandingsAwardsSection
                      tournamentId={champId!}
                      onSaved={() => qc.invalidateQueries({ queryKey: ["club-champ-arch", champId] })}
                    />
                    <p className="text-[11px] text-muted-foreground">Same settings as Setup → Standings &amp; awards — changes here are saved to the tournament and show there too.</p>
                  </div>
                )}
        {canManage && allRegistrations.length > 0 && (() => {
          const hasFee = Number((champ as any)?.entry_fee_cents || 0) > 0;
          const DECLINED = new Set(["cancelled"]);
          const PAID_STATUSES = new Set(["paid", "waived"]);
          const nameOf = (r: any) => r.member?.name || r.member?.profiles?.name || "Unknown";

          const buckets = {
            notInvited: [] as any[],
            invitedPending: [] as any[],
            confirmed: [] as any[],
            declined: [] as any[],
          };
          allRegistrations.forEach((r: any) => {
            const s = String(r.status || "").toLowerCase();
            if (DECLINED.has(s)) { buckets.declined.push(r); return; }
            if (r.confirmed_at) { buckets.confirmed.push(r); return; }
            if (!r.invited_at && !r.invited_by_admin) { buckets.notInvited.push(r); return; }
            buckets.invitedPending.push(r);
          });

          const paidCount = allRegistrations.filter((r: any) =>
            PAID_STATUSES.has(String(r.status || "").toLowerCase()) || (r.fee_paid_cents || 0) > 0
          ).length;
          const totalActive = allRegistrations.filter((r: any) => !DECLINED.has(String(r.status || "").toLowerCase())).length;

          const markInvited = async (ids: string[]) => {
            const { error } = await fromExt("club_champs_registrations")
              .update({ invited_at: new Date().toISOString() })
              .in("id", ids)
              .is("invited_at", null);
            if (error) { toast.error(error.message); return; }
            toast.success(`Marked ${ids.length} as invited`);
            qc.invalidateQueries({ queryKey: ["club-champ-registrations-all", champId] });
          };
          const confirmAll = async (rows: any[]) => {
            const ids = rows.filter((r: any) => !r.confirmed_at).map((r: any) => r.id);
            if (!ids.length) return;
            const { error } = await fromExt("club_champs_registrations")
              .update({ confirmed_at: new Date().toISOString(), confirmation_source: "admin" })
              .in("id", ids)
              .is("confirmed_at", null);
            if (error) { toast.error(error.message); return; }
            toast.success(`Confirmed ${ids.length} player${ids.length === 1 ? "" : "s"}`);
            qc.invalidateQueries({ queryKey: ["club-champ-registrations-all", champId] });
            // Confirmed players join the list the draw is made from straight away.
            qc.invalidateQueries({ queryKey: ["club-champ-entries", champId] });
          };
          const toggleConfirmed = async (r: any) => {
            const patch: any = r.confirmed_at
              ? { confirmed_at: null, confirmed_by: null, confirmation_source: null }
              : { confirmed_at: new Date().toISOString(), confirmation_source: "admin" };
            const { error } = await fromExt("club_champs_registrations").update(patch).eq("id", r.id);
            if (error) { toast.error(error.message); return; }
            qc.invalidateQueries({ queryKey: ["club-champ-registrations-all", champId] });
            qc.invalidateQueries({ queryKey: ["club-champ-entries", champId] });
          };
          const toggleWithdrawnKeep = async (r: any) => {
            const on = !r.withdrawn_keep_position;
            if (on && !window.confirm(`${nameOf(r)} keeps their position, and every new game against them becomes a walkover win for the opponent. Continue?`)) return;
            const { error } = await fromExt("club_champs_registrations")
              .update({ withdrawn_keep_position: on, withdrawn_reason: on ? "withdrawn" : null }).eq("id", r.id);
            if (error) { toast.error(error.message); return; }
            toast.success(on ? "Marked withdrawn – position kept as a bye" : "Player back in normal play");
            qc.invalidateQueries({ queryKey: ["club-champ-registrations-all", champId] });
            qc.invalidateQueries({ queryKey: ["club-champ-registrations", champId] });
          };

          const Row = ({ r, showInvite }: { r: any; showInvite?: boolean }) => {
            const isPaid = PAID_STATUSES.has(String(r.status || "").toLowerCase()) || (r.fee_paid_cents || 0) > 0;
            return (
              <li className="flex items-center gap-1.5 text-sm px-2 py-1 rounded bg-background/60 border">
                <span className="flex-1 min-w-0 truncate">{nameOf(r)}</span>
                {hasFee && (
                  <Badge variant={isPaid ? "default" : "outline"} className="text-[10px] px-1 py-0">
                    {isPaid ? "Paid" : "Unpaid"}
                  </Badge>
                )}
                {showInvite && !r.invited_at && (
                  <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => markInvited([r.id])}>
                    Mark invited
                  </Button>
                )}
                {!DECLINED.has(String(r.status || "").toLowerCase()) && (
                  <Button
                    size="sm"
                    variant={r.confirmed_at ? "secondary" : "ghost"}
                    className="h-6 px-1.5 text-[10px]"
                    onClick={() => toggleConfirmed(r)}
                  >
                    {r.confirmed_at ? "Unconfirm" : "Confirm"}
                  </Button>
                )}
                {r.confirmed_at && !DECLINED.has(String(r.status || "").toLowerCase()) && (
                  <Button
                    size="sm"
                    variant={r.withdrawn_keep_position ? "destructive" : "ghost"}
                    className="h-6 px-1.5 text-[10px]"
                    title="Player withdrew but keeps their position; every new game against them is a walkover win for the opponent"
                    onClick={() => toggleWithdrawnKeep(r)}
                  >
                    {r.withdrawn_keep_position ? "Withdrawn (bye) – undo" : "Withdraw, keep position"}
                  </Button>
                )}
              </li>
            );
          };

          const Section = ({ icon: Icon, label, items, tone, showInvite }: any) => (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Icon className={cn("w-3.5 h-3.5", tone)} /> {label} ({items.length})
              </div>
              {items.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">None</p>
              ) : (
                <ul className="space-y-1">
                  {items.map((r: any) => <Row key={r.id} r={r} showInvite={showInvite} />)}
                </ul>
              )}
            </div>
          );

          return (
            <Card className="print:hidden">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> Attendance Confirmations
                  {hasFee && (
                    <Badge variant="outline" className="text-[10px]">
                      Paid {paidCount}/{totalActive}
                    </Badge>
                  )}
                  <Badge variant="outline" className="ml-auto text-[10px]">Admin only</Badge>
                  {buckets.notInvited.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => markInvited(buckets.notInvited.map((r: any) => r.id))}
                    >
                      Mark all {buckets.notInvited.length} as invited
                    </Button>
                  )}
                  {buckets.invitedPending.some((r: any) => !r.confirmed_at) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => confirmAll(buckets.invitedPending)}
                    >
                      Confirm all {buckets.invitedPending.filter((r: any) => !r.confirmed_at).length} awaiting
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    onClick={() => setConfirmationsOpen((v) => !v)}
                    aria-label={confirmationsOpen ? "Hide confirmations" : "Show confirmations"}
                  >
                    {confirmationsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </Button>
                </CardTitle>
              </CardHeader>
              {confirmationsOpen && (
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Section icon={Clock} tone="text-muted-foreground" label="Not invited" items={buckets.notInvited} showInvite />
                    <Section icon={Clock} tone="text-amber-600" label="Invited – awaiting" items={buckets.invitedPending} />
                    <Section icon={CheckCircle2} tone="text-green-600" label="Confirmed" items={buckets.confirmed} />
                    <Section icon={XCircle} tone="text-red-600" label="Declined" items={buckets.declined} />
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-3">
                    {hasFee
                      ? "Paid and Confirmed are tracked separately. A player is ready when both are ticked."
                      : "This tournament has no entry fee — only confirmation is tracked."}
                  </p>
                </CardContent>
              )}
            </Card>
          );
        })()}
              </CardContent>
            )}
          </Card>
        )}


        {/* Entered players: the tournament WhatsApp group stays one tap away (hidden when none). */}
        {myMemberId && registrations.some((r: any) => (r.club_member_id === myMemberId || r.partner_member_id === myMemberId) && !["cancelled", "withdrawn", "declined"].includes(String(r.status))) && (
          <JoinWhatsAppGroupButton champId={champId} />
        )}

        {/* Draw already published, but my own entry fee is still outstanding. */}
        {groupNumbers.length > 0 && myMemberId && (() => {
          const myReg: any = registrations.find(
            (r: any) => r.club_member_id === myMemberId || r.partner_member_id === myMemberId,
          );
          if (!myReg || !["pending_payment", "pending_eft", "invited"].includes(String(myReg.status))) return null;
          return (
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="text-lg">Your entry</CardTitle>
              </CardHeader>
              <CardContent>
                <div id="tournament-register-card">
                  <TournamentRegisterCard
                    champ={champ}
                    clubId={champ.club_id}
                    memberId={myMemberId}
                    paymentGateway={clubInfo?.payment_gateway || null}
                  />
                </div>
              </CardContent>
            </Card>
          );
        })()}

        {groupNumbers.length === 0 && !diamondEvent && !(diamondLoading && !inlineStandings) && (

          <Card className="border-primary/20 bg-primary/5">
            <CardHeader>
              <CardTitle className="text-lg">Registration pending</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                The tournament schedule will appear here once players have accepted and registrations are finalized.
              </p>
              {myMemberId ? (
                (() => {
                  const myReg = registrations.find(
                    (r: any) => r.club_member_id === myMemberId || r.partner_member_id === myMemberId,
                  );
                  const isInviteOnly = champ.registration_mode === "invite";
                  // In invite mode, only show the register card to invitees (anyone with a
                  // pre-created registration row). In open mode, show to everyone.
                  if (isInviteOnly && !myReg) {
                    return (
                      <p className="text-sm text-muted-foreground">
                        This tournament is invitation only. You haven't been invited — please contact the tournament organiser if you'd like to take part.
                      </p>
                    );
                  }
                  return (
                    <div id="tournament-register-card">
                      <TournamentRegisterCard
                        champ={champ}
                        clubId={champ.club_id}
                        memberId={myMemberId}
                        paymentGateway={clubInfo?.payment_gateway || null}
                        allowSelfSignup
                      />
                    </div>
                  );
                })()
              ) : (
                <p className="text-sm text-muted-foreground">Please sign in with the invited member account to respond.</p>
              )}

              {(() => {
                // Hide players who have already been chosen as someone else's partner
                // so they don't show up twice (once as the paired team, once as a solo entry).
                const partneredIds = new Set<string>(
                  registrations
                    .filter((r: any) => r.partner_member_id)
                    .map((r: any) => r.partner_member_id as string),
                );
                const visible = registrations.filter(
                  (r: any) => !partneredIds.has(r.club_member_id),
                );
                const entryFor = (memberId: string) =>
                  entries.find((e: any) => e.club_member_id === memberId || e.partner_member_id === memberId);
                const byLeaguePos = (a: any, b: any) => {
                  const ea = entryFor(a.club_member_id);
                  const eb = entryFor(b.club_member_id);
                  const ga = ea?.group_number ?? Number.MAX_SAFE_INTEGER;
                  const gb = eb?.group_number ?? Number.MAX_SAFE_INTEGER;
                  if (ga !== gb) return ga - gb;
                  // Sort by the player's actual league rank within their league
                  // (e.g. Terence = #1 in 7th League). Falls back to entry order.
                  const ra = playerRankByMember.get(a.club_member_id) ?? Number.MAX_SAFE_INTEGER;
                  const rb = playerRankByMember.get(b.club_member_id) ?? Number.MAX_SAFE_INTEGER;
                  if (ra !== rb) return ra - rb;
                  const oa = ea?.order_index ?? Number.MAX_SAFE_INTEGER;
                  const ob = eb?.order_index ?? Number.MAX_SAFE_INTEGER;
                  if (oa !== ob) return oa - ob;
                  return getPlayerName(a.member).localeCompare(getPlayerName(b.member));
                };
                // Shared entrant classification — the Players list, the draw and
                // the organiser tools must never disagree about who is in.
                const feeRequired =
                  Number((champ as any)?.entry_fee_cents || 0) > 0 && !!(champ as any)?.payment_required;
                const byCategory = (c: EntrantCategory) =>
                  visible.filter((r: any) => classifyEntrant(r, { paymentRequired: feeRequired }) === c).sort(byLeaguePos);
                const registered = byCategory("registered");
                // Accepted the invitation but the entry fee is still outstanding.
                const accepted = byCategory("accepted");
                const invited = [...byCategory("payment_pending"), ...byCategory("pending_invite")].sort(byLeaguePos);





                const renderRow = (r: any, kind: "registered" | "accepted" | "invited") => {
                  const name = getPlayerName(r.member);
                  const partnerName = r.partner ? getPlayerName(r.partner) : null;
                  const isMe = r.club_member_id === myMemberId || r.partner_member_id === myMemberId;
                  const myInvite = isMe && kind !== "registered";

                  const e = entryFor(r.club_member_id);
                  const rank = playerRankByMember.get(r.club_member_id);
                  const posLabel = e ? `L${e.group_number}·#${rank ?? ((e.order_index ?? 0) + 1)}` : null;
                  return (
                    <li
                      key={r.id}
                      onClick={myInvite ? () => {
                        document.getElementById("tournament-register-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
                      } : undefined}
                      className={cn(
                        "flex items-center gap-2 text-sm p-2 rounded bg-background/60 border",
                        isMe && "ring-1 ring-primary/40",
                        myInvite && "cursor-pointer hover:bg-primary/10",
                      )}
                    >
                      {posLabel && (
                        <Badge variant="outline" className="text-[9px] font-mono shrink-0">{posLabel}</Badge>
                      )}
                      <span className="font-medium flex-1 truncate">
                        {name}
                        {partnerName && <span className="text-muted-foreground"> & {partnerName}</span>}
                        {isMe && <Badge variant="secondary" className="text-[9px] ml-1.5">You</Badge>}
                        {myInvite && <span className="text-[10px] text-primary ml-1.5">· click to {kind === "accepted" ? "pay" : "register"}</span>}
                      </span>
                      <Badge variant={kind === "registered" ? "default" : kind === "accepted" ? "secondary" : "outline"} className="text-[10px]">
                        {kind === "registered"
                          ? (r.status === "waived" ? "Entered" : "Registered")
                          : kind === "accepted"
                            ? (r.status === "pending_eft" ? "Accepted · EFT pending" : "Accepted · fee due")
                            : r.status === "pending_eft" ? "EFT pending" : "Invited"}
                      </Badge>
                    </li>
                  );
                };

                return (
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                        Registered Players ({registered.length})
                      </p>
                      {registered.length === 0 ? (
                        <p className="text-sm text-muted-foreground italic">No one has registered yet.</p>
                      ) : (
                        <ul className="space-y-1.5">{registered.map((r) => renderRow(r, "registered"))}</ul>
                      )}
                    </div>

                    {accepted.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                          Accepted — Entry Fee Outstanding ({accepted.length})
                        </p>
                        <ul className="space-y-1.5">{accepted.map((r) => renderRow(r, "accepted"))}</ul>
                      </div>
                    )}

                    {invited.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                          Invited — Awaiting Reply ({invited.length})
                        </p>
                        <ul className="space-y-1.5">{invited.map((r) => renderRow(r, "invited"))}</ul>
                      </div>
                    )}

                  </div>
                );
              })()}
            </CardContent>
          </Card>
        )}

        {groupNumbers.length > 0 && myMemberId && myMatches.length > 0 ? (

          <Tabs defaultValue="all-groups" className="space-y-4">
            <TabsList className="w-full">
              <TabsTrigger value="all-groups" className="flex-1">All Leagues</TabsTrigger>
              <TabsTrigger value="my-fixtures" className="flex-1 gap-1"><User className="w-3.5 h-3.5" /> My Fixtures</TabsTrigger>
            </TabsList>

            <TabsContent value="my-fixtures" className="space-y-4">
              {/* My league standings */}
              {myGroupNumbers.map((gn: number) => {
                return (
                  <Card key={gn}>
                    <CardHeader><CardTitle className="text-lg">{getGroupLabel(labelChamp, gn)}</CardTitle>{(() => { const mu = matchupForGroup(matchups, gn); return mu ? <p className="text-xs text-muted-foreground">Matchup: {matchupHeading(mu, (g) => getGroupLabel(labelChamp, g))}</p> : null; })()}</CardHeader>
                    <CardContent>
                      {renderGroupStandings(gn)}
                    </CardContent>
                  </Card>
                );
              })}


              {/* My fixtures list */}
              <Card>
                <CardHeader><CardTitle className="text-lg">My Schedule</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-1.5">
                    {myMatches.map((m: any) => {
                      const isA = m.player_a_member_id === myMemberId || m.partner_a_member_id === myMemberId;
                      const opponent = isA ? getMatchTeamB(m) : getMatchTeamA(m);
                      const won = m.winner_member_id === myMemberId;
                      const lost = m.winner_member_id && m.winner_member_id !== myMemberId;
                      const isBye = isByeFixture(m);

                      const dateLabel = m.scheduled_date ? format(new Date(m.scheduled_date), "EEE dd MMM") : isBye ? `Round ${m.round_number}` : memberPage ? "No date yet" : "TBD";
                      const timeLabel = isBye ? "—" : (m.scheduled_time?.slice(0, 5) || (memberPage ? "" : "TBD"));
                      const statusLabel = isBye
                        ? (byeHandling === "walkover_win" ? "Bye · walkover" : "Bye")
                        : m.status === "completed" ? (won ? "Won" : lost ? "Lost" : "Played")
                        : memberPage ? (m.status === "in_progress" ? "On court now" : "To play") : m.status;
                      return (
                        <div key={m.id} className={cn(
                          "text-sm p-2 rounded",
                          isBye ? "bg-amber-500/10 border border-amber-500/20" :
                          m.status === "completed"
                            ? won ? "bg-green-500/10" : lost ? "bg-destructive/10" : "bg-muted/50"
                            : "bg-muted/50"
                        )}>
                          {/* Top row: date · time · court · status */}
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">{dateLabel}</span>
                            <span>{timeLabel}</span>
                            {!isBye && m.court && <span>· {m.court.name}</span>}
                            <Badge
                              variant={isBye ? "outline" : m.status === "completed" ? (won ? "default" : "secondary") : "secondary"}
                              className={cn("ml-auto text-[10px] shrink-0", isBye && "border-amber-500/40 text-amber-600 dark:text-amber-400")}
                            >
                              {statusLabel}
                            </Badge>
                          </div>
                          {/* Bottom row: opponent + score */}
                          <div className="mt-1 flex items-center gap-2">
                            <span className="font-medium flex-1 min-w-0 break-words">
                              {isBye ? "Bye — you advance to the next round" : `vs ${opponent}`}
                            </span>
                            {!isBye && m.score && <Badge variant="secondary" className="text-xs shrink-0">{m.score}</Badge>}
                          </div>
                          {!isBye && m.status === "completed" && (
                            <div className="mt-0.5 flex justify-end">
                              <RequestCorrectionDialog champId={champ.id} matchId={m.id} currentScore={m.score} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="all-groups" className="space-y-4">
              {renderAllGroups()}
            </TabsContent>
          </Tabs>
        ) : groupNumbers.length > 0 ? (
          <div className="space-y-4">{renderAllGroups()}</div>
        ) : null}
        {memberPage && (
          <div className="member-tournament-files print:hidden">
            <Button variant="outline" onClick={() => window.print()}>Print or save as PDF</Button>
            <Button variant="outline" onClick={exportCSV}>Save as a spreadsheet</Button>
          </div>
        )}
      </div>

      <NoShowInjuredDialog
        open={!!noShowMatch}
        onOpenChange={(o) => { if (!o) setNoShowMatch(null); }}
        champId={champId!}
        match={noShowMatch}
        champ={champ}
        allMatches={matches}
        getName={(memberId) => {
          if (!memberId) return "";
          const fromMatch = matches.find(
            (m: any) => m.player_a_member_id === memberId || m.player_b_member_id === memberId,
          );
          if (fromMatch) {
            if (fromMatch.player_a_member_id === memberId) return getPlayerName(fromMatch.player_a);
            if (fromMatch.player_b_member_id === memberId) return getPlayerName(fromMatch.player_b);
          }
          const entry = entries.find(
            (e: any) => e.club_member_id === memberId || e.partner_member_id === memberId,
          );
          if (entry) {
            if (entry.club_member_id === memberId) return entry.club_members?.name || entry.club_members?.profiles?.name || "Unknown";
            if (entry.partner_member_id === memberId) return entry.partner?.name || "Unknown";
          }
          return "Unknown";
        }}
      />

      <CorrectResultDialog
        open={!!resultMatch && resultMatch.status === "completed"}
        onOpenChange={open => { if (!open) setResultMatch(null); }}
        match={resultMatch}
        playerAName={resultMatch ? getMatchTeamA(resultMatch) : ""}
        playerBName={resultMatch ? getMatchTeamB(resultMatch) : ""}
        onSaved={() => qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] })}
      />
      <EnterResultDialog
        open={!!resultMatch && resultMatch.status !== "completed"}
        onOpenChange={(o) => { if (!o) setResultMatch(null); }}
        clubId={(champ as any)?.club_id}
        match={resultMatch}
        playerAName={resultMatch ? getPlayerName(resultMatch.player_a) : ""}
        playerBName={resultMatch ? getPlayerName(resultMatch.player_b) : ""}
        bestOf={(champ as any)?.best_of ?? null}
        pointsTarget={(champ as any)?.points_per_game ?? null}
        scoringMode={(champ as any)?.scoring_mode ?? null}
        onSaved={() => qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] })}
      />
      <ResetResultDialog match={resetMatch} onClose={() => setResetMatch(null)}
        playerAName={resetMatch ? getMatchTeamA(resetMatch) : ""}
        playerBName={resetMatch ? getMatchTeamB(resetMatch) : ""} />

      <EnterResultConfirmDialog
        open={!!confirmResultMatch}
        onOpenChange={(o) => { if (!o) setConfirmResultMatch(null); }}
        playerAName={confirmResultMatch ? getMatchTeamA(confirmResultMatch) : ""}
        playerBName={confirmResultMatch ? getMatchTeamB(confirmResultMatch) : ""}
        onConfirm={() => { setResultMatch(confirmResultMatch); setConfirmResultMatch(null); }}
      />


      <ScheduleMatchDialog
        open={!!scheduleMatch}
        onOpenChange={(o) => { if (!o) setScheduleMatch(null); }}
        clubId={(champ as any)?.club_id}
        match={scheduleMatch}
        canManage={canMoveGames}
        allowedCourtIds={(champ as any)?.court_ids ?? []}
        opponentName={scheduleMatch ? `${getMatchTeamA(scheduleMatch)} vs ${getMatchTeamB(scheduleMatch)}` : undefined}
        durationMinutes={(champ as any)?.match_duration_minutes ?? undefined}
        
      />

      <ReplacePlayerDialog
        open={!!replaceMatch}
        onOpenChange={(o) => { if (!o) setReplaceMatch(null); }}
        clubId={(champ as any)?.club_id}
        match={replaceMatch}
        isDoubles={(champ as any)?.match_type === "doubles" || (champ as any)?.match_type === "mixed"}
        candidates={(() => {
          if (!replaceMatch) return [];
          const out = eliminatedMemberIds(matches as any[]);
          const gn = (replaceMatch as any).group_number ?? null;
          const seen = new Set<string>();
          const list: { id: string; name: string }[] = [];
          (entries as any[]).forEach((e: any) => {
            if (gn != null && e.group_number != null && e.group_number !== gn) return;
            [e.club_members, e.partner].forEach((p: any) => {
              if (!p?.id || seen.has(p.id) || out.has(p.id)) return;
              seen.add(p.id);
              list.push({ id: p.id, name: p.name || p.profiles?.name || "Player" });
            });
          });
          return list.sort((a, b) => a.name.localeCompare(b.name));
        })()}
        getName={(memberId) => {
          if (!memberId || !replaceMatch) return "";
          if (memberId === replaceMatch.player_a_member_id) return getPlayerName(replaceMatch.player_a);
          if (memberId === replaceMatch.player_b_member_id) return getPlayerName(replaceMatch.player_b);
          if (memberId === replaceMatch.partner_a_member_id) return getPlayerName(replaceMatch.partner_a);
          if (memberId === replaceMatch.partner_b_member_id) return getPlayerName(replaceMatch.partner_b);
          return "";
        }}
        onSaved={() => qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] })}
      />

    </div>
  );


  function computeLeagueTotals() {
    const memberToGroup = new Map<string, number>();
    entries.forEach((e: any) => {
      if (e.club_member_id) memberToGroup.set(e.club_member_id, e.group_number);
      if (e.partner_member_id) memberToGroup.set(e.partner_member_id, e.group_number);
    });
    const totals = new Map<number, { gp: number; won: number; lost: number; pf: number; pa: number }>();
    groupNumbers.forEach((gn: number) => totals.set(gn, { gp: 0, won: 0, lost: 0, pf: 0, pa: 0 }));

    const completed = matches.filter((m: any) => !m.is_bye && m.status === "completed");
    for (const m of completed) {
      const aGroup = memberToGroup.get(m.player_a_member_id) ?? (isDoubles ? memberToGroup.get(m.partner_a_member_id) : undefined);
      const bGroup = memberToGroup.get(m.player_b_member_id) ?? (isDoubles ? memberToGroup.get(m.partner_b_member_id) : undefined);
      if (aGroup == null || bGroup == null || aGroup === bGroup) continue;
      const a = Number(m.side_a_points) || 0;
      const b = Number(m.side_b_points) || 0;
      const tA = totals.get(aGroup)!;
      const tB = totals.get(bGroup)!;
      tA.gp += 1; tB.gp += 1;
      tA.pf += a; tA.pa += b;
      tB.pf += b; tB.pa += a;
      if (a > b) { tA.won += 1; tB.lost += 1; }
      else if (b > a) { tB.won += 1; tA.lost += 1; }
    }
    return totals;
  }

  function renderCrossLeagueSummary() {
    if (!isCrossLeague || groupNumbers.length < 2) return null;
    const totals = computeLeagueTotals();
    const rows = groupNumbers.map((gn: number) => ({ gn, ...totals.get(gn)! }));
    const anyPlayed = rows.some((r) => r.gp > 0);
    const maxPf = Math.max(...rows.map((r) => r.pf));
    const winners = rows.filter((r) => r.pf === maxPf).map((r) => r.gn);

    return (
      <Card className="border-primary/40">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            League vs League — Summary
            {!anyPlayed ? (
              <Badge variant="secondary" className="ml-auto">Awaiting results</Badge>
            ) : winners.length === 1 ? (
              <Badge className="ml-auto">{getGroupLabel(labelChamp, winners[0])} leading</Badge>
            ) : (
              <Badge variant="secondary" className="ml-auto">Tied</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 font-medium">League</th>
                  <th className="pb-2 font-medium text-center" title="Cross-league games played">GP</th>
                  <th className="pb-2 font-medium text-center">W</th>
                  <th className="pb-2 font-medium text-center">L</th>
                  <th className="pb-2 font-medium text-center" title="Total points scored">PF</th>
                  <th className="pb-2 font-medium text-center" title="Total points conceded">PA</th>
                  <th className="pb-2 font-medium text-center" title="Points difference">+/-</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const sorted = [...rows].sort((a, b) => b.pf - a.pf || (b.pf - b.pa) - (a.pf - a.pa));
                  return sorted.map((r, i) => {
                    const diff = r.pf - r.pa;
                    const isWinner = winners.length === 1 && winners[0] === r.gn;
                    const rowStyle = getRankRowStyle(i, sorted.length);
                    return (
                      <tr key={r.gn} style={rowStyle} className={cn("border-b border-border/30", isWinner && "font-semibold")}>
                        <td className="py-2">{getGroupLabel(labelChamp, r.gn)}{isWinner && <Badge variant="default" className="text-[9px] ml-2">Leading</Badge>}</td>
                        <td className="py-2 text-center tabular-nums">{r.gp}</td>
                        <td className="py-2 text-center tabular-nums">{r.won}</td>
                        <td className="py-2 text-center tabular-nums">{r.lost}</td>
                        <td className="py-2 text-center font-semibold tabular-nums">{r.pf}</td>
                        <td className="py-2 text-center tabular-nums">{r.pa}</td>
                        <td className="py-2 text-center tabular-nums">{diff > 0 ? `+${diff}` : diff}</td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            Winner ranked by total points scored (PF) across cross-league matches.
          </p>
        </CardContent>
      </Card>
    );
  }

  /** Detach the court booking from a fixture — the fixture and any result stay. */
  async function clearFixtureSchedule(m: any) {
    const { error } = await rpcExt("unschedule_champ_match", { p_match_id: m.id });
    if (error) {
      toast.error(error.message || "Could not clear this match's court and time.");
      return;
    }
    toast.success("Court and time cleared — the fixture is kept and can be rescheduled.");
    qc.invalidateQueries({ queryKey: ["club-champ-matches", champId] });
    qc.invalidateQueries({ queryKey: ["bookings"] });
  }

  // The fixture's applicable round deadline: its own play_by wins, then the
  // round/stage deadline (live round rows merged over the planned list, with
  // play-off milestones for knockout stages). Repeated on every fixture card
  // so the date stays visible on mobile once the round header scrolls away.
  // Function declaration (hoisted): the component's main return sits above
  // this point, so `const` values here would never be initialised.
  function playByForMatch(m: any): string | null {
    const own = typeof m?.play_by === "string" ? m.play_by.slice(0, 10) : "";
    if (own) return own;
    if (m?.stage_key && stageSched.get(m.stage_key)) {
      return resolveFixtureSchedule(m, { stage: stageSched.get(m.stage_key), rows: champRounds as any[] }).playBy;
    }
    // A player-booked slot is not a fixed session: retain its round deadline.
    if (centrallyScheduled(m)) return null;
    if (isPlayoffGame(m)) {
      if (!m?.stage_key) return playoffDeadline(parseMilestonesForDates((champ as any)?.milestone_play_by) as any, m.stage_label, m.stage);
      const r = (champRounds as any[]).find((x) => x.id === m.round_id);
      return r?.play_by ? String(r.play_by).slice(0, 10) : null;
    }
    const fixtureDeadlines = mergeRoundDeadlines(
      parseRoundDeadlines((champ as any)?.round_play_by),
      champRounds as any[],
    );
    const fixtureMilestones = parseMilestonesForDates((champ as any)?.milestone_play_by);
    return deadlineForStage(fixtureDeadlines, m.round_number, m.stage_label ?? m.stage, fixtureMilestones);
  }

  function renderMatchRow(m: any) {

    const mine = isMyMatch(m);
    const completed = m.status === "completed";
    const isBye = !!m.is_bye;
    // Planned play-off slot (pool position / "Winner QF1"): shown, but no booking, result or no-show actions.
    const awaitingQualification = !completed && !isBye && (!m.player_a_member_id || !m.player_b_member_id);
    const winnerIsA = !isBye && completed && m.winner_member_id === m.player_a_member_id;
    const winnerIsB = !isBye && completed && m.winner_member_id === m.player_b_member_id;
    // Knockout / play-off loser stays listed but is struck through.
    const koOut = eliminatedSide(m);


    let gameBadges: { a: number; b: number }[] = [];
    if (!isBye && m.game_scores) {
      try {
        const gs = JSON.parse(m.game_scores);
        gameBadges = gs.sets || [];
      } catch { /* ignore */ }
    }

    // Byes are personal information, not a fixture: they only appear in the
    // player's own "My Schedule" list, never in the shared fixtures/results.
    if (isBye) return null;


    const bellActive = !!m.bell_ends_at && new Date(m.bell_ends_at).getTime() > Date.now();
    const paused = typeof m.bell_paused_seconds === "number" && m.bell_paused_seconds > 0;
    const bellStopped = !m.bell_ends_at && m.bell_paused_seconds === 0;
    const hasPoints = (m.side_a_points ?? 0) > 0 || (m.side_b_points ?? 0) > 0;
    const isLiveMatch = !completed && !bellStopped && m.status === "in_progress" && (isBells ? (bellActive || paused) : hasPoints);
    const liveAAhead = isLiveMatch && (m.side_a_points ?? 0) > (m.side_b_points ?? 0);
    const liveBAhead = isLiveMatch && (m.side_b_points ?? 0) > (m.side_a_points ?? 0);

    return (
      <div key={m.id} className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-sm p-2 rounded",
        mine ? "bg-primary/10 border border-primary/20" : completed ? "bg-muted/30" : "bg-muted/50"
      )}>
        <span className="text-muted-foreground w-24 shrink-0 text-xs">
          {m.scheduled_date ? format(new Date(m.scheduled_date), "EEE dd MMM") : (m.is_bye ? "—" : "Date TBC")}
        </span>
        <span className="text-muted-foreground w-12 shrink-0 text-xs">{m.scheduled_time?.slice(0, 5) || (m.is_bye ? "—" : "TBC")}</span>
        <span className={cn(
          "font-medium px-2 py-0.5 rounded",
          ((completed && winnerIsA) || liveAAhead) && "bg-green-500/20 text-green-700 dark:text-green-300",
          ((completed && winnerIsB) || liveBAhead) && "bg-rose-500/15 text-rose-700 dark:text-rose-300",
          koOut === "a" && ELIMINATED_NAME_CLASS,
        )}
        title={koOut === "a" ? "Knocked out of this division" : undefined}>
          {getMatchTeamA(m)}
        </span>
        <span className="text-muted-foreground text-xs">vs</span>
        <span className={cn(
          "font-medium px-2 py-0.5 rounded",
          ((completed && winnerIsB) || liveBAhead) && "bg-green-500/20 text-green-700 dark:text-green-300",
          ((completed && winnerIsA) || liveAAhead) && "bg-rose-500/15 text-rose-700 dark:text-rose-300",
          koOut === "b" && ELIMINATED_NAME_CLASS,
        )}
        title={koOut === "b" ? "Knocked out of this division" : undefined}>
          {getMatchTeamB(m)}
        </span>


        {gameBadges.length > 0 && (
          <div className="flex gap-1 ml-auto">
            {gameBadges.map((g, i) => (
              <Badge key={i} variant="outline" className="text-[10px] tabular-nums px-1.5">
                {g.a}-{g.b}
              </Badge>
            ))}
          </div>
        )}
        {!gameBadges.length && m.score && (
          <Badge variant="secondary" className="ml-auto text-xs">{m.score}</Badge>
        )}

        {m.court && <Badge variant="outline" className="text-[10px]">{m.court.name}</Badge>}
        {awaitingQualification && <Badge variant="outline" className="text-[10px] text-muted-foreground" title="Players are decided by earlier results; booking and results open once both are known">Awaiting qualification</Badge>}
        {awaitingQualification ? null : (<>
        {(() => {
          if (completed) return null;
          if (isLiveMatch && freshMatchIds.has(m.id)) {
            return (
              <span
                className="live-indicator text-[10px] px-2.5 py-1"
                title={offlineMatchIds.has(m.id) ? "Being scored offline — the score auto-syncs when the marker's phone reconnects" : undefined}
              >
                LIVE {m.side_a_points ?? 0}-{m.side_b_points ?? 0}
                {offlineMatchIds.has(m.id) && <span className="font-normal opacity-80"> · offline</span>}
              </span>
            );
          }
          if (isLiveMatch) {
            return (
              <Badge variant="outline" className="text-[10px] border-amber-500/60 text-amber-700 dark:text-amber-300">
                Paused {m.side_a_points ?? 0}-{m.side_b_points ?? 0}
              </Badge>
            );
          }
          return <Badge variant="secondary" className="text-[10px]">{m.status}</Badge>;
        })()}


        {(() => {
          // Round deadline repeated on every fixture card: the round header
          // scrolls away on mobile, so the date must travel with the fixture.
          // "Book by …" when this viewer can book the court, otherwise the
          // read-only "Play by …". Completed fixtures show their result instead.
          if (completed) return null;
          const nudge = playByNudge(playByForMatch(m), format(new Date(), "yyyy-MM-dd"));
          if (!nudge) return null;
          const canBook = canScheduleFixture(m, myMemberId, { canManage, centrallyScheduled: centrallyScheduled(m) }).allowed;
          const date = playByForMatch(m)!.slice(0, 10);
          const nice = format(new Date(`${date}T00:00:00`), "d MMM");
          return (
            <span
              title={nudge.label}
              className={cn(
                "inline-flex items-center gap-1 shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                nudge.tone === "late"
                  ? "border-destructive/50 bg-destructive/10 text-destructive"
                  : nudge.tone === "soon"
                    ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-primary/40 bg-primary/10 text-primary",
              )}
            >
              <CalendarClock className="h-3 w-3" />
              {canBook ? `Book by ${nice}` : `Play by ${nice}`}
            </span>
          );
        })()}

        {(() => {

          // Court/date/time for THIS fixture — generated next rounds, semis and
          // finals included. Organisers can always override; players may
          // arrange their own match.
          const perm = canScheduleFixture(m, myMemberId, { canManage: canMoveGames, centrallyScheduled: centrallyScheduled(m) });
          if (!perm.allowed) return null;
          const scheduled = fixtureScheduleState(m) === "scheduled";
          return (
            <>
              <Button
                type="button"
                variant={scheduled ? "ghost" : "default"}
                size="sm"
                className="h-6 px-2 text-[10px]"
                onClick={() => setScheduleMatch(m)}
                title={scheduled ? "Move this fixture to another court or time" : "Allocate a court, date and time to this fixture"}
              >
                <CalendarClock className="h-3 w-3 mr-1" />
                {scheduleActionShortLabel(m, { centrallyScheduled: centrallyScheduled(m) })}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0" title="More actions">
                    <MoreVertical className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="text-xs">
                  <DropdownMenuItem onClick={() => setScheduleMatch(m)}>
                    <CalendarClock className="h-3.5 w-3.5 mr-2" />
                    {scheduleActionLabel(m)}
                  </DropdownMenuItem>
                  {canManage && !completed && (m.side_a_points ?? 0) === 0 && (m.side_b_points ?? 0) === 0 && (
                    <DropdownMenuItem onClick={() => setReplaceMatch(m)}>
                      <UserCog className="h-3.5 w-3.5 mr-2" />
                      Replace a player
                    </DropdownMenuItem>
                  )}
                  {canUnscheduleFixture(m, myMemberId, { canManage }).allowed && (
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => void clearFixtureSchedule(m)}
                    >
                      <XCircle className="h-3.5 w-3.5 mr-2" />
                      Clear court &amp; time
                    </DropdownMenuItem>
                  )}

                </DropdownMenuContent>
              </DropdownMenu>
            </>
          );
        })()}

        {canMoveGames && !completed && m.scheduled_date && m.scheduled_time && (
          <SwapFixtureButton
            match={m}
            allMatches={matches}
            getMatchLabel={(x) => `${getMatchTeamA(x)} vs ${getMatchTeamB(x)}`}
            getCourtName={(x) => x.court?.name || ""}
            invalidateKeys={[["club-champ-matches", champId]]}
          />
        )}

        {canManage && !completed && (

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[10px] text-amber-600 hover:text-amber-700 hover:bg-amber-500/10"
            onClick={() => setNoShowMatch(m)}
            title="Mark this match as No Show / Injured"
          >
            <UserX className="h-3 w-3 mr-1" />
            No show
          </Button>
        )}

        {(() => {
          // "Enter Result" for a match that was played away from the live
          // marker. Same audience as marking — participants and officials.
          const perm = canEnterChampResult(m, myMemberId, { canManage: canManageResults, anyClubMember: true });
          if (!perm.allowed) return null;
          return (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-6 px-2 text-[10px]"
              onClick={() => {
                if (!isParticipant(m, myMemberId)) { setConfirmResultMatch(m); return; }
                setResultMatch(m);
              }}
              title="Capture the score of a match that has already been played"
            >
              Enter result
            </Button>
          );
        })()}

        {canManageResults && completed && !isBye && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[10px] text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={() => setResultMatch(m)}
            title="Edit the saved result without reopening live scoring"
          >
            <RotateCcw className="h-3 w-3 mr-1" />
            Edit result
          </Button>
        )}
        {canManageResults && completed && !isBye && !m.forfeit_member_id && (
          <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[10px]"
            onClick={() => setResetMatch(m)} title="Review and reset this result to mark the game again">
            <RotateCcw className="h-3 w-3 mr-1" />Reset game
          </Button>
        )}
        </>)}
      </div>
    );
  }

  /**
   * Match history for one league: every completed match — pool games,
   * quarter-finals, semi-finals and the final — in the order they were played,
   * with the score and who won. Read-only; the live fixtures list stays above.
   */
  function renderLeagueHistory(gn: number) {
    const memberIds = new Set<string>(
      entries.filter((e: any) => e.group_number === gn)
        .flatMap((e: any) => [e.club_member_id, e.partner_member_id].filter(Boolean) as string[])
    );
    const played = (matches as any[])
      .filter((m: any) => {
        if (m.is_bye || m.status !== "completed") return false;
        if (isVoidResult(m)) return false;
        if (isCrossLeague) {
          return [m.player_a_member_id, m.partner_a_member_id, m.player_b_member_id, m.partner_b_member_id]
            .filter(Boolean)
            .some((id: string) => memberIds.has(id));
        }
        return m.group_number === gn;
      });
    if (played.length === 0) return null;

    const ordered = sortMatchesChrono(played);
    const stageOf = (m: any) => {
      if (m.stage_label) return String(m.stage_label);
      if ((m.stage || "group") !== "group") return "Play-off";
      const p = resolvePoolNumber(m, gn);
      return p != null && poolCountFor(gn) > 1 ? poolName(gn, p) : "Pool match";
    };

    return (
      <CollapsibleSection
        className="space-y-2"
        defaultOpen={false}
        header={
          <>
            <Badge variant="outline" className="text-xs font-semibold">Match history</Badge>
            <span className="text-xs text-muted-foreground">
              {ordered.length} match{ordered.length === 1 ? "" : "es"} played
            </span>
          </>
        }
      >
        <div className="space-y-1">
          {ordered.map((m: any) => {
            const aWon = m.winner_member_id && m.winner_member_id === m.player_a_member_id;
            const bWon = m.winner_member_id && m.winner_member_id === m.player_b_member_id;
            const winner = aWon ? getMatchTeamA(m) : bWon ? getMatchTeamB(m) : null;
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded bg-muted/30 p-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">
                  {m.scheduled_date ? format(new Date(m.scheduled_date), "EEE dd MMM") : "—"}
                </span>
                <Badge variant="secondary" className="text-[10px]">{stageOf(m)}</Badge>
                <span className={cn("font-medium", aWon && "text-green-700 dark:text-green-300")}>
                  {getMatchTeamA(m)}
                </span>
                <span className="text-xs text-muted-foreground">vs</span>
                <span className={cn("font-medium", bWon && "text-green-700 dark:text-green-300")}>
                  {getMatchTeamB(m)}
                </span>
                {m.score && <Badge variant="outline" className="ml-auto text-xs tabular-nums">{m.score}</Badge>}
                {winner && (
                  <span className="text-xs text-muted-foreground">
                    Winner: <span className="font-medium text-foreground">{winner}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </CollapsibleSection>
    );
  }

  function renderAllGroups() {

    const summary = renderCrossLeagueSummary();
    const leagueTotals = isCrossLeague ? computeLeagueTotals() : null;
    const maxLeaguePf = leagueTotals
      ? Math.max(0, ...Array.from(leagueTotals.values()).map((t) => t.pf))
      : 0;
    // When cross-league, order groups by leading PF so the league ahead is on top.
    const orderedGroups = isCrossLeague && leagueTotals
      ? [...groupNumbers].sort((a: number, b: number) => {
          const ta = leagueTotals.get(a)!;
          const tb = leagueTotals.get(b)!;
          return (tb.pf - ta.pf) || ((tb.pf - tb.pa) - (ta.pf - ta.pa)) || (a - b);
        })
      : groupNumbers;

    // Completion detection: any non-bye group match exists AND all are completed.
    const groupPlayable = matches.filter((m: any) => (m.stage || "group") === "group" && !m.is_bye);
    const isComplete = groupPlayable.length > 0 && groupPlayable.every((m: any) => m.status === "completed");
    // Knockout championships have no meaningful "bottom" — a player is either
    // still in it or out — so the wooden spoons stay hidden. While a knockout
    // runs we show a compact "Survivors" short-list instead of the full leaders.
    const koRunning = hasKnockoutStage(matches) && !isComplete;
    const winnersTitle = isComplete ? "Winners" : "Current Positions — Leaders";
    const spoonsTitle = isComplete ? "Wooden Spoons" : "Current Positions — Bottom";
    const overallWinnerLabel = isComplete ? "Overall" : "Overall (current)";

    // Knockout-running short-list: every entrant that has actually won a knockout
    // match, grouped by league. This is intentionally a compact list, not a table.
    const koWinnerIds = koRunning ? winnerMemberIds(matches, { knockout: true }) : new Set<string>();
    const survivorsByLeague = koRunning
      ? orderedGroups
          .map((gn: number) => {
            const groupEntries = entries.filter((e: any) => e.group_number === gn);
            const winners = winnerRows(groupEntries, koWinnerIds);
            return { gn, winners };
          })
          .filter((g) => g.winners.length > 0)
      : [];

    const survivorsCard = koRunning && survivorsByLeague.length > 0 ? (
      <CollapsibleCard key="survivors" defaultOpen={false} className="border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-500/5"
        title={
          <span className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-600" />
            Survivors winning their games
          </span>
        }
      >
        <div className="space-y-2 text-sm">
          {survivorsByLeague.map(({ gn, winners }) => (
            <div key={gn} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-medium text-foreground whitespace-nowrap">{getGroupLabel(labelChamp, gn)}</span>
              <span className="text-muted-foreground">—</span>
              <span className="text-foreground">
                {winners
                  .map((e: any) => (isDoubles ? getTeamName(e.club_members, e.partner) : getPlayerName(e.club_members)))
                  .join(", ")}
              </span>
            </div>
          ))}
        </div>
      </CollapsibleCard>
    ) : null;

    // Expand each league into (gn, poolNumber|null) rows so Swiss multi-pool
    // leagues show one winner/loser per pool.
    type Slice = { gn: number; poolNumber: number | null };
    const slices: Slice[] = groupNumbers.flatMap((gn: number) => {
      const pc = poolCountFor(gn);
      if (pc <= 1 || isCrossLeague) return [{ gn, poolNumber: null }];
      return Array.from({ length: pc }).map((_, i) => ({ gn, poolNumber: i + 1 }));
    });
    const sliceLabel = (s: Slice) =>
      s.poolNumber == null
        ? getGroupLabel(labelChamp, s.gn)
        : `${getGroupLabel(labelChamp, s.gn)} · ${poolName(s.gn, s.poolNumber)}`;

    // Winners table — top of each league/pool plus the overall tournament winner.
    const leagueWinners = slices
      .map((sl) => {
        const s = getGroupStandings(sl.gn, sl.poolNumber);
        const w = s.find((r: any) => (r.played || 0) > 0) || s[0] || null;
        return { slice: sl, winner: w };
      })
      .filter((w) => w.winner);

    const overallRows = groupNumbers
      .flatMap((gn: number) =>
        getGroupStandings(gn).map((s: any) => ({ ...s, _groupNumber: gn }))
      )
      .sort((a: any, b: any) => tournamentFormat.rankStandings(a, b));
    const overallPool = overallRows;
    const overallWinner =
      overallPool.find((s: any) => (s.played || 0) > 0) || overallPool[0] || null;
    // A completed final/play-off final is authoritative for the overall
    // winner — pool standings must never override who won the final.
    // Placement play-offs (3rd/4th … 11th/12th) share stage "playoff_final",
    // so only a true final or the 1st/2nd play-off decides the champion.
    const decidedFinal = (() => {
      const done = matches.filter((m: any) =>
        ["final", "playoff_final"].includes(m.stage) && m.status === "completed" && m.winner_member_id && !m.is_bye);
      const trueFinal = done.find((m: any) => m.stage === "final");
      if (trueFinal) return trueFinal;
      const isTitle = (m: any) => /1st\s*\/\s*2nd|\bpos\s*1\b/i.test(m.stage_label || "") || /#1$/.test(m.placeholder_a || "") && /#1$/.test(m.placeholder_b || "");
      const title = done.filter(isTitle);
      if (title.length === 1) return title[0];
      const placement = done.some((m: any) => /place play-off/i.test(m.stage_label || ""));
      if (placement) return null; // can't prove which one is the title match
      return done.length === 1 ? done[0] : null;
    })();
    const finalChampion = decidedFinal
      ? (decidedFinal.winner_member_id === decidedFinal.player_a_member_id ? getMatchTeamA(decidedFinal) : getMatchTeamB(decidedFinal))
      : null;

    const winnersCard = !isStructured && !koRunning && leagueWinners.length > 0 ? (
      <CollapsibleCard key="winners" defaultOpen={false} className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/5"
        title={
          <span className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-600" />
            {winnersTitle}
          </span>
        }
      >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="pb-1.5 font-medium">League</th>
                  <th className="pb-1.5 font-medium">{isDoubles ? "Team" : "Player"}</th>
                  {isBells ? (
                    <>
                      <th className="pb-1.5 font-medium text-center">PF</th>
                      <th className="pb-1.5 font-medium text-center">PA</th>
                      <th className="pb-1.5 font-medium text-center">W-L</th>
                    </>
                  ) : (
                    <>
                      <th className="pb-1.5 font-medium text-center">W-L</th>
                      {standingsColumns.map((col) => (
                        <th key={col.key} className="pb-1.5 font-medium text-center" title={col.title}>{col.label}</th>
                      ))}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {leagueWinners.map(({ slice, winner: w }) => (
                  <tr key={`${slice.gn}-${slice.poolNumber ?? "x"}-${w.club_member_id || w.id || w.name}`} className="border-b border-border/30">

                    <td className="py-1.5 font-medium">{sliceLabel(slice)}</td>
                    <td className="py-1.5">{w.name}</td>
                    {isBells ? (
                      <>
                        <td className="py-1.5 text-center font-semibold tabular-nums">{w.pointsFor}</td>
                        <td className="py-1.5 text-center tabular-nums">{w.pointsAgainst}</td>
                        <td className="py-1.5 text-center tabular-nums">{w.won}-{w.lost}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-1.5 text-center tabular-nums">{w.won}-{w.lost}</td>
                        {standingsColumns.map((col) => (
                          <td key={col.key} className={cn("py-1.5 text-center", col.cellClassName)}>{col.render(w)}</td>
                        ))}
                      </>
                    )}
                  </tr>
                ))}
                {finalChampion ? (
                  <tr className="bg-amber-500/10 font-semibold">
                    <td className="py-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Trophy className="h-3.5 w-3.5 text-amber-600" />
                        Overall
                      </span>
                    </td>
                    <td className="py-2" colSpan={99}>
                      {finalChampion}
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">(won the final{decidedFinal?.score ? ` ${decidedFinal.score}` : ""})</span>
                    </td>
                  </tr>
                ) : overallWinner && (
                  <tr className="bg-amber-500/10 font-semibold">
                    <td className="py-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Trophy className="h-3.5 w-3.5 text-amber-600" />
                        {overallWinnerLabel}
                      </span>
                    </td>
                    <td className="py-2">
                      {overallWinner.name}
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        ({getGroupLabel(labelChamp, overallWinner._groupNumber)})
                      </span>
                    </td>
                    {isBells ? (
                      <>
                        <td className="py-2 text-center tabular-nums">{overallWinner.pointsFor}</td>
                        <td className="py-2 text-center tabular-nums">{overallWinner.pointsAgainst}</td>
                        <td className="py-2 text-center tabular-nums">{overallWinner.won}-{overallWinner.lost}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 text-center tabular-nums">{overallWinner.won}-{overallWinner.lost}</td>
                        {standingsColumns.map((col) => (
                          <td key={col.key} className={cn("py-2 text-center", col.cellClassName)}>{col.render(overallWinner)}</td>
                        ))}
                      </>
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
      </CollapsibleCard>
    ) : null;

    // Wooden spoons table — bottom of each league/pool plus the overall tournament loser.
    const leagueLosers = slices
      .map((sl) => {
        const s = getGroupStandings(sl.gn, sl.poolNumber);
        const l = s.slice().reverse().find((r: any) => (r.played || 0) > 0) || s[s.length - 1] || null;
        return { slice: sl, loser: l };
      })
      .filter((l) => l.loser);
    const overallLoser =
      overallRows.slice().reverse().find((s: any) => (s.played || 0) > 0) ||
      overallRows[overallRows.length - 1] ||
      null;
    const woodenSpoonsCard = !isStructured && !koRunning && leagueLosers.length > 0 ? (
      <CollapsibleCard key="wooden-spoons" defaultOpen={false} className="border-amber-800/40 bg-amber-50/40 dark:bg-amber-900/10"
        title={
          <span className="flex items-center gap-2">
            <span className="text-amber-700 dark:text-amber-300">🥄</span>
            <span className="text-amber-800 dark:text-amber-300">{spoonsTitle}</span>
          </span>
        }
      >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="pb-1.5 font-medium">League</th>
                  <th className="pb-1.5 font-medium">{isDoubles ? "Team" : "Player"}</th>
                  {isBells ? (
                    <>
                      <th className="pb-1.5 font-medium text-center">PF</th>
                      <th className="pb-1.5 font-medium text-center">PA</th>
                      <th className="pb-1.5 font-medium text-center">W-L</th>
                    </>
                  ) : (
                    <>
                      <th className="pb-1.5 font-medium text-center">W-L</th>
                      {standingsColumns.map((col) => (
                        <th key={col.key} className="pb-1.5 font-medium text-center" title={col.title}>{col.label}</th>
                      ))}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {leagueLosers.map(({ slice, loser: l }) => (
                  <tr key={`${slice.gn}-${slice.poolNumber ?? "x"}`} className="border-b border-border/30">
                    <td className="py-1.5 font-medium">{sliceLabel(slice)}</td>
                    <td className="py-1.5">{l.name}</td>
                    {isBells ? (
                      <>
                        <td className="py-1.5 text-center font-semibold tabular-nums">{l.pointsFor}</td>
                        <td className="py-1.5 text-center tabular-nums">{l.pointsAgainst}</td>
                        <td className="py-1.5 text-center tabular-nums">{l.won}-{l.lost}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-1.5 text-center tabular-nums">{l.won}-{l.lost}</td>
                        {standingsColumns.map((col) => (
                          <td key={col.key} className={cn("py-1.5 text-center", col.cellClassName)}>{col.render(l)}</td>
                        ))}
                      </>
                    )}
                  </tr>
                ))}
                {overallLoser && (
                  <tr className="bg-amber-900/10 dark:bg-amber-900/20 font-semibold">
                    <td className="py-2">
                      <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <span>🥄</span>
                        {overallWinnerLabel}
                      </span>
                    </td>
                    <td className="py-2">
                      {overallLoser.name}
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        ({getGroupLabel(labelChamp, overallLoser._groupNumber)})
                      </span>
                    </td>
                    {isBells ? (
                      <>
                        <td className="py-2 text-center tabular-nums">{overallLoser.pointsFor}</td>
                        <td className="py-2 text-center tabular-nums">{overallLoser.pointsAgainst}</td>
                        <td className="py-2 text-center tabular-nums">{overallLoser.won}-{overallLoser.lost}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 text-center tabular-nums">{overallLoser.won}-{overallLoser.lost}</td>
                        {standingsColumns.map((col) => (
                          <td key={col.key} className={cn("py-2 text-center", col.cellClassName)}>{col.render(overallLoser)}</td>
                        ))}
                      </>
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
      </CollapsibleCard>
    ) : null;



    const multipleGroups = orderedGroups.length > 1;
    // Compact tournaments (e.g. Bells with a couple of pools) read better as
    // "all summary tables first, then the fixtures per league". Once there are
    // many leagues, interleaving each league's fixtures under its own heading
    // keeps the page navigable.
    const summaryFirst = multipleGroups && !isCrossLeague && orderedGroups.length <= 3;
    const standingsCards: JSX.Element[] = [];
    const fixtureCards: JSX.Element[] = [];
    /** Upcoming Fixtures then Results, each game once (non-tabbed layouts: between-subcategory and cross-league). */
    const splitSections = (list: any[]) => {
      const { upcoming, results } = splitFixtures(list.filter((m: any) => !isProvisionalSwissSlot(m, champ)));
      return <div className="space-y-3">
        <CollapsibleSection header={<h4 className="font-medium text-sm">Upcoming Fixtures ({upcoming.length})</h4>}>
          {upcoming.length ? <div className="space-y-1.5">{upcoming.map((m: any) => renderMatchRow(m))}</div> : <p className="text-xs text-muted-foreground italic">No games left to play.</p>}
        </CollapsibleSection>
        <CollapsibleSection header={<h4 className="font-medium text-sm">Results ({results.length})</h4>}>
          {results.length ? <div className="space-y-1.5">{results.map((m: any) => renderMatchRow(m))}</div> : <p className="text-xs text-muted-foreground italic">No results yet.</p>}
        </CollapsibleSection>
      </div>;
    };
    // Log-only download (PDF / Excel): the standings shown on screen, per pool, nothing recalculated.
    const logGroups: number[] = [];
    const buildStandingsLog = (gns: number[]): StandingsLog => ({
      tournament: String((champ as any)?.name || "Tournament"),
      asAt: format(new Date(), "d MMM yyyy, HH:mm"),
      categories: gns.map((g): LogCategory | null => {
        const pc = poolCountFor(g);
        const team = isDoublesLeague(g);
        const pools = Array.from({ length: pc }, (_, i) => i + 1).map((pn) => {
          const rows = getGroupStandings(g, pc > 1 ? pn : null) as any[];
          if (!rows.length) return null;
          const maxGames = Math.max(0, ...rows.map((r: any) => r.gamePoints?.length || 0));
          const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? v : "");
          const columns = ["#", team || rows.some((r: any) => !!r.partner_member_id) ? "Team" : "Player",
            ...(isBells ? ["GP", "W", "L", "PF", "PA", "+/-", ...Array.from({ length: maxGames }, (_, k) => `G${k + 1}`)] : ["P", "W", "L", ...standingsColumns.map((c) => c.label)])];
          return {
            title: pc > 1 ? poolName(g, pn) : "Log", columns, complete: logComplete(g, pc > 1 ? pn : null),
            rows: rows.map((r: any, idx: number) => [idx + 1, `${r.name}${isPulledOut(r) ? " (withdrawn)" : ""}`,
              ...(isBells ? [r.played ?? 0, r.won ?? 0, r.lost ?? 0, r.pointsFor ?? 0, r.pointsAgainst ?? 0, (r.pointsDiff ?? 0) > 0 ? `+${r.pointsDiff}` : r.pointsDiff ?? 0,
                  ...Array.from({ length: maxGames }, (_, k) => r.gamePoints?.[k] ?? "–")]
                : [r.played ?? 0, r.won ?? 0, r.lost ?? 0, ...standingsColumns.map((c) => text(c.render(r)))])]),
          };
        }).filter((x): x is NonNullable<typeof x> => !!x);
        if (!pools.length) return null;
        const h = rrPilotOn(g) ? rrCurrentHonours(rrPoolViewsFor(g).map((v) => v.view)) : null;
        const worth = (x: { pointsFor: number; wins: number }) => (isBells ? `${x.pointsFor} pts` : `${x.wins} won`);
        const honours = h ? [
          { label: h.final ? "Champion" : "Current champion", value: `${h.leader.name} (${worth(h.leader)})` },
          { label: h.final ? "Wooden Spooner" : "Current Wooden Spooner", value: `${h.spooner.name} (${worth(h.spooner)})` },
        ] : undefined;
        return { title: getGroupLabel(labelChamp, g), format: formatLabelFor(g), honours, pools };
      }).filter((c): c is LogCategory => !!c),
    });
    const downloadLog = async (gns: number[], kind: "pdf" | "excel") => {
      try {
        const log = buildStandingsLog(gns);
        Object.assign(log, await getPrintBranding(champ?.club_id));
        if (!log.categories.length) { toast.info("There is no log to download yet."); return; }
        await (kind === "pdf" ? downloadStandingsLogPdf(log) : downloadStandingsLogExcel(log));
      } catch (e: any) { toast.error(e?.message || "The log could not be downloaded. Please try again."); }
    };
    const logDownloadMenu = (gn: number) => (
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs"><Download className="h-3.5 w-3.5" />Download log</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => downloadLog([gn], "pdf")}>This category · PDF</DropdownMenuItem>
            <DropdownMenuItem onClick={() => downloadLog([gn], "excel")}>This category · Excel</DropdownMenuItem>
            <DropdownMenuItem onClick={() => downloadLog(logGroups.length ? logGroups : [gn], "pdf")}>All categories · PDF</DropdownMenuItem>
            <DropdownMenuItem onClick={() => downloadLog(logGroups.length ? logGroups : [gn], "excel")}>All categories · Excel</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
    const categoryViews: {
      gn: number; label: string; title: JSX.Element; leading: boolean; count: number;
      standings: JSX.Element; upcoming: JSX.Element; results: JSX.Element; upcomingCount: number; resultsCount: number;
    }[] = [];


    orderedGroups.forEach((gn: number) => {
      const mu = matchupForGroup(matchups, gn);
      if (mu) {
        // One card per matchup (e.g. Men's A vs Men's B): each subcategory's
        // table, then the shared games once. Rendered at its first group only.
        if (gn !== mu.entryGroups.find((g) => orderedGroups.includes(g))) return;
        const heading = matchupHeading(mu, (g) => getGroupLabel(labelChamp, g));
        const muMatches = sortMatchesChrono(matches.filter((m: any) =>
          (m.stage || "group") === "group" && m.group_number === mu.groupNumber));
        standingsCards.push(
          <CollapsibleCard key={`mu-${mu.groupNumber}`} defaultOpen={singleCurrentTournament}
            title={heading} titleClassName="text-lg" contentClassName="space-y-4"
          >
            <p className="text-xs text-muted-foreground">Between subcategories — these groups play each other only.</p>
            {mu.entryGroups.map((g, i) => (
              <div key={g} className="space-y-1.5">
                <h4 className="font-medium text-sm">{(mu.labels[i] || "").trim() || getGroupLabel(labelChamp, g)}</h4>
                {renderGroupStandings(g)}
              </div>
            ))}
            {muMatches.length > 0 && (
              <>
                <Separator />
                {splitSections(muMatches)}
              </>
            )}
          </CollapsibleCard>
        );
        return;
      }
      const groupMemberIds = new Set<string>(
        entries.filter((e: any) => e.group_number === gn)
          .flatMap((e: any) => [e.club_member_id, e.partner_member_id].filter(Boolean) as string[])
      );
      // Fixtures always read in the order they are played, not in the order the
      // generator happened to create them.
      const groupMatches = sortMatchesChrono(matches.filter((m: any) =>
        (m.stage || "group") === "group" && (
          isCrossLeague
            ? (groupMemberIds.has(m.player_a_member_id) || groupMemberIds.has(m.player_b_member_id) ||
               (isDoubles && (groupMemberIds.has(m.partner_a_member_id) || groupMemberIds.has(m.partner_b_member_id))))
            : m.group_number === gn
        )
      ));
      const leagueTotal = leagueTotals?.get(gn);
      const isLeading = !!leagueTotal && leagueTotal.pf > 0 && leagueTotal.pf === maxLeaguePf;

      const standingsTable = renderGroupStandings(gn);
      const historySection = renderLeagueHistory(gn);
      // Final ladder authority is explicit and available outside pilot-only views.
      // Independent pools without placement results have no global finishing order.
      const categoryRows = getGroupStandings(gn) as any[];
      const categoryGames = (matches as any[]).filter((m) => m.group_number === gn);
      const placements = computeFinalPlacements(categoryGames, gn, categoryRows.length);
      const knockout = categoryGames.filter((m) => m.stage === "ko");
      const seedOrder = categoryRows.map((r) => r.club_member_id).filter(Boolean);
      const koOrder = overallStandings(seedOrder, knockout.map((m) => ({ bracket: 1, round: m.round_number ?? 1, a: m.player_a_member_id, b: m.player_b_member_id, winner: m.winner_member_id })));
      const hybridFinal = rrFinishOn(swissStageFor(gn)?.rrFinish) && pilotSwissModels[gn] ? rrFinalRanking(pilotSwissModels[gn]) : null;
      // Display-only rollout for the completed Highveld event; preserve its pool tables and all ladder authority.
      const highveldFinal = champ.id === "3612d8cf-5e0e-496a-b6ab-b177c9127710" && gn === 1 && fixturesComplete(categoryGames)
        ? twoPoolFinalRanking([1, 2].map(pn => (getGroupStandings(gn, pn) as any[]).map(r => ({
            id: r.club_member_id, gameDiff: r.gameDiff, pointsDiff: r.pointsDiff,
          }))), categoryGames.map(m => ({ stage: m.stage, label: m.stage_label, status: m.status,
            a: m.player_a_member_id, b: m.player_b_member_id, winner: m.winner_member_id }))) : null;
      const highveldFinalPanel = highveldFinal
        ? <OverallStandingsPanel title="Final rankings" rows={highveldFinal} complete names={Object.fromEntries(categoryRows.map(r => [r.club_member_id, r.name]))} clubId={champ.club_id} canManage={false} tournamentId={champ.id} groupNumber={gn} /> : null;
      const finalRows = hybridFinal ? hybridFinal.map((r) => ({ id: r.id, place: r.place, how: r.group ? `Round-robin group ${r.group}` : "Swiss finish" }))
        : placements ? placements.map((p) => ({ id: p.player_member_id, place: p.position, how: placementSlotLabel(p.decidedBySlot) }))
        : knockout.length ? koOrder.rows : categoryRows.map((r, i) => ({ id: r.club_member_id, place: i + 1, how: "Rounds finish" }));
      const finalComplete = fixturesComplete(categoryGames) && (!swissStageFor(gn) || swissStatusByGroup.get(gn)?.state === "final") && (!knockout.length || koOrder.complete);
      const ladderPanel = canManage && !isDoublesLeague(gn) && !isCrossLeague && !mu && (!rrFinishOn(swissStageFor(gn)?.rrFinish) || hybridFinal) && (poolCountFor(gn) <= 1 || placements)
        ? <OverallStandingsPanel title={getGroupLabel(labelChamp, gn)} rows={finalRows} complete={finalComplete} names={Object.fromEntries(categoryRows.map((r) => [r.club_member_id, r.name]))} clubId={champ.club_id} canManage={canManage} tournamentId={champ.id} groupNumber={gn} /> : null;


      const titleNode = (
        <span className="flex items-center gap-2 flex-wrap">
          <span>{getGroupLabel(labelChamp, gn)}</span>
          <Badge variant="outline" className="text-[10px] font-normal">{formatLabelFor(gn)}{scoringLabelForGroup(champForScoring, gn) ? ` (${scoringLabelForGroup(champForScoring, gn)})` : ""}</Badge>
          {leagueTotal && leagueTotal.gp > 0 && (
            <>
              <Badge variant={isLeading ? "default" : "secondary"} className="text-xs tabular-nums">
                {leagueTotal.pf} pts{isLeading ? " · Leading" : ""}
              </Badge>
              <span className="text-xs text-muted-foreground font-normal">
                {leagueTotal.won}W–{leagueTotal.lost}L · {leagueTotal.pf}-{leagueTotal.pa}
              </span>
            </>
          )}
        </span>
      );

      if (!isCrossLeague) {
        // Tabbed view: standings and fixtures are shown separately, one
        // category at a time (see the Standings / Fixtures & Results tabs).
        const pc = poolCountFor(gn);
        const champAny = champ as any;
        const roundGrouped =
          champAny?.scoring_mode !== "time_capped_points" &&
          groupMatches.some((m: any) => m.round_number != null) &&
          (!!swissStageFor(gn) || String(champAny?.scheduling_mode || "") === "self" ||
            !groupMatches.some((m: any) => m.scheduled_time));
        const buckets = new Map<string, { label: string; order: number; rows: any[] }>();
        const rrDivision = arch?.builder_spec?.divisions?.find((d: any) => divisionGroup(arch.builder_spec, d) === gn);
        const rrStage = rrDivision?.stages?.find((s: any) => s.kind === "round_robin");
        const roundLabels = uitsigLadiesBRoundLabels(matches as any[], champId ?? "", gn, rrStage?.schedule?.roundDates?.length);
        for (const m of groupMatches) {
          const rn = roundGrouped ? roundLabels.get(m.id) ?? (m as any).round_number : null;
          const key = rn == null ? "all" : String(rn);
          if (!buckets.has(key)) buckets.set(key, { label: rn == null ? "" : `Round ${rn}`, order: rn ?? 0, rows: [] });
          buckets.get(key)!.rows.push(m);
        }
        const renderRows = (rows: any[]) => pc > 1 ? (
          Array.from({ length: pc }).map((_, i) => {
            const poolNumber = i + 1;
            const poolRows = rows.filter((m: any) => resolvePoolNumber(m, gn) === poolNumber);
            if (poolRows.length === 0) return null;
            return (
              <div key={poolNumber} className="space-y-1.5">
                <Badge variant="outline" className="text-xs font-semibold">{poolName(gn, poolNumber)}</Badge>
                {poolRows.map((m: any) => renderMatchRow(m))}
              </div>
            );
          })
        ) : rows.map((m: any) => renderMatchRow(m));
        const listNode = (rows: any[], empty: string, kind: "upcoming" | "results") => rows.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">{empty}</p>
        ) : (
          <div className="space-y-5">
            {Array.from(buckets.values()).sort((a, b) => a.order - b.order).map((b) => {
              const mine = b.rows.filter((m: any) => rows.includes(m));
              if (mine.length === 0) return null;
              return (
                <section key={b.label || "all"} className="space-y-1.5" aria-label={b.label || (kind === "upcoming" ? "Upcoming fixtures" : "Results")}>
                  {b.label && (
                    <div className="flex items-center justify-between border-b pb-1">
                      <h4 className="text-sm font-semibold">{b.label}</h4>
                      <span className="text-xs text-muted-foreground tabular-nums">{kind === "upcoming" ? `${mine.length} to play` : `${mine.length} of ${b.rows.length} complete`}</span>
                    </div>
                  )}
                  {renderRows(mine)}
                </section>
              );
            })}
          </div>
        );
        const split = splitFixtures(groupMatches.filter((m: any) => !isProvisionalSwissSlot(m, champ)));
        logGroups.push(gn);
        categoryViews.push({
          gn,
          label: getGroupLabel(labelChamp, gn),
          title: titleNode,
          leading: isLeading,
          count: groupMatches.length,
          standings: (
            <div className="space-y-4">
              {swissControlsFor(gn)}
              {logDownloadMenu(gn)}
              {rrPilotOn(gn) && renderRoundRobinPilot(gn) ? (
                <Tabs defaultValue="rr-progression" className="space-y-3">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="rr-progression" className="min-h-9 whitespace-normal text-xs leading-tight">Round-Robin Progression</TabsTrigger>
                    <TabsTrigger value="rr-log" className="min-h-9 whitespace-normal text-xs leading-tight">Classic Log</TabsTrigger>
                  </TabsList>
                  <TabsContent value="rr-progression">{renderRoundRobinPilot(gn)}</TabsContent>
                  <TabsContent value="rr-log">{standingsTable}</TabsContent>
                </Tabs>
              ) : (<>{standingsTable}{renderRoundRobinPilot(gn)}</>)}
              {ladderPanel}
              {highveldFinalPanel}
            </div>
          ),
          upcoming: (() => {
            const proj = projectedFixtures.filter((f) => f.group === gn);
            const base = listNode(split.upcoming, groupMatches.length ? (proj.length ? "" : "No games left to play in this category.") : (proj.length ? "" : "No fixtures for this category yet."), "upcoming");
            if (!proj.length) return base;
            const byRound = [...new Set(proj.map((f) => f.round))].sort((a, b) => a - b);
            return <div className="space-y-5">{split.upcoming.length > 0 && base}{byRound.map((rd) => (
              <section key={`proj-${rd}`} className="space-y-1.5" aria-label={`Round ${rd} confirmed pairings`} data-testid="projected-round-fixtures">
                <div className="flex items-center justify-between border-b pb-1">
                  <h4 className="text-sm font-semibold">Round {rd}</h4>
                  <span className="text-xs text-muted-foreground">Pairings set by results · {proj.filter((f) => f.round === rd).length} to play</span>
                </div>
                {proj.filter((f) => f.round === rd).map((f) => (
                  <div key={f.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2 text-sm">
                    <span className="font-medium">{f.title}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{f.date} {f.time} · {f.courtName}</span>
                  </div>
                ))}
              </section>))}</div>;
          })(),
          results: pilotSwissModels[gn] ? (
            <div className="space-y-4">
              <SwissPilotBoundary fallback={null}>
                <div data-testid="swiss-results-current-positions" className="space-y-1">
                  <p className="text-xs text-muted-foreground">Live score-based standings — not the proposed fixed-position preview.</p>
                  <SwissCurrentPositionsTable model={pilotSwissModels[gn]} />
                </div>
              </SwissPilotBoundary>
              {listNode(split.results, "No results yet.", "results")}
            </div>
          ) : listNode(split.results, "No results yet.", "results"),
          upcomingCount: split.upcoming.length + projectedFixtures.filter((f) => f.group === gn).length,
          resultsCount: split.results.length,
        });
        return;
      }

      if (multipleGroups && !isCrossLeague) {
        // One card per league: standings followed directly by that league's
        // fixtures, so "1st League games" live under "1st League".
        const pc = poolCountFor(gn);
        const fixtureBody = pc > 1 ? (
          <div className="space-y-4">
            {Array.from({ length: pc }).map((_, i) => {
              const poolNumber = i + 1;
              const poolMatches = groupMatches.filter((m: any) => resolvePoolNumber(m, gn) === poolNumber);
              return (
                <div key={poolNumber} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs font-semibold">{poolName(gn, poolNumber)}</Badge>
                    <span className="text-xs text-muted-foreground">{poolMatches.length} matches</span>
                  </div>
                  {poolMatches.length > 0
                    ? poolMatches.map((m: any) => renderMatchRow(m))
                    : <p className="text-xs text-muted-foreground italic">No fixtures scheduled in this pool yet.</p>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1.5">
            {groupMatches.map((m: any) => renderMatchRow(m))}
          </div>
        );
        if (summaryFirst) {
          // Summary tables first, fixtures for each league below them.
          standingsCards.push(
            <CollapsibleCard key={`s-${gn}`} defaultOpen={isStructured || singleCurrentTournament} className={cn(isLeading && "border-primary/40")}
              title={titleNode} titleClassName="text-lg" contentClassName="space-y-4"
            >
              {swissControlsFor(gn)}
              {standingsTable}
              {historySection}
            </CollapsibleCard>
          );
          if (groupMatches.length > 0) {
            fixtureCards.push(
              <CollapsibleCard key={`f-${gn}`} defaultOpen={singleCurrentTournament} headerClassName="pb-3"
                title={`${getGroupLabel(labelChamp, gn)} — Upcoming Fixtures & Results`}
              >
                {splitSections(groupMatches)}
              </CollapsibleCard>
            );
          }
        } else {
          standingsCards.push(
            <CollapsibleCard key={`s-${gn}`} defaultOpen={isStructured || singleCurrentTournament} className={cn(isLeading && "border-primary/40")}
              title={titleNode} titleClassName="text-lg" contentClassName="space-y-4"
            >
              {swissControlsFor(gn)}
              {standingsTable}
              {groupMatches.length > 0 && (
                <>
                  <Separator />
                  {splitSections(groupMatches)}
                </>
              )}
              {historySection}
            </CollapsibleCard>
          );
        }

      } else {

        // Single group (or cross-league): keep combined card as before
        standingsCards.push(
          <CollapsibleCard key={gn} className={cn(isLeading && "border-primary/40")} defaultOpen={isStructured || singleCurrentTournament}
            title={titleNode} titleClassName="text-lg" contentClassName="space-y-4"
          >
            {swissControlsFor(gn)}
            {standingsTable}
            {!isCrossLeague && groupMatches.length > 0 && (
              <>
                <Separator />
                {splitSections(groupMatches)}
              </>
            )}
            {historySection}
          </CollapsibleCard>
        );
      }
    });

    // Cross-league: single combined Fixtures & Results card (matches shared across leagues).
    const combinedFixtures = isCrossLeague ? (
      <CollapsibleCard key="cross-fixtures" defaultOpen={singleCurrentTournament} title="Upcoming Fixtures & Results" titleClassName="text-lg">
        {splitSections(sortMatchesChrono(matches))}
      </CollapsibleCard>
    ) : null;
    const isHandicapChamp = ((champ as any)?.handicap_mode || "none") !== "none";

    // Compose saved children only for the approved club; never change engine state.
    if (isStructured && parentProgressionEnabled(champ?.club_id)) {
      for (const parent of parentProgressionGroups(arch?.builder_spec, arch?.beta_lifecycle)) {
        const childViews = parent.groups.map((g) => categoryViews.find((c) => c.gn === g));
        const first = childViews[0];
        if (!first || childViews.some((c) => !c)) continue;
        const lanes = parentFixtureLanes(parent, matches as any[]);
        const displayFixture = (m: any): ParentFixtureDisplay => {
          const division = arch.builder_spec.divisions.find((d: any) => divisionGroup(arch.builder_spec, d) === Number(m.group_number));
          const stage = division?.stages?.find((s: any) => s.id === m.stage_key);
          const schedule = resolveFixtureSchedule(m, { stage: stageSched.get(m.stage_key), rows: champRounds as any[] });
          const deadline = m.play_by ?? schedule.playBy ?? (stage?.schedule?.rule === "play_by" ? stage.schedule.roundDates?.[(Number(m.round_number) || 1) - 1] ?? stage.schedule.deadline : null);
          return { id: m.id, round: m.round_number ?? null, stageKey: m.stage_key,
            a: getMatchTeamA(m), b: getMatchTeamB(m), score: m.score ?? null,
            status: m.status === "completed" ? "Played" : m.is_bye ? "Bye" : m.status === "in_progress" ? "In progress" : "To play",
            when: rrWhen({ date: m.scheduled_date, time: m.scheduled_time, court: m.court?.name, playBy: deadline }),
            deadline: m.scheduled_date ? deadline ?? null : null };
        };
        const parentBody = <ParentCategoryProgression parent={parent} playoffs={lanes.playoffs.map(displayFixture)} children={parent.groups.map((g) => {
          const rows = getGroupStandings(g) as any[];
          const childMatches = lanes.children.get(g) ?? [];
          const split = splitFixtures(childMatches);
          const division = arch.builder_spec.divisions.find((d: any) => divisionGroup(arch.builder_spec, d) === g);
          return { group: g, label: getGroupLabel(labelChamp, g), format: formatLabelFor(g), standings: renderStandingsTable(rows),
            matrix: division?.stages?.[0]?.kind === "round_robin" ? buildRoundRobinView({
              pointsScoring: getTournamentFormat((champForScoring as any)?.league_scoring_modes?.[String(g)] ?? (champ as any)?.scoring_mode).key === "time_capped_points",
              players: rows.map((r: any) => ({ id: r.club_member_id, name: r.name })), rankOrder: rows.map((r: any) => r.club_member_id),
              matches: childMatches.map((m: any) => {
                const mStage = division?.stages?.find((s: any) => s.id === m.stage_key);
                const mSchedule = resolveFixtureSchedule(m, { stage: stageSched.get(m.stage_key), rows: champRounds as any[] });
                const mDeadline = m.play_by ?? mSchedule.playBy ?? (mStage?.schedule?.rule === "play_by" ? mStage.schedule.roundDates?.[(Number(m.round_number) || 1) - 1] ?? mStage.schedule.deadline : null);
                return { id: m.id, round: m.round_number ?? null, a: m.player_a_member_id, b: m.player_b_member_id,
                  winner: m.winner_member_id, score: m.score, gameScores: m.game_scores, sideAPoints: m.side_a_points, sideBPoints: m.side_b_points, status: m.status, isBye: !!m.is_bye, forfeitMemberId: m.forfeit_member_id,
                  date: m.scheduled_date ?? null, time: m.scheduled_time ?? null, court: m.court?.name ?? null, playBy: mDeadline ?? null };
              }),
            }) : null,
            upcoming: split.upcoming.map(displayFixture), results: split.results.map(displayFixture) };
        })} />;
        const index = categoryViews.indexOf(first);
        const merged = { ...first, label: parent.label, title: <span>{parent.label}</span>, standings: parentBody,
          upcoming: <div className="space-y-5">{childViews.map((c) => c && <section key={c.gn}><h4 className="mb-2 font-semibold">{c.label}</h4>{c.upcoming}</section>)}</div>,
          results: <div className="space-y-5">{childViews.map((c) => c && <section key={c.gn}><h4 className="mb-2 font-semibold">{c.label}</h4>{c.results}</section>)}</div>,
          upcomingCount: childViews.reduce((n, c) => n + (c?.upcomingCount ?? 0), 0), resultsCount: childViews.reduce((n, c) => n + (c?.resultsCount ?? 0), 0) };
        for (let i = categoryViews.length - 1; i >= 0; i--) if (parent.groups.includes(categoryViews[i].gn)) categoryViews.splice(i, 1);
        categoryViews.splice(index, 0, merged);
      }
    }

    // Standings / Fixtures & Results — solid rectangular tabs, one category at a time.
    const activeCat = categoryViews.find((c) => c.gn === catGroup) ?? categoryViews[0];
    const tabBtn = (key: TournamentTab, label: string) => (
      <button
        type="button"
        role="tab"
        id={`cat-tab-${key}`}
        aria-selected={catTab === key}
        aria-controls="cat-tabpanel"
        onClick={() => setCatTab(key)}
        className={cn(
          "flex-1 px-4 py-2.5 text-sm font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          catTab === key
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-muted text-muted-foreground border-border hover:bg-accent hover:text-accent-foreground",
        )}
      >
        {label}
      </button>
    );
    const categoryViewsNode = activeCat ? (
      <Card key="category-views" className={cn("rounded-none overflow-hidden", activeCat.leading && "border-primary/40")}>
        {!embeddedChampId && pilotLayout && (
          <div className={cn("flex items-center justify-between gap-2 border-b px-3 py-2 text-sm", memberPage && "flex-wrap")}>
            <span className="font-medium">Progression &amp; Log</span>
            <Button size="sm" variant="outline" onClick={() => { try { window.localStorage.setItem("tournaments.pilotChamp", champ.id); } catch { /* ignore */ } window.location.assign("/tournaments"); }}>Upcoming &amp; past fixtures</Button>
          </div>
        )}
        {!pilotLayout && <div role="tablist" aria-label="Tournament view" className="flex">
          {tabBtn("standings", "Standings")}
          {tabBtn("upcoming", "Upcoming Fixtures")}
          {tabBtn("results", "Results")}
        </div>}
        {categoryViews.length > 1 && (
          <div className={cn("border-b bg-muted/40 px-3 py-2", pilotLayout && "riverside-category-selector")}>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 category-options" role="group" aria-label="Category">
              {categoryViews.map((c, index) => (
                <Button
                  key={c.gn}
                  variant="outline"
                  data-category-tone={index % 3}
                  type="button"
                  aria-pressed={c.gn === activeCat.gn}
                  onClick={() => setCatGroup(c.gn)}
                  className={cn(
                    "category-option h-auto rounded-none shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    c.gn === activeCat.gn
                      ? "bg-secondary text-secondary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {/* Tabs carry the category name only — the format and scoring
                      live on the heading badge below, so the tab stays short. */}
                  {c.label}
                   {catTab !== "standings" && <span className="ml-1 opacity-70 tabular-nums">({catTab === "upcoming" ? c.upcomingCount : c.resultsCount})</span>}
                </Button>
              ))}
            </div>
          </div>
        )}
        <CardContent id="cat-tabpanel" role={pilotLayout ? undefined : "tabpanel"} aria-labelledby={pilotLayout ? undefined : `cat-tab-${catTab}`} className="pt-4 space-y-4">
          <h3 className="text-lg font-semibold">
            {activeCat.title}
            {catTab !== "standings" && <span className="sr-only"> — {catTab === "upcoming" ? "Upcoming Fixtures" : "Results"}</span>}
          </h3>
          {catTab === "upcoming" && !myMemberId && !md && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200" role="status">
              {!authUser ? (
                <>You're viewing this tournament without being logged in. <a href="/auth" className="font-semibold underline">Log in</a> to book a court or enter results for your matches.</>
              ) : (
                <>Your member profile for this club hasn't loaded, so booking and result entry for your matches are hidden. Open this tournament from your club's app or menu, or log out and back in.</>
              )}
            </div>
          )}
          {catTab === "standings" && (() => {
            const st = swissStatusByGroup.get(activeCat.gn);
            if (!st) return null;
            const label = st.state === "not_started" ? "Standings — Not Started"
              : st.state === "in_progress" ? `Round ${st.round} In Progress`
              : st.state === "final" ? "Final Standings"
              : `Standings After Round ${st.round}${st.total ? ` of ${st.total}` : ""}`;
            return (
              <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
                <span className="font-medium text-muted-foreground">{label}</span>
                {st.state === "in_progress" && (
                  <>
                    <Badge variant="outline" className="text-[10px] border-primary text-primary">Provisional Standings</Badge>
                    <span className="text-xs text-muted-foreground tabular-nums">{st.done} of {st.of} results in{st.total ? ` · Round ${st.round} of ${st.total}` : ""}</span>
                  </>
                )}
              </div>
            );
          })()}
          {catTab === "standings" ? activeCat.standings : catTab === "upcoming" ? activeCat.upcoming : activeCat.results}
        </CardContent>
      </Card>
    ) : null;

    if (inlineStandings) {
      if (categoryViewsNode) return categoryViewsNode;
      const gn = orderedGroups.find((group) => group === catGroup) ?? orderedGroups[0];
      if (gn == null) return <p className="text-sm text-muted-foreground">No standings available yet.</p>;
      return <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Category">
          {orderedGroups.map((group) => <Button key={group} size="sm" variant={group === gn ? "default" : "outline"}
            className="shrink-0 rounded-none" aria-pressed={group === gn} onClick={() => setCatGroup(group)}>
            {getGroupLabel(labelChamp, group)} · {formatLabelFor(group)}
          </Button>)}
        </div>
        <h3 className="text-lg font-semibold">{getGroupLabel(labelChamp, gn)} <Badge variant="outline" className="text-[10px] font-normal align-middle">{formatLabelFor(gn)}</Badge></h3>
        {renderGroupStandings(gn)}
      </div>;
    }

    // Play-offs card — grouped by bracket_position (position-based) or a
    // single knockout list when there's only one league.
    // Structured tournaments: play-offs belong to their own category. Only the selected category's rows, and
    // never for a category whose play-offs already render in its own pool-to-play-off bracket.
    const cardMatches = !isStructured ? playoffMatches : playoffMatches.filter((m: any) => {
      if (catGroup != null && m.group_number !== catGroup) return false;
      const planned = plannedPlayoffBracket((arch?.beta_lifecycle?.format_plan ? { ...arch.beta_lifecycle.format_plan, originalStructure: arch.beta_lifecycle.format_plan.originalStructure ?? arch?.beta_lifecycle?.answers?.originalStructure } : arch?.beta_lifecycle?.answers ?? null), unitKeyOf(champ?.group_labels?.[String(m.group_number)] ?? ""), 1, null);
      return !planned.length;
    });
    const playoffCard = cardMatches.length ? (() => {
      const stageOrder = ["playoff_qf", "playoff_sf", "playoff_final", "playoff_3rd"];
      const sorted = [...cardMatches].sort((a: any, b: any) => {
        const pa = (a.bracket_position ?? 0) - (b.bracket_position ?? 0);
        if (pa !== 0) return pa;
        return stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage);
      });
      const byPos = new Map<number, any[]>();
      for (const m of sorted) {
        const key = (m as any).bracket_position ?? 0;
        if (!byPos.has(key)) byPos.set(key, []);
        byPos.get(key)!.push(m);
      }
      return (
        <Card key="playoffs" className="border-primary/40">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Trophy className="w-5 h-5 text-primary" /> Play-offs
              {playoffsComplete && <Badge variant="secondary" className="text-xs">Completed</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {Array.from(byPos.entries()).map(([pos, rows]) => {
              // bracket_position is encoded as league*1000 + position in
              // pool mode; decode it so headings read sensibly.
              const lg = pos >= 1000 ? Math.floor(pos / 1000) : null;
              const p = pos >= 1000 ? pos % 1000 : pos;
              // A lone placement final decides two final positions — name it so.
              const isPlacement = rows.length === 1 && rows[0].stage === "playoff_final" && lg != null;
              const heading = isPlacement
                ? `${getGroupLabel(labelChamp, lg!)} · ${placementSlotLabel(p).replace("play-off", "place play-off")}`
                : lg
                  ? `${getGroupLabel(labelChamp, lg)}${p > 1 ? ` · Position ${p}` : ""} bracket`
                  : `Position ${p} bracket`;
              return (
              <div key={pos} className="space-y-1.5">
                {pos > 0 && (
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {heading}
                  </div>
                )}
                {rows.map((m: any) => renderMatchRow(m))}
              </div>
              );
            })}

            {canManage && !playoffMatches.every((m: any) => m.status === "completed") && (
              <p className="text-[11px] text-muted-foreground">
                Later rounds (Final / 3rd) will be filled in automatically — click <strong>Regenerate play-offs</strong> once the semi-finals are complete to seed the next round.
              </p>
            )}
          </CardContent>
        </Card>
      );
    })() : null;

    const unitIssues = matchups.length ? validateStandingsUnits(arch?.builder_spec, entries as any[], matchups) : [];
    // While it is being played a member comes for the standings and the games; the winners go on top once it is over.
    const standingsFirst = memberPage && !isComplete;
    const moreAbout = <>
        {isStructured ? null : <TournamentProgressCard
          champId={champId!}
          canManage={canManage}
          selfScheduled={String((champ as any)?.scheduling_mode || "") === "self"}
          championScope={(champ as any)?.champion_scope || undefined}
          groupLabel={(gn) => getGroupLabel(labelChamp, gn)}
          onGeneratePlayoffs={enablePlayoffs ? () => generatePlayoffs.mutate({}) : undefined}
        />}
        {!diamondEvent && !isStructured && survivorsCard}
        {!diamondEvent && winnersCard}
        {!diamondEvent && woodenSpoonsCard}
    </>;
    return (
      <>
        {unitIssues.length > 0 && (
          <Card className="border-destructive/50"><CardContent className="py-3 text-sm space-y-1">
            <p className="font-medium text-destructive">Standings don't match the generated draw — nothing was changed:</p>
            {[...new Set(unitIssues.map((i) => i.message))].map((m) => <p key={m} className="text-xs">• {m}</p>)}
          </CardContent></Card>
        )}
        {summary}
        {renderOutcomeSummary()}
        {(summaryRows.length > 0 || rrFinalRankings.length > 0) && awardsCfg?.outcome !== "team" && <CollapsibleSummary storageKey={`sh.champ-summary-open.${champId}`} defaultOpen={playoffsStarted || rrFinalRankings.length > 0}>
            <div className="hidden md:grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.2fr)] gap-3 border-b pb-1 text-xs text-muted-foreground font-medium">
              <span>Category</span><span>Semifinals</span><span>Final</span><span>Winner</span>
            </div>
            {summaryRows.map((r) => <div key={r.category.group} className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.2fr)] gap-2 md:gap-3 border-b last:border-b-0 py-2.5 min-w-0">
              <div className="min-w-0"><span className="font-semibold text-sm break-words">{r.category.label}</span><p className="text-xs text-muted-foreground">{r.status}</p></div>
              <div className="min-w-0"><span className="md:hidden block text-[11px] text-muted-foreground">Semifinals</span>{r.semifinals.length ? r.semifinals.map(summaryMatch) : <span className="text-xs text-muted-foreground">{r.quarterfinals.length ? "Quarterfinals in progress" : r.category.firstStage === "final" ? "Not configured" : r.category.fieldReady ? "Field ready" : "Awaiting qualification"}</span>}</div>
              <div className="min-w-0"><span className="md:hidden block text-[11px] text-muted-foreground">Final</span>{r.finals.length ? r.finals.map(summaryMatch) : <span className="text-xs text-muted-foreground">Awaiting finalists</span>}</div>
              <div className="min-w-0"><span className="md:hidden block text-[11px] text-muted-foreground">Winner</span>{r.champion ? <span className="inline-flex items-start gap-1 text-xs font-bold text-primary break-words"><Trophy className="h-3.5 w-3.5 shrink-0" />{playoffResult(r.champion).winnerSide === "a" ? getMatchTeamA(r.champion) : getMatchTeamB(r.champion)}</span> : <span className="text-xs text-muted-foreground">{awardsCfg?.outcome === "none" ? "No overall winner" : "—"}</span>}</div>
            </div>)}
            {rrFinalRankings.map((r) => {
              const allGrouped = r.rows.every((x) => x.group != null);
              if (allGrouped) {
                const gs = [...new Set(r.rows.map((x) => x.group as number))];
                return <div key={`rr-${r.group}`} data-testid={`summary-rr-groups-${r.group}`} className="border-b last:border-b-0 py-2.5 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold text-sm break-words">{r.label}</span>
                    <span className="text-xs text-muted-foreground">Round robin group results</span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {gs.map((g) => { const gr = r.rows.filter((x) => x.group === g); return <div key={g} className="rounded border px-2 py-1.5 min-w-0">
                      <p className="text-[11px] text-muted-foreground">Group {g} · winner <span className="font-semibold text-primary">{gr[0]?.name}</span></p>
                      <ol className="mt-1 text-xs leading-snug">
                        {gr.map((x, i) => <li key={x.id} className={cn("flex justify-between gap-2", i === 0 && "font-bold text-primary")}><span className="truncate"><span className="text-muted-foreground tabular-nums">{i + 1}.</span> {x.name}</span><span className="text-muted-foreground tabular-nums shrink-0">{x.rrWins}W</span></li>)}
                      </ol>
                    </div>; })}
                  </div>
                </div>;
              }
              return <div key={`rr-${r.group}`} data-testid={`summary-rr-ranking-${r.group}`} className="border-b last:border-b-0 py-2.5 min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold text-sm break-words">{r.label}</span>
                <span className="text-xs text-muted-foreground">Final ranking after 5 rounds · 1st: <span className="font-semibold text-primary">{r.rows[0]?.name}</span></span>
              </div>
              <ol className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-snug">
                {r.rows.map((x) => <li key={x.id} className={cn("min-w-0", x.place === 1 && "font-bold text-primary")}><span className="text-muted-foreground tabular-nums">{x.place}.</span> {x.name}</li>)}
              </ol>
            </div>; })}
        </CollapsibleSummary>}
        {!isStructured && <TournamentNextActionBar
          champId={champId!}
          canManage={canManage}
          status={(champ as any)?.status}
          selfScheduled={String((champ as any)?.scheduling_mode || "") === "self"}
          championScope={(champ as any)?.champion_scope || undefined}
          groupLabel={(gn) => getGroupLabel(labelChamp, gn)}
          playByForRound={(round, stage) =>
            isPlayoffGame({ stage, stage_label: stage })
              ? playoffDeadline(parseMilestonesForDates((champ as any)?.milestone_play_by) as any, stage, stage)
              : deadlineForStage(
              mergeRoundDeadlines(parseRoundDeadlines((champ as any)?.round_play_by), champRounds as any[]),
              round,
              stage,
              parseMilestonesForDates((champ as any)?.milestone_play_by),
            )
          }
          mode="detail"
          onFocusFixtures={() =>
            document.getElementById("tournament-fixtures")?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        />}
        {!standingsFirst && moreAbout}
        <div id="tournament-fixtures" className="space-y-4 scroll-mt-20">
          {!diamondEvent && categoryViewsNode}
          {!diamondEvent && standingsCards}
          {!pilotLayout && fixtureCards}
          {!pilotLayout && combinedFixtures}
        </div>
        {standingsFirst && moreAbout}
        {diamondEvent && <DiamondStandings tournamentId={champId!} canManage={canManage} />}
        {isHandicapChamp && champ?.club_id && (
          <ChampLadderSuggestions
            champId={champId!}
            clubId={champ.club_id}
            isAdmin={canManage}
          />
        )}

        {!isStructured && <KnockoutCard
          champId={champId!}
          matches={matches as any[]}
          canManage={canManage}
          rounds={champRounds}
          renderMatchRow={renderMatchRow}
          groupLabel={(gn) => getGroupLabel(labelChamp, gn)}
          selfScheduled={String((champ as any)?.scheduling_mode || "") === "self"}
          playByForRound={(round, stage) =>
            isPlayoffGame({ stage, stage_label: stage })
              ? playoffDeadline(parseMilestonesForDates((champ as any)?.milestone_play_by) as any, stage, stage)
              : deadlineForStage(
              mergeRoundDeadlines(parseRoundDeadlines((champ as any)?.round_play_by), champRounds as any[]),
              round,
              stage,
              parseMilestonesForDates((champ as any)?.milestone_play_by),
            )
          }
        />}
        {playoffCard}
      </>
    );

  }

}


/** Tournament Summary card: collapsed until playoffs start; remembers a manual toggle per tournament. */
function CollapsibleSummary({ storageKey, defaultOpen, children }: { storageKey: string; defaultOpen: boolean; children: React.ReactNode }) {
  const [manual, setManual] = React.useState<boolean | null>(() => {
    try { const v = localStorage.getItem(storageKey); return v === "1" ? true : v === "0" ? false : null; } catch { return null; }
  });
  const open = manual ?? defaultOpen;
  const toggle = () => { const next = !open; setManual(next); try { localStorage.setItem(storageKey, next ? "1" : "0"); } catch { /* ignore */ } };
  const id = `${storageKey}-panel`;
  return <Card data-testid="tournament-summary" data-open={open}>
    <CardHeader className="p-0">
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-2 px-4 py-3 text-left min-h-11">
        <CardTitle className="flex flex-1 items-center gap-2 text-base"><Trophy className="h-4 w-4 text-primary" />Tournament Summary</CardTitle>
        {!open && !defaultOpen && <span className="text-xs text-muted-foreground">Playoffs not started</span>}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        <span className="sr-only">{open ? "Collapse" : "Expand"} tournament summary</span>
      </button>
    </CardHeader>
    {open && <CardContent id={id} className="px-4 pb-3 pt-0">{children}</CardContent>}
  </Card>;
}
