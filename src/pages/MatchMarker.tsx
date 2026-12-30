import { useAskFirst } from "@/components/AskFirst";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMatchDayDevice, useMdNavigate } from "@/contexts/MatchDayDevice";
import { useNavigate, useSearchParams } from "react-router-dom";
import { hasActiveMarkerSession, MARKER_CONFIG_KEY, MARKER_STATE_KEY } from "@/lib/marker-storage";
import { PageHeader } from "@/components/PageHeader";
import { useMemberFrame } from "@/lib/member-frame";
import { BackToDashboard } from "@/components/BackToDashboard";
import { MarkerSetup, type MarkerConfig } from "@/components/marker/MarkerSetup";
import { MarkerScoreboard, type GameScore } from "@/components/marker/MarkerScoreboard";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { SEO } from "@/components/SEO";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setScoringActive } from "@/lib/scoring-lock";
import { enqueueRankingDelta } from "@/lib/ranking-points";
import {
  fetchChampMarkerLock,
  isLockFresh,
  useChampMarkerHeartbeat,
  useChampMarkerLock,
} from "@/hooks/use-champ-marker-lock";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useMemberContext } from "@/contexts/MemberContext";
import { effectiveTournamentSettings, applyPlayoffSettings } from "@/lib/tournaments/effective-settings";
import { isPlayoffGame } from "@/lib/tournaments/round-plan";
import { startMarkerLoadDeadline } from "@/lib/marker/load-deadline";
import { mayAutoLinkChampFixture } from "@/lib/marker/champ-auto-link";
import { useClubBetaFeature } from "@/hooks/use-club-beta-feature";
import { loadOfflineSession, storageWritable, useOfflineScoring } from "@/lib/device-scoring/offlineScoring";
import { ScoreModeChoice, OfflineScoringBanner } from "@/components/marker/OfflineScoring";

function parseTournamentScores(row: any): Array<{ a: number; b: number }> {
  const scores: Array<{ a: number; b: number }> = [];
  let parsedCurrent: { a: number; b: number } | null = null;
  try {
    const raw = row?.game_scores;
    const parsed = typeof raw === "string" && raw.trim()
      ? JSON.parse(raw)
      : raw && typeof raw === "object"
        ? raw
        : null;
    const sets = Array.isArray(parsed?.sets) ? parsed.sets : [];
    for (const set of sets) {
      const a = Number(set?.a) || 0;
      const b = Number(set?.b) || 0;
      if (a > 0 || b > 0) scores.push({ a, b });
    }
    const current = parsed?.current;
    const currentA = Number(current?.a) || 0;
    const currentB = Number(current?.b) || 0;
    if (currentA > 0 || currentB > 0) parsedCurrent = { a: currentA, b: currentB };
  } catch {
    // Ignore old/plain score strings; current side points below are the source of truth for live scores.
  }

  const sideA = Number(row?.side_a_points) || 0;
  const sideB = Number(row?.side_b_points) || 0;
  // The dedicated live columns are the authoritative current-game score.
  // Fall back to game_scores.current only for older rows. Keeping completed
  // sets and the current rally separate prevents Resume from rebuilding 0-0.
  const current = sideA > 0 || sideB > 0 ? { a: sideA, b: sideB } : parsedCurrent;
  if (current) scores.push(current);
  return scores;
}

function serializeLiveScores(games: GameScore[], current?: { a: number; b: number }) {
  const payload: any = {
    sets: games.map((g) => ({ a: g.a, b: g.b })),
  };
  if (current && (current.a > 0 || current.b > 0)) payload.current = current;
  return JSON.stringify(payload);
}

export default function MatchMarker() {
  const [ask, askWindow] = useAskFirst();
  const [searchParams] = useSearchParams();
  const linkSource = searchParams.get("source");
  const linkMatchId = searchParams.get("matchId");
  const [config, setConfig] = useState<MarkerConfig | null>(() => {
    if (new URLSearchParams(window.location.search).has("matchId")) return null;
    try {
      const raw = localStorage.getItem(MARKER_CONFIG_KEY);
      if (!raw) return null;
      // Only auto-resume if the user actually started scoring (state was persisted).
      // A bare config without state means they only opened the screen and left —
      // don't drop them back into a phantom scoreboard.
      const hasState = hasActiveMarkerSession();
      if (!hasState) {
        try {
          localStorage.removeItem(MARKER_CONFIG_KEY);
          localStorage.removeItem(MARKER_STATE_KEY);
        } catch {}
        return null;
      }
      return JSON.parse(raw) as MarkerConfig;
    } catch {
      return null;
    }
  });
  // A tournament link that has not been turned into a scoreboard yet.
  const pendingTournamentLink = linkSource === "tournament" && !!linkMatchId && config?.sourceId !== linkMatchId;
  const md = useMatchDayDevice();
  const { user: sessionUser } = useAuth();
  const user = md ? (md.deviceUser as any) : sessionUser;
  const navigate = useMdNavigate();
  const queryClient = useQueryClient();
  const { activeMember: sessionMember } = useMemberContext();
  const activeMember = md ? null : sessionMember;
  const markerName = (activeMember as any)?.name || user?.email || "A marker";

  // ---- Tournament marker presence + hand-over ----
  const tournamentMatchId =
    config?.source === "tournament" && config.sourceId ? config.sourceId : null;
  useChampMarkerHeartbeat(tournamentMatchId, user?.id, markerName, !!tournamentMatchId);
  const {
    lock: champLock,
    fresh: champLockFresh,
    approveTakeover,
    declineTakeover,
    claim: claimChampLock,
  } = useChampMarkerLock(tournamentMatchId, user?.id, markerName);
  const [handoverOpen, setHandoverOpen] = useState(false);

  // ---- Optional "Score offline" (per-club switch; Live stays the default) ----
  const offline = useOfflineScoring((r) => {
    try {
      localStorage.removeItem(MARKER_CONFIG_KEY);
      localStorage.removeItem(MARKER_STATE_KEY);
    } catch {}
    toast.success(r.forfeit ? "Results posted" : "Results posted from this phone");
    queryClient.invalidateQueries({ queryKey: ["club-champ-matches"] });
    queryClient.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
    queryClient.invalidateQueries({ queryKey: ["my-champ-matches-dashboard"] });
    const id = offlineMatchRef.current;
    if (id) supabase.functions.invoke("reflow-freed-court", { body: { tournament_match_id: id } }).catch(() => {});
    setTimeout(() => navigate("/tournaments"), 900);
  });
  const offlineMatch = useRef<string>();
  offlineMatch.current = offline.session?.matchId;
  const offlineMatchRef = useRef<string | null>(null);
  const { data: offlineFlag, isLoading: offlineFlagLoading } = useClubBetaFeature(
    tournamentMatchId ? (config?.clubId ?? md?.clubId) : undefined,
    "tournament_device_scoring",
  );
  const offlineEligible = !!tournamentMatchId && (!md || md.kind === "tournament") && (offlineFlag === true || offlineFlagLoading) && storageWritable();
  const [scoreMode, setScoreMode] = useState<"live" | "offline" | null>(null);
  const [offlineStarting, setOfflineStarting] = useState(false);
  const [offlineChoiceError, setOfflineChoiceError] = useState<string | null>(null);
  const scoreModeRef = useRef(scoreMode);
  scoreModeRef.current = scoreMode;
  const offlinePushRef = useRef(offline.pushState);
  offlinePushRef.current = offline.pushState;

  // New match → choose again; an unsent offline session on this phone resumes.
  useEffect(() => {
    offlineMatchRef.current = tournamentMatchId;
    setOfflineChoiceError(null);
    if (tournamentMatchId && loadOfflineSession(tournamentMatchId)) {
      setScoreMode("offline");
      offline.start(tournamentMatchId, markerName).catch(() => {});
    } else {
      setScoreMode(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentMatchId]);

  const startOffline = async () => {
    if (!tournamentMatchId) return;
    setOfflineStarting(true);
    setOfflineChoiceError(null);
    try {
      await offline.start(tournamentMatchId, markerName);
      setScoreMode("offline");
    } catch (e: any) {
      const who = e?.details ? ` (${e.details})` : "";
      setOfflineChoiceError((e?.message || "Could not reserve this match.") + who);
    } finally {
      setOfflineStarting(false);
    }
  };
  const [tournamentLoadState, setTournamentLoadState] = useState<"idle" | "loading" | "error">("idle");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const takeoverRequester = champLock?.takeover_requested_by && champLock.user_id === user?.id
    ? champLock.takeover_requested_name || "Another marker"
    : null;

  useEffect(() => {
    setHandoverOpen(!!takeoverRequester);
  }, [takeoverRequester]);

  // Somebody else now holds the lock. This must NEVER silently throw an active
  // marker off the scoreboard (that is how live scoring "just went out" mid
  // game). Unless this marker explicitly handed over, we stay put, warn them,
  // and let them decide: keep marking (reclaim) or switch to the live view.
  const handedOverRef = useRef(false);
  // Once this marker submits the result it navigates away itself.
  const savingRef = useRef(false);
  const [stolenBy, setStolenBy] = useState<string | null>(null);
  // Close the scoreboard on every device once the result is submitted
  // (by this marker, another marker, or an admin).
  useEffect(() => {
    if (!tournamentMatchId) return;
    const close = () => {
      toast.info("This match is finished", { description: "The final score has been submitted. Scoring is closed." });
      navigate(`/tournament-live/${tournamentMatchId}`, { replace: true });
    };
    const ch = supabase
      .channel(`marker-status:${tournamentMatchId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "club_champs_matches", filter: `id=eq.${tournamentMatchId}` },
        (payload) => { if ((payload.new as any)?.status === "completed" && !savingRef.current) close(); })
      .subscribe();
    const poll = setInterval(async () => {
      if (savingRef.current) return;
      const { data } = await fromExt("club_champs_matches").select("status").eq("id", tournamentMatchId).maybeSingle();
      if ((data as any)?.status === "completed") close();
    }, 15000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); };
  }, [tournamentMatchId, navigate]);

  useEffect(() => {
    if (!tournamentMatchId || !champLock || !user) return;
    if (champLockFresh && champLock.user_id !== user.id) {
      if (handedOverRef.current) {
        navigate(`/tournament-live/${tournamentMatchId}`, { replace: true });
      } else {
        setStolenBy(champLock.user_name || "Another marker");
      }
    } else {
      setStolenBy(null);
    }
  }, [champLock, champLockFresh, tournamentMatchId, user, navigate]);

  const markTournamentLive = useCallback(async (matchId: string, scores: Array<{ a: number; b: number }> = []) => {
    const current = scores[scores.length - 1];
    try {
      const { error } = await fromExt("club_champs_matches")
        .update({
          status: "in_progress",
          side_a_points: current?.a ?? 0,
          side_b_points: current?.b ?? 0,
          game_scores: scores.length > 0 ? JSON.stringify({ sets: scores.slice(0, -1), current }) : null,
        } as any)
        .eq("id", matchId)
        .neq("status", "completed");
      if (error) console.warn("Could not mark tournament match live:", error);
      queryClient.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
    } catch (e) {
      console.warn("Could not mark tournament match live:", e);
    }
  }, [queryClient]);

  useEffect(() => {
    if (!searchParams.has("matchId") && !searchParams.has("bookingId")) return;
    try {
      // Same match/booking → keep this device's in-progress scoring state (server,
      // serve side, undo history). Different one → wipe it. Either way we clear the
      // stored *config* so the database is always re-read and the board resumes at
      // the real score instead of 0-0 when local state is missing or stale.
      const matchId = searchParams.get("matchId");
      const bookingId = searchParams.get("bookingId");
      const raw = localStorage.getItem(MARKER_CONFIG_KEY);
      let sameTarget = false;
      if (raw) {
        const existing = JSON.parse(raw);
        const targetId = matchId || bookingId;
        sameTarget = !!(existing?.sourceId && targetId && existing.sourceId === targetId);
      }
      localStorage.removeItem(MARKER_CONFIG_KEY);
      if (!sameTarget) localStorage.removeItem(MARKER_STATE_KEY);
    } catch {}
    setConfig(null);
  }, [searchParams]);


  useEffect(() => {
    const src = searchParams.get("source");
    const matchId = searchParams.get("matchId");
    if (src !== "tournament" || !matchId || config?.sourceId === matchId) {
      // A previous load may have been cancelled because the address changed
      // mid-load. Never leave the spinner up with nothing loading behind it.
      if (!config) setTournamentLoadState((s) => (s === "loading" ? "idle" : s));
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
      setLoadError("This is not a saved fixture. Proposed positional slots cannot be marked.");
      setTournamentLoadState("error");
      return;
    }

    let cancelled = false;
    setLoadError(null);
    setTournamentLoadState("loading");
    // Bounded for every club: a stalled read (e.g. a phone waking from sleep
    // mid sign-in refresh) must end in a Retry, never an endless spinner.
    const deadline = startMarkerLoadDeadline(() => {
      cancelled = true;
      setLoadError("Loading took too long. Check your connection and tap Retry. No score has been changed.");
      setTournamentLoadState("error");
    }, 20000);
    const loadLinkedTournamentMatch = async () => {
      setTournamentLoadState("loading");
      const { data, error } = await fromExt("club_champs_matches")
        .select(`
          id, champ_id, group_number, stage, stage_label, handicap_a, handicap_b, status, side_a_points, side_b_points, game_scores,
          player_a_member_id, player_b_member_id,
          partner_a_member_id, partner_b_member_id,
          player_a:player_a_member_id(id, name, club_member_number),
          player_b:player_b_member_id(id, name, club_member_number),
          partner_a:partner_a_member_id(id, name, club_member_number),
          partner_b:partner_b_member_id(id, name, club_member_number)
        `)
        .eq("id", matchId)
        .abortSignal(deadline.signal)
        .maybeSingle();

      if (cancelled) return;
      if (error || !data) {
        console.error("Could not load tournament match for marking", error);
        setTournamentLoadState("error");
        toast.error("Could not load the saved tournament score", {
          description: "Please retry. The marker will not start a new 0–0 game.",
        });
        return;
      }

      const row = data as any;
      // A finished match is locked: never reopen the scoreboard for it, or
      // markers think they can keep scoring after the result is in standings.
      if (row.status === "completed") {
        toast.info("This match is finished", { description: "The final score is in the standings. Scoring is closed." });
        navigate(`/tournament-live/${matchId}`, { replace: true });
        return;
      }
      // Read the parent and its scoring rules directly. The compatibility
      // `club_champs` view is security-invoker and a rules/governance policy
      // change can hide the joined row even when this match itself is visible.
      // League marking does not depend on such a compatibility join; tournament
      // resume should be equally direct and server-authoritative.
      const [{ data: tournamentData, error: tournamentError }, { data: rulesData, error: rulesError }] = await Promise.all([
        fromExt("tournaments")
          .select("id, club_id, match_type, league_match_types, league_scoring_modes, league_points_per_game, league_best_of, league_win_conditions, league_play_all_games, league_playoff_points_per_game, league_playoff_match_formats, doubles_serving_method, league_doubles_serving_methods")
          .eq("id", row.champ_id)
          .abortSignal(deadline.signal)
          .maybeSingle(),
        fromExt("tournament_rules")
          .select("tournament_id, scoring_mode, points_per_game, best_of, play_all_games, win_condition")
          .eq("tournament_id", row.champ_id)
          .abortSignal(deadline.signal)
          .maybeSingle(),
      ]);
      if (cancelled) return;
      if (tournamentError || rulesError || !tournamentData) {
        console.error("Could not load tournament scoring rules", tournamentError || rulesError);
        setTournamentLoadState("error");
        toast.error("Could not load the tournament scoring rules", {
          description: "Please retry. Your saved score has not been changed.",
        });
        return;
      }
      const champ = { ...(rulesData as any), ...(tournamentData as any) };
      const effective = effectiveTournamentSettings(champ, row.group_number);
      // Play-off game length override: this category's QF/SF/Final may play to a
      // different PAR than its pool games ("Keep same format as pools" unticked).
      if (isPlayoffGame(row)) {
        Object.assign(effective, applyPlayoffSettings(effective, champ, row.group_number));
      }
      if (effective.scoringMode === "time_capped_points") {
        navigate(`/bells-marker/${matchId}`, { replace: true });
        return;
      }

      // Marker lock gate: ownership now lives in `champ_marker_locks`, not in
      // this browser's local storage. If someone else is actively marking (fresh
      // heartbeat) and we did not arrive with an approved/forced take-over, send
      // the viewer to the read-only live scoreboard instead of a blank 0-0 board.
      if (searchParams.get("takeover") !== "1") {
        try {
          const lock = await fetchChampMarkerLock(matchId);
          if (!cancelled && lock && isLockFresh(lock) && lock.user_id !== user?.id) {
            toast.info(`${lock.user_name} is marking this match`, {
              description: "Showing the live score instead.",
            });
            navigate(`/tournament-live/${matchId}`, { replace: true });
            return;
          }
        } catch (e) {
          // Lock lookup must never block scoring.
          console.warn("Marker lock check failed", e);
        }
      }

      const ids = [
        row.player_a_member_id,
        row.player_b_member_id,
        row.partner_a_member_id,
        row.partner_b_member_id,
      ].filter(Boolean);

      const memberMap = new Map<string, any>();
      if (ids.length > 0) {
        const { data: members } = await supabase
          .from("club_members")
          .select("id, name, club_member_number")
          .in("id", ids);
        (members || []).forEach((m: any) => memberMap.set(m.id, m));

        // Players from other clubs are hidden by club privacy rules; the
        // tournament lookup returns names only for people in this tournament.
        if (ids.some((id: string) => !memberMap.has(id))) {
          const { data: names } = await rpcExt("tournament_member_names", { p_champ_id: row.champ_id });
          (names || []).forEach((m: any) => { if (!memberMap.has(m.id)) memberMap.set(m.id, m); });
        }
        const missingIds = ids.filter((id: string) => !memberMap.has(id));
        if (missingIds.length > 0) {
          const { data: visitors } = await supabase
            .from("club_visitors")
            .select("id, first_name, last_name, member_number, home_club_name")
            .in("id", missingIds);
          (visitors || []).forEach((v: any) => {
            memberMap.set(v.id, {
              id: v.id,
              name: `${v.first_name || ""} ${v.last_name || ""}`.trim(),
              club_member_number: v.member_number || "",
              club: v.home_club_name || "",
            });
          });
        }
      }

      const playerFor = (id: string | null | undefined, joined: any, fallback: string) => {
        const found = (id && memberMap.get(id)) || joined || null;
        return {
          name: found?.name || fallback,
          number: found?.club_member_number || "",
          club: found?.club || "Tournament",
          clubMemberId: id || undefined,
        };
      };

      const isDoubles = effective.isDoubles;
      const ppg = Number(effective.pointsPerGame);
      const scoringFormat: "par7" | "par11" | "par15" | "english9" =
        ppg === 15 ? "par15" : ppg === 7 ? "par7" : ppg === 9 ? "english9" : "par11";
      const rawBest = Number(effective.bestOf);
      const bestOf: MarkerConfig["bestOf"] = effective.scoringMode === "first_to_target" ? 1 : rawBest === 5 ? 5 : 3;
      const deuceRule: "win_by_2" | "sudden_death" =
        effective.winCondition === "sudden_death" ? "sudden_death" : "win_by_2";
      const nextConfig: MarkerConfig = {
        playerA: playerFor(row.player_a_member_id, row.player_a, "Player A"),
        playerB: playerFor(row.player_b_member_id, row.player_b, "Player B"),
        partnerA: isDoubles ? playerFor(row.partner_a_member_id, row.partner_a, "Partner A") : undefined,
        partnerB: isDoubles ? playerFor(row.partner_b_member_id, row.partner_b, "Partner B") : undefined,
        isDoubles,
        matchType: "club_champs",
        scoringFormat,
        bestOf,
        targetPoints: effective.scoringMode === "first_to_target" ? effective.pointsPerGame : undefined,
        playAllGames: effective.playAllGames,
        deuceRule,
        source: "tournament",
        sourceId: matchId,
        handicapA: Number(row.handicap_a) || 0,
        handicapB: Number(row.handicap_b) || 0,
        clubId: champ?.club_id || undefined,
        initialScores: parseTournamentScores(row),
        doublesServing: isDoubles
          ? {
              method: effective.doublesServingMethod,
              pairA: [playerFor(row.player_a_member_id, row.player_a, "Player A").name, playerFor(row.partner_a_member_id, row.partner_a, "Partner A").name],
              pairB: [playerFor(row.player_b_member_id, row.player_b, "Player B").name, playerFor(row.partner_b_member_id, row.partner_b, "Partner B").name],
            }
          : undefined,
      };

      if (cancelled) return;
      setConfig(nextConfig);
      setTournamentLoadState("idle");
      // Do NOT flip the tournament match to in_progress just because someone
      // opened the marker — only handleLiveScore (after a real point) should
      // set status=in_progress. Otherwise merely viewing a match strands it
      // as "LIVE 0-0" and creates a phantom resume prompt for the viewer.
      // Keep the linked-match URL intact while marking. Replacing it with the
      // bare `/match-marker` route left React Router with a stale in-memory
      // marker entry after Back → Tournaments → Resume; the second visit could
      // mount without a stable match identity until a full browser refresh.
      // A stable URL also means refresh/back-forward always re-hydrates this
      // exact match from the database instead of relying on local state alone.
    };

    void loadLinkedTournamentMatch().catch(() => {
      if (cancelled) return;
      setLoadError("The saved score could not be read. Check your connection or sign in again, then tap Retry. No score has been changed.");
      setTournamentLoadState("error");
    }).finally(() => deadline.cancel());
    return () => { cancelled = true; deadline.cancel(); };
  }, [config?.sourceId, markTournamentLive, navigate, searchParams, user?.id, loadAttempt]);

  useEffect(() => {
    if (config?.source !== "tournament" || !config.sourceId) return;

    let cancelled = false;
    const syncTournamentScoring = async () => {
      const { data } = await fromExt("club_champs_matches")
        .select("champ_id, group_number, stage, stage_label")
        .eq("id", config.sourceId)
        .maybeSingle();

      if (cancelled || !data) return;
      const row = data as any;
      const [{ data: tournamentData }, { data: rulesData }] = await Promise.all([
        fromExt("tournaments")
          .select("id, match_type, league_match_types, league_scoring_modes, league_points_per_game, league_best_of, league_win_conditions, league_play_all_games, league_playoff_points_per_game, league_playoff_match_formats, doubles_serving_method, league_doubles_serving_methods")
          .eq("id", row.champ_id)
          .maybeSingle(),
        fromExt("tournament_rules")
          .select("tournament_id, scoring_mode, points_per_game, best_of, play_all_games, win_condition")
          .eq("tournament_id", row.champ_id)
          .maybeSingle(),
      ]);
      if (cancelled || !tournamentData) return;
      const effective = effectiveTournamentSettings({ ...(rulesData as any), ...(tournamentData as any) }, row.group_number);
      // Play-off game length override (see loadLinkedTournamentMatch).
      if (isPlayoffGame(row)) {
        Object.assign(effective, applyPlayoffSettings(effective, { ...(rulesData as any), ...(tournamentData as any) }, row.group_number));
      }
      // Time-capped (Bells) divisions are always marked on the Bells marker.
      if (effective.scoringMode === "time_capped_points") {
        navigate(`/bells-marker/${config.sourceId}`, { replace: true });
        return;
      }
      const ppg = Number(effective.pointsPerGame);
      const scoringFormat: MarkerConfig["scoringFormat"] = ppg === 15 ? "par15" : ppg === 7 ? "par7" : ppg === 9 ? "english9" : "par11";
      const bestOf: MarkerConfig["bestOf"] = effective.scoringMode === "first_to_target" ? 1 : Number(effective.bestOf) === 5 ? 5 : 3;
      const targetPoints = effective.scoringMode === "first_to_target" ? effective.pointsPerGame : undefined;
      const playAllGames = effective.playAllGames;
      const deuceRule: MarkerConfig["deuceRule"] = effective.winCondition === "sudden_death" ? "sudden_death" : "win_by_2";
      // Doubles serving always follows the division's configured method.
      const wantServing = config.isDoubles && config.partnerA && config.partnerB
        ? { pairA: [config.playerA.name, config.partnerA.name] as [string, string], pairB: [config.playerB.name, config.partnerB.name] as [string, string], ...(config.doublesServing ?? {}), method: effective.doublesServingMethod }
        : config.doublesServing ?? undefined;

      if (
        config.scoringFormat !== scoringFormat ||
        config.bestOf !== bestOf ||
        config.targetPoints !== targetPoints ||
        !!config.playAllGames !== playAllGames ||
        config.deuceRule !== deuceRule ||
        (!!wantServing !== !!config.doublesServing) ||
        (config.doublesServing && (config.doublesServing.method ?? null) !== effective.doublesServingMethod)
      ) {
        setConfig({
          ...config, scoringFormat, bestOf, targetPoints, playAllGames, deuceRule,
          ...(wantServing ? { doublesServing: wantServing } : {}),
        });
      }
    };

    syncTournamentScoring();
    return () => { cancelled = true; };
  }, [config]);

  // Persist config so user can navigate away and resume
  useEffect(() => {
    try {
      if (config) localStorage.setItem(MARKER_CONFIG_KEY, JSON.stringify(config));
      else localStorage.removeItem(MARKER_CONFIG_KEY);
    } catch {}
  }, [config]);

  // Hold the PWA update poller + add a beforeunload guard while scoring.
  useEffect(() => {
    if (!config) return;
    setScoringActive(true);
    return () => setScoringActive(false);
  }, [config]);

  const startConfig = (c: MarkerConfig) => {
    try { localStorage.removeItem(MARKER_STATE_KEY); } catch {}
    setConfig(c);
    // Only flip the tournament match to in_progress if there are already
    // real scores being resumed — starting from 0-0 waits for the first
    // point (handleLiveScore) to avoid phantom LIVE indicators.
    if (c.source === "tournament" && c.sourceId) {
      const initial = ((c as any).initialScores || []) as Array<{ a: number; b: number }>;
      const hasProgress = initial.some((s) => (s?.a || 0) > 0 || (s?.b || 0) > 0);
      if (hasProgress) markTournamentLive(c.sourceId, initial);
    }
  };

  const resetMatch = () => {
    try {
      localStorage.removeItem(MARKER_CONFIG_KEY);
      localStorage.removeItem(MARKER_STATE_KEY);
    } catch {}
    setConfig(null);
  };

  // Push live score to the tournament match row so the Tournaments/Upcoming
  // page can highlight this match as LIVE and show the current running score.
  const liveThrottleRef = useRef<NodeJS.Timeout | null>(null);
  const lastLiveRef = useRef<{ a: number; b: number } | null>(null);
  const handleLiveScore = useCallback(
    (_games: GameScore[], current: { a: number; b: number }) => {
      if (config?.source !== "tournament" || !config.sourceId) return;
      if (scoreModeRef.current === "offline") { offlinePushRef.current(_games, current); return; }
      lastLiveRef.current = current;
      if (liveThrottleRef.current) return;
      liveThrottleRef.current = setTimeout(async () => {
        liveThrottleRef.current = null;
        const c = lastLiveRef.current;
        if (!c || !config.sourceId) return;
        try {
          await fromExt("club_champs_matches")
            .update({
              status: "in_progress",
              side_a_points: c.a,
              side_b_points: c.b,
              game_scores: serializeLiveScores(_games, c),
            } as any)
            .eq("id", config.sourceId);
          queryClient.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
        } catch (e) {
          console.warn("Live score push failed:", e);
        }
      }, 400);
    },
    [config, queryClient],
  );

  const handleTournamentProgress = useCallback(
    async (games: GameScore[]) => {
      if (config?.source !== "tournament" || !config.sourceId) return;
      if (scoreModeRef.current === "offline") { offlinePushRef.current(games, { a: 0, b: 0 }); return; }
      try {
        await fromExt("club_champs_matches")
          .update({
            status: "in_progress",
            side_a_points: 0,
            side_b_points: 0,
            game_scores: serializeLiveScores(games),
          } as any)
          .eq("id", config.sourceId);
        queryClient.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
      } catch (e) {
        console.warn("Live tournament progress push failed:", e);
      }
    },
    [config, queryClient],
  );

  useEffect(() => () => {
    if (liveThrottleRef.current) clearTimeout(liveThrottleRef.current);
  }, []);

  const handleScratch = async () => {
    if (offline.active) await offline.release();
    // If this was a tournament match, roll the club_champs_matches row back
    // to a pending/scheduled state and clear any recorded score so it appears
    // in the "to be marked" list and standings recompute correctly.
    if (config?.source === "tournament" && config.sourceId) {
      try {
        await fromExt("club_champs_matches")
          .update({
            score: null,
            game_scores: null,
            winner_member_id: null,
            side_a_points: null,
            side_b_points: null,
            forfeit_member_id: null,
            status: "scheduled",
          } as any)
          .eq("id", config.sourceId);
        queryClient.invalidateQueries({ queryKey: ["club-champ-matches"] });
        queryClient.invalidateQueries({ queryKey: ["my-champ-matches-dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["my-champ-matches-events"] });
        queryClient.invalidateQueries({ queryKey: ["club-champs-all-entries"] });
      } catch (e) {
        console.warn("Could not reset tournament match on scratch:", e);
      }
    }
    resetMatch();
  };

  type MatchResult = {
    games: GameScore[];
    winnerId: "a" | "b";
    durationSeconds: number;
    forfeit?: { absentSide: "a" | "b" };
  };

  // A completed score must never be lost. If the save fails we keep the result
  // (and the persisted scoreboard state) and offer a safe retry. The row id is
  // generated once per completed match so a retry can never duplicate it.
  const pendingResultRef = useRef<MatchResult | null>(null);
  const pendingMatchIdRef = useRef<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (saving) savingRef.current = true; }, [saving]);

  const handleMatchComplete = async (result: MatchResult) => {
    if (!config || savingRef.current) return;

    // Score offline: queue the result on this phone; the server saves it once.
    if (scoreMode === "offline" && offline.active) {
      offline.complete({
        result_id: offline.session?.result?.result_id ?? crypto.randomUUID(),
        winner: result.winnerId,
        games: result.forfeit ? [] : result.games.map((g) => ({ a: g.a, b: g.b })),
        duration_s: Math.round(result.durationSeconds || 0),
        forfeit: result.forfeit ? result.forfeit.absentSide : "",
        scoring_format: config.scoringFormat,
        best_of: Number(config.bestOf) || 3,
        is_doubles: !!config.isDoubles,
      });
      toast.info("Result saved on this phone — it sends as soon as there is internet.");
      return;
    }

    const playerAMemberId = config.playerA.clubMemberId;
    const playerBMemberId = config.playerB.clubMemberId;

    if (!playerAMemberId && !playerBMemberId) {
      toast.info("Match scored! Players must be members or visitors to save results.");
      return;
    }

    if (pendingResultRef.current !== result) {
      pendingResultRef.current = result;
      pendingMatchIdRef.current = crypto.randomUUID();
    }
    setSaving(true);
    savingRef.current = true;
    setSaveError(null);

    try {
      // Look up user_ids — they may be null for unregistered members
      const memberIdsToLookup = [playerAMemberId, playerBMemberId].filter(Boolean) as string[];
      let memberA: { id: string; user_id: string | null } | undefined;
      let memberB: { id: string; user_id: string | null } | undefined;

      if (memberIdsToLookup.length > 0) {
        const { data: members } = await supabase
          .from("club_members")
          .select("id, user_id")
          .in("id", memberIdsToLookup);
        memberA = members?.find((m) => m.id === playerAMemberId);
        memberB = members?.find((m) => m.id === playerBMemberId);
      }

      // Only use member IDs that were found in club_members (not visitors)
      const validAMemberId = memberA ? playerAMemberId : null;
      const validBMemberId = memberB ? playerBMemberId : null;
      const winnerMemberId = result.winnerId === "a" ? validAMemberId : validBMemberId;

      const isForfeit = !!result.forfeit;
      const absentLabel = isForfeit ? (result.forfeit!.absentSide === "a" ? "A" : "B") : null;
      const gameScoresJson = isForfeit ? null : JSON.stringify({
        sets: result.games.map((g) => ({ a: g.a, b: g.b })),
      });

      const scoreStr = isForfeit
        ? `No show (${absentLabel} w/o)`
        : result.games.map((g) => `${g.a}-${g.b}`).join(", ");

      // Use member IDs as primary — user_ids are optional (may be null for unlinked members)
      // Auto-confirm friendly matches and matches where opponent has no user account
      const isFriendly = config.matchType === "friendly";
      const opponentHasAccount = result.winnerId === "a" ? !!memberB?.user_id : !!memberA?.user_id;
      const autoConfirm = isFriendly || !opponentHasAccount || isForfeit;

      // Build notes with player names (especially important for visitors not in club_members)
      const noteParts = [
        isForfeit
          ? `Marked via live scorer. Forfeit (No show / Injured).`
          : `Marked via live scorer. Format: ${config.scoringFormat}, Best of ${config.bestOf}${config.isDoubles ? ', Doubles' : ''}`,
      ];
      if (!memberA) noteParts.push(`Player 1: ${config.playerA.name} (${config.playerA.club})`);
      if (!memberB) noteParts.push(`Player 2: ${config.playerB.name} (${config.playerB.club})`);
      if (config.source !== 'manual') noteParts.push(`Source: ${config.source} ${config.sourceId || ''}`);

      // Guard against the same finished match being saved again (repeat taps,
      // restored scoreboard after reload). Same players + same score within
      // 6 hours on this device is treated as already saved.
      const fingerprint = [validAMemberId, validBMemberId, scoreStr].join("|");
      const LAST_SAVED_KEY = "sh.marker.lastSaved";
      try {
        const last = JSON.parse(localStorage.getItem(LAST_SAVED_KEY) || "null");
        if (last?.fp === fingerprint && Date.now() - Number(last.at) < 6 * 3600_000) {
          pendingResultRef.current = null;
          pendingMatchIdRef.current = null;
          try {
            localStorage.removeItem(MARKER_CONFIG_KEY);
            localStorage.removeItem(MARKER_STATE_KEY);
          } catch {}
          toast.info("This result was already saved.");
          return;
        }
      } catch {}

      // A game scored from a blank scorer may still be a scheduled tournament
      // fixture. If exactly one unplayed Club Champs game exists between these
      // two members in this club, post the result onto it as well.
      let tournamentMatchId: string | null =
        config.source === "tournament" ? config.sourceId ?? null : null;
      let champScoreStr = scoreStr;
      let champGameScoresJson = gameScoresJson;
      // Only games explicitly set up as Club Champs / tournament may link to a
      // fixture — friendly, ladder and league games must never complete one.
      if (!tournamentMatchId && mayAutoLinkChampFixture({
        matchType: config.matchType,
        isForfeit,
        isDoubles: !!config.isDoubles,
        playerAMemberId: validAMemberId,
        playerBMemberId: validBMemberId,
        clubId: config.clubId,
      })) {
        try {
          const pair = `and(player_a_member_id.eq.${validAMemberId},player_b_member_id.eq.${validBMemberId}),and(player_a_member_id.eq.${validBMemberId},player_b_member_id.eq.${validAMemberId})`;
          const { data: fixtures } = await fromExt("club_champs_matches")
            .select("id, player_a_member_id, status, winner_member_id, club_champs!inner(club_id)")
            .eq("club_champs.club_id", config.clubId)
            .is("winner_member_id", null)
            .is("partner_a_member_id", null)
            .not("status", "in", "(completed,cancelled,bye)")
            .or(pair);
          if (fixtures && fixtures.length === 1) {
            const fx = fixtures[0] as any;
            tournamentMatchId = fx.id;
            if (fx.player_a_member_id === validBMemberId) {
              champScoreStr = result.games.map((g) => `${g.b}-${g.a}`).join(", ");
              champGameScoresJson = JSON.stringify({ sets: result.games.map((g) => ({ a: g.b, b: g.a })) });
            }
            noteParts.push(`Source: tournament ${fx.id}`);
          }
        } catch (e) {
          console.warn("Tournament fixture lookup failed:", e);
        }
      }

      // Saved through a security-definer RPC: it authorises club members,
      // the players themselves, club admins and tournament officials, and is
      // idempotent on the client-generated id so retries never duplicate.
      const { error } = await rpcExt("save_marker_match_result", {
        _match_id: pendingMatchIdRef.current,
        _club_id: config.clubId || null,
        // When linked to a fixture listed the other way round, save in the
        // fixture's player order so the tournament row reads correctly.
        _player_a_member_id: champScoreStr !== scoreStr ? validBMemberId : validAMemberId,
        _player_b_member_id: champScoreStr !== scoreStr ? validAMemberId : validBMemberId,
        _winner_member_id: winnerMemberId,
        _score: champScoreStr,
        _game_scores: champGameScoresJson,
        _duration_s: result.durationSeconds,
        _confirmed: autoConfirm,
        _notes: noteParts.join(". "),
        _tournament_match_id: tournamentMatchId,
      });

      if (error) {
        console.error("Failed to save match:", error);
        setSaveError(error.message || "Could not save match result");
        toast.error("Could not save match result — the score is safe, tap Retry.");
        return;
      }

      pendingResultRef.current = null;
      pendingMatchIdRef.current = null;
      setSaveError(null);
      try {
        localStorage.setItem("sh.marker.lastSaved", JSON.stringify({ fp: fingerprint, at: Date.now() }));
      } catch {}

      // Match saved — clear persisted in-progress state
      try {
        localStorage.removeItem(MARKER_CONFIG_KEY);
        localStorage.removeItem(MARKER_STATE_KEY);
      } catch {}

      const isTournament = !!tournamentMatchId;
      toast.success(
        isTournament
          ? "Results posted"
          : autoConfirm
            ? "Match result saved and confirmed!"
            : "Match result saved! Awaiting player confirmation.",
      );

      // If this was a tournament match, update the club_champs_matches record too
      if (tournamentMatchId) {
        try {
          const updatePayload: any = {
            score: champScoreStr,
            game_scores: champGameScoresJson,
            winner_member_id: winnerMemberId,
            status: "completed",
          };

          if (isForfeit) {
            // Look up configured No Show points on the parent tournament
            const { data: champRow } = await fromExt("club_champs_matches")
              .select("champ_id, player_a_member_id, player_b_member_id, club_champs!inner(no_show_opponent_points, no_show_player_points)")
              .eq("id", tournamentMatchId)
              .maybeSingle();
            const opp = Number((champRow as any)?.club_champs?.no_show_opponent_points ?? 10);
            const pen = Number((champRow as any)?.club_champs?.no_show_player_points ?? 0);
            const absentSide = result.forfeit!.absentSide;
            // side_a points: if A absent → pen, else opp; side_b mirror
            updatePayload.side_a_points = absentSide === "a" ? pen : opp;
            updatePayload.side_b_points = absentSide === "b" ? pen : opp;
            updatePayload.forfeit_member_id = absentSide === "a"
              ? (champRow as any)?.player_a_member_id ?? validAMemberId
              : (champRow as any)?.player_b_member_id ?? validBMemberId;
          }

          await fromExt("club_champs_matches")
            .update(updatePayload)
            .eq("id", tournamentMatchId);
          // Refresh tournament views
          queryClient.invalidateQueries({ queryKey: ["club-champ-matches"] });
          queryClient.invalidateQueries({ queryKey: ["my-champ-matches-dashboard"] });
          queryClient.invalidateQueries({ queryKey: ["my-champ-matches-events"] });
          queryClient.invalidateQueries({ queryKey: ["club-champs-all-entries"] });
          // Fire-and-forget: shift the next queued tournament match onto this
          // freed court + time if it makes the day run tighter.
          try {
            (await import("@/integrations/supabase/client")).supabase.functions.invoke(
              "reflow-freed-court",
              { body: { tournament_match_id: tournamentMatchId } },
            ).catch(() => {});
          } catch { /* ignore */ }
        } catch (e) {
          console.warn("Could not update tournament match:", e);
        }

        // Ranking points: enqueue if parent tournament has affects_ranking_points enabled.
        // Skip on forfeit — no games were actually played.
        if (!isForfeit) {
          try {
            if (winnerMemberId && validAMemberId && validBMemberId && config.clubId) {
              const { data: champRow } = await fromExt("club_champs_matches")
                .select("champ_id, club_champs!inner(affects_ranking_points)")
                .eq("id", tournamentMatchId)
                .maybeSingle();
              const affects = (champRow as any)?.club_champs?.affects_ranking_points;
              if (affects) {
                const loserMemberId = winnerMemberId === validAMemberId ? validBMemberId : validAMemberId;
                await enqueueRankingDelta({
                  clubId: config.clubId,
                  matchSourceType: "tournament",
                  matchSourceId: tournamentMatchId,
                  winnerMemberId,
                  loserMemberId,
                });
              }
            }
          } catch (e) {
            console.warn("Ranking-points enqueue (tournament) failed:", e);
          }
        }
      }

      if (isTournament) {
        setTimeout(() => navigate("/tournaments"), 900);
        return;
      }

      // Note: For league fixtures, marking is launched from the League Game Detail page
      // which already persists into league_match_results via its own handler.
      const otherMember = memberA?.user_id === user?.id ? memberB : memberA;
      if (otherMember?.user_id) {
        try {
          await supabase.from("notifications" as any).insert({
            user_id: otherMember.user_id,
            title: "Confirm Match Result",
            message: `A match result (${scoreStr}) has been submitted and needs your confirmation.`,
            type: "match",
            url: "/dashboard",
          });
        } catch { /* non-critical */ }
      }
    } catch (err: any) {
      console.error("Error saving match:", err);
      setSaveError(err?.message || "Could not save match result");
      toast.error("Could not save match result — the score is safe, tap Retry.");
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  const retrySave = () => {
    const pending = pendingResultRef.current;
    if (pending) handleMatchComplete(pending);
  };

  return (
    <div className="bottom-nav-safe">
      <SEO title="Match Marker | SquashHub" description="Live squash scoring and marking tool for referees" />
      <PageHeader
        title={useMemberFrame() ? "Score a Match" : "Match Marker"}
        subtitle={config ? `${config.playerA.name} vs ${config.playerB.name}` : "Set up the match to begin scoring"}
      />

      <div className="px-4 mt-3 mb-6 max-w-lg mx-auto">
        {saveError && (
          <div className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 space-y-2">
            <p className="text-sm font-semibold">The result has not been saved yet.</p>
            <p className="text-xs text-muted-foreground break-words">
              Your score is kept on this device — nothing is lost. {saveError}
            </p>
            <Button size="sm" onClick={retrySave} disabled={saving}>
              {saving ? "Saving…" : "Retry save"}
            </Button>
          </div>
        )}
        {!config && tournamentLoadState === "error" ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-medium">The saved tournament score could not be loaded.</p>
            <p className="text-xs text-muted-foreground">A new 0–0 game has not been started.</p>
            {loadError && <p className="text-xs text-muted-foreground">{loadError}</p>}
            <Button variant="outline" size="sm" onClick={() => setLoadAttempt((n) => n + 1)}>Retry</Button>
          </div>
        ) : !config && (tournamentLoadState === "loading" || pendingTournamentLink) ? (
          // While a tournament link is being opened, the manual setup screen
          // must NOT mount: its own deep-link prefill strips `matchId` from the
          // address, which cancelled this loader and left the spinner forever
          // (and a refresh then showed an empty "select players" screen).
          <div className="py-12 text-center text-sm text-muted-foreground">Loading saved tournament score…</div>
        ) : !config ? (
          <MarkerSetup onStart={startConfig} />
        ) : offlineEligible && scoreMode === null ? (
          offlineFlagLoading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
          ) : (
            <ScoreModeChoice
              onLive={() => setScoreMode("live")}
              onOffline={startOffline}
              busy={offlineStarting}
              error={offlineChoiceError}
            />
          )
        ) : (
          <>
          {scoreMode === "offline" && (
            <OfflineScoringBanner status={offline.status} attention={offline.attention} onRetry={offline.retry}
              onHandOver={async () => {
                if (!await ask({ title: "Hand over this match?", text: "All scores are sent and kept. Another phone can then open the match and carry on marking.", yes: "Hand over" })) return;
                const id = offline.session?.matchId;
                if (offlineMatch.current !== id) return; // another match opened behind the question
                await offline.release();
                toast.success("Match handed over", { description: "Another phone can now open this match and carry on." });
                if (id) navigate(`/tournament-live/${id}`, { replace: true });
              }} />
          )}
          <MarkerScoreboard
            key={config.source && config.sourceId ? `${config.source}:${config.sourceId}` : "manual-marker"}
            config={config}
            initialScores={
              config.source === "tournament"
                ? ((config as any).initialScores?.length
                  ? (config as any).initialScores
                  : ((config as any).handicapA || (config as any).handicapB)
                    ? [{ a: Number((config as any).handicapA) || 0, b: Number((config as any).handicapB) || 0 }]
                    : undefined)
                : undefined
            }
            onMatchComplete={handleMatchComplete}
            onReset={resetMatch}
            onScratch={handleScratch}
            onProgress={handleTournamentProgress}
            onLiveScore={handleLiveScore}
          />
          </>
        )}
      </div>

      <AlertDialog open={handoverOpen} onOpenChange={setHandoverOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{takeoverRequester} wants to take over marking</AlertDialogTitle>
            <AlertDialogDescription>
              Hand over and they continue from the current score — you'll switch to the live view.
              Decline and you stay in charge of the marking.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { declineTakeover(); }}>No, I keep marking</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const id = tournamentMatchId;
                handedOverRef.current = true;
                await approveTakeover();
                try {
                  localStorage.removeItem(MARKER_CONFIG_KEY);
                  localStorage.removeItem(MARKER_STATE_KEY);
                } catch {}
                toast.success("Marking handed over");
                if (id) navigate(`/tournament-live/${id}`, { replace: true });
              }}
            >
              Yes, hand over
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Someone else claimed this game while we were still marking it.
          We never leave the scoreboard on our own — the marker chooses. */}
      <AlertDialog open={!!stolenBy && scoreMode !== "offline"} onOpenChange={(o) => { if (!o) setStolenBy(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{stolenBy} has started marking this game</AlertDialogTitle>
            <AlertDialogDescription>
              You are still on the scoreboard and your score is safe. Keep marking to take the game
              back, or switch to the live view and let them carry on.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              onClick={async () => {
                await claimChampLock();
                setStolenBy(null);
                toast.success("You are marking this game");
              }}
            >
              Keep marking
            </AlertDialogAction>
            <AlertDialogCancel
              onClick={() => {
                const id = tournamentMatchId;
                handedOverRef.current = true;
                setStolenBy(null);
                if (id) navigate(`/tournament-live/${id}`, { replace: true });
              }}
            >
              Watch live instead
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {askWindow}
      <BackToDashboard />
    </div>
  );
}
