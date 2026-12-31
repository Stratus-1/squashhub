import { useEffect, useMemo, useRef, useState } from "react";
import { useMatchDayDevice, useMdNavigate } from "@/contexts/MatchDayDevice";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { useMemberFrame } from "@/lib/member-frame";
import { hydrateTournamentNames } from "@/lib/tournament-names";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";

import { SEO } from "@/components/SEO";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Bell, Plus, Minus, RotateCcw, Pause, Play, ArrowLeft, Check, Info, UserX, Hand, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BellsFormat, getTournamentFormat } from "@/lib/tournament-formats";
import { getGroupLabel } from "@/lib/tournament-formats/group-labels";
import { attachCategoryRenames } from "@/lib/tournament-formats/category-renames";
import { setScoringActive } from "@/lib/scoring-lock";
import { NoShowInjuredDialog } from "@/components/tournaments/NoShowInjuredDialog";
import { useIsSuperAdmin } from "@/hooks/use-club";
import { useMemberContext } from "@/contexts/MemberContext";
import { useAuth } from "@/contexts/AuthContext";
import { useChampMarkerHeartbeat } from "@/hooks/use-champ-marker-lock";
import { DIAMOND_TEAM_DEFAULTS, diamondMatchTeamNames, diamondPlayingMinutes, tieGames, type DiamondTeam, type DiamondWeek, type TeamLeagueConfig } from "@/lib/tournaments/team-league";
import { afterRally, methodLabel, parseServingMethod, sideWord, startDoubles, type DoublesServeState, type PairNames } from "@/lib/marker/doubles-serving";
import { DoublesServeSetup } from "@/components/marker/DoublesServeSetup";


/**
 * Bells doubles scorer.
 *
 * - Loads one club_champs_matches row whose tournament has
 *   scoring_mode = 'time_capped_points'.
 * - Picks the time cap from champ.group_durations[group_number] OR
 *   champ.match_duration_minutes.
 * - Two big point counters (Pair A / Pair B), a countdown, a "Bell" button
 *   that freezes the score and saves it as the result.
 * - Standings on ClubChampsView read side_a_points / side_b_points to
 *   rank pairs by total points scored.
 */
export default function BellsMarker() {
  const { matchId } = useParams<{ matchId: string }>();
  const md = useMatchDayDevice();
  const navigate = useMdNavigate();
  const qc = useQueryClient();
  const isSuperAdmin = useIsSuperAdmin();
  const memberCtx = useMemberContext();
  const isAdmin = md ? false : memberCtx.isAdmin;
  const activeMember = md ? null : memberCtx.activeMember;
  const canAdminEdit = isSuperAdmin || isAdmin;
  const { user: sessionUser } = useAuth();
  const user = md ? (md.deviceUser as any) : sessionUser;

  // Marker presence: keeps the LIVE chip honest — it falls away as soon as
  // whoever is running the bell leaves this screen.
  useChampMarkerHeartbeat(
    matchId || null,
    user?.id,
    (activeMember as any)?.name || user?.email || "Marker",
    !!matchId,
  );


  const memberPage = useMemberFrame();
  const { data: match, isLoading } = useQuery({
    queryKey: ["bells-match", matchId],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_matches")
        .select(
          "id, champ_id, stage_key, group_number, section_number, pool_number, status, scheduled_date, scheduled_time, side_a_points, side_b_points, score, bell_ends_at, bell_paused_seconds, handicap_a, handicap_b, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id, player_a:player_a_member_id(id,name), player_b:player_b_member_id(id,name), partner_a:partner_a_member_id(id,name), partner_b:partner_b_member_id(id,name), champ:champ_id(id, name, league_scoring_modes, match_duration_minutes, group_durations, group_break_minutes, pool_durations, default_break_minutes, rules:tournament_rules(scoring_mode, handicap_mode))",
        )
        .eq("id", matchId!)
        .single();
      if (error) throw error;
      const row = data as any;
      if (row?.champ) {
        const r = Array.isArray(row.champ.rules) ? row.champ.rules[0] : row.champ.rules;
        const per = (row.champ as any).league_scoring_modes?.[String(row.group_number)];
        // Category scoring (setup) wins over the tournament-wide fallback.
        row.champ = { ...row.champ, scoring_mode: per ?? r?.scoring_mode ?? null, handicap_mode: r?.handicap_mode ?? null };
        if (row.champ.id) row.champ = (await attachCategoryRenames([row.champ]))[0];
      }
      const [named] = await hydrateTournamentNames([row]);
      return named;
    },
    enabled: !!matchId,
  });

  const { data: allMatches = [] } = useQuery({
    // Own cache slot: this partial select must not clobber the tournament page's
    // fully joined match rows. Prefix invalidations still refresh it.
    queryKey: ["club-champ-matches", match?.champ_id, "bells-marker"],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_matches")
        .select("id, status, is_bye, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id, player_a:player_a_member_id(id,name), player_b:player_b_member_id(id,name), partner_a:partner_a_member_id(id,name), partner_b:partner_b_member_id(id,name)")
        .eq("champ_id", match!.champ_id);
      if (error) throw error;
      return hydrateTournamentNames((data || []) as any[]);
    },
    enabled: !!match?.champ_id,
  });


  const champ = match?.champ;
  const format = getTournamentFormat(champ?.scoring_mode);
  const isBells = format?.key === BellsFormat.key;

  const { data: diamondEvent, isLoading: diamondTimingLoading, isError: diamondTimingError } = useQuery({
    queryKey: ["diamond-marker-timing", match?.champ_id],
    queryFn: async () => {
      const { data, error } = await fromExt("team_league_events")
        .select("config, teams, weeks").eq("tournament_id", match?.champ_id).maybeSingle();
      if (error) throw error;
      return data as { config: Partial<TeamLeagueConfig>; teams: DiamondTeam[]; weeks: DiamondWeek[] } | null;
    },
    enabled: !!match?.champ_id && String(match?.stage_key || "").startsWith("dl:"),
  });
  const diamondConfig = diamondEvent?.config;
  const diamondTeamNames = diamondEvent
    ? diamondMatchTeamNames(match?.stage_key, diamondEvent.teams || [], diamondEvent.weeks || [])
    : null;

  // Per-league time cap fallback (delegated to format strategy)
  const capMinutes = useMemo(() => {
    if (!champ) return 30;
    const index = Number(String(match?.stage_key || "").match(/^dl:.+:(\d+)$/)?.[1]);
    if (diamondConfig && Number.isInteger(index)) {
      const cfg = { ...DIAMOND_TEAM_DEFAULTS, ...diamondConfig };
      const kind = tieGames(cfg)[index]?.kind;
      if (kind) return Math.max(1, diamondPlayingMinutes(cfg, kind));
    }
    return BellsFormat.getTimeCapMinutes(champ, match?.group_number, match?.pool_number ?? match?.section_number) ?? 30;
  }, [champ, diamondConfig, match?.stage_key, match?.group_number, match?.pool_number, match?.section_number]);

  const [pointsA, setPointsA] = useState(0);
  const [pointsB, setPointsB] = useState(0);
  const [remaining, setRemaining] = useState(capMinutes * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [server, setServer] = useState<"a" | "b">("a");
  const [serveSide, setServeSide] = useState<"L" | "R">("R");
  const [handOutFlash, setHandOutFlash] = useState<"a" | "b" | null>(null);
  const [dServe, setDServe] = useState<DoublesServeState | null>(null);
  const { data: servingMethodRow = null } = useQuery({
    queryKey: ["tournament-doubles-serving", match?.champ_id, (match as any)?.group_number],
    queryFn: async () => {
      // Per-division method first (league_doubles_serving_methods), tournament-wide fallback.
      const { data, error } = await fromExt("tournaments").select("doubles_serving_method, league_doubles_serving_methods").eq("id", match!.champ_id).maybeSingle();
      if (error) throw error;
      const per = (data as any)?.league_doubles_serving_methods?.[String((match as any)?.group_number)];
      return ((per ?? (data as any)?.doubles_serving_method) ?? null) as string | null;
    },
    enabled: !!match?.champ_id && !!match?.partner_a,
  });
  const handOutTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [noShowOpen, setNoShowOpen] = useState(false);
  const tickRef = useRef<number | null>(null);
  const liveSyncRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  const liveSyncEnabledRef = useRef(false);
  // Whoever only looked must not write an old score over that of the person marking.
  const markedHereRef = useRef(false);
  const leftRef = useRef(false);
  useEffect(() => { markedHereRef.current = false; leftRef.current = false; }, [matchId]);
  const timerStateRef = useRef<{ bell_ends_at: string | null; bell_paused_seconds: number | null }>({
    bell_ends_at: null,
    bell_paused_seconds: null,
  });
  const scoreStateRef = useRef({ pointsA: 0, pointsB: 0 });
  const autoSubmittedRef = useRef(false);
  // When the bell rings the game is over: submit the result automatically
  // (idempotent server save). An admin can still unlock and resubmit.
  const autoSubmitRef = useRef<(a: number, b: number) => void>(() => {});
  autoSubmitRef.current = (a: number, b: number) => {
    if (!match || autoSubmittedRef.current || match.status === "completed") return;
    autoSubmittedRef.current = true;
    if (liveSyncRef.current) { window.clearTimeout(liveSyncRef.current); liveSyncRef.current = null; }
    liveSyncEnabledRef.current = false;
    timerStateRef.current = { bell_ends_at: null, bell_paused_seconds: 0 };
    rpcExt("save_bells_match_result", { _match_id: match.id, _side_a_points: a, _side_b_points: b })
      .then(({ error }) => {
        if (error) {
          autoSubmittedRef.current = false;
          toast.error("Bell! Could not submit automatically — tap Save result.", { description: error.message });
          return;
        }
        toast.success(`Bell! Result submitted · ${a}-${b}`);
        qc.invalidateQueries({ queryKey: ["bells-match", matchId] });
        qc.invalidateQueries({ queryKey: ["club-champ-matches", match.champ_id] });
        qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
        // Game is done — close the scoreboard automatically so the marker
        // isn't left staring at a "Resubmit" screen. Short delay lets the
        // success toast read before navigating.
        setTimeout(() => navigate("/tournaments", { replace: true }), 1800);
      });
  };

  // Initialise / hydrate from existing match (admin can re-open and adjust)
  useEffect(() => {
    if (!match || diamondTimingLoading || diamondTimingError) return;
    // Seed from saved live points if present; otherwise from the league-rank
    // handicap so the scoreboard opens at e.g. −3 / 0 instead of 0 / 0.
    const hcA = Number(match.handicap_a) || 0;
    const hcB = Number(match.handicap_b) || 0;
    const liveA = match.side_a_points;
    const liveB = match.side_b_points;
    const hasLive = (liveA != null && liveA !== 0) || (liveB != null && liveB !== 0);
    const endMs = match.bell_ends_at ? new Date(match.bell_ends_at).getTime() : null;
    const bellEndReached = endMs != null && endMs <= Date.now();
    const bellStopped = (!match.bell_ends_at && match.bell_paused_seconds === 0) || bellEndReached;
    const nextPointsA = hasLive ? (liveA ?? 0) : hcA;
    const nextPointsB = hasLive ? (liveB ?? 0) : hcB;
    setPointsA(nextPointsA);
    setPointsB(nextPointsB);
    scoreStateRef.current = { pointsA: nextPointsA, pointsB: nextPointsB };
    setFinished(match.status === "completed" || bellStopped);

    // Resume timer from persisted state so a second marker continues from
    // where the first left off (don't reset to the full cap).
    if (match.status === "completed" || bellStopped) {
      setRemaining(0);
      setRunning(false);
    } else if (endMs != null) {
      const r = Math.max(0, Math.round((endMs - Date.now()) / 1000));
      setRemaining(r);
      setRunning(r > 0);
    } else if (typeof match.bell_paused_seconds === "number" && match.bell_paused_seconds > 0) {
      setRemaining(match.bell_paused_seconds);
      setRunning(false);
    } else {
      setRemaining(capMinutes * 60);
      setRunning(false);
    }
    timerStateRef.current = {
      bell_ends_at: bellEndReached ? null : (match.bell_ends_at ?? null),
      bell_paused_seconds: bellEndReached ? 0 : (typeof match.bell_paused_seconds === "number" ? match.bell_paused_seconds : null),
    };
    liveSyncEnabledRef.current = match.status === "in_progress" && !bellStopped;
    if (bellEndReached && match.status === "in_progress" && hasLive) {
      // Bell already rang during a scored, live match while nobody was on
      // this screen: submit the recorded score. Never finalise a match that
      // was not started or never scored — the marker must submit it manually.
      autoSubmitRef.current(nextPointsA, nextPointsB);
    }
    hydratedRef.current = true;
  }, [match, capMinutes, diamondTimingLoading, diamondTimingError, qc]);

  useEffect(() => {
    scoreStateRef.current = { pointsA, pointsB };
  }, [pointsA, pointsB]);


  // Hold the PWA update poller while a Bells match is live (not finished).
  useEffect(() => {
    if (finished) return;
    setScoringActive(true);
    return () => setScoringActive(false);
  }, [finished]);

  // Persist live score to DB (debounced) so spectators can follow along.
  useEffect(() => {
    if (!hydratedRef.current || !match || finished || !liveSyncEnabledRef.current) return;
    if (memberPage && !markedHereRef.current) return;
    if (liveSyncRef.current) window.clearTimeout(liveSyncRef.current);
    liveSyncRef.current = window.setTimeout(() => {
      rpcExt("sync_bells_match_state", {
        _match_id: match.id,
        _side_a_points: pointsA,
        _side_b_points: pointsB,
        _bell_ends_at: match.bell_ends_at ?? null,
        _bell_paused_seconds: match.bell_paused_seconds ?? null,
        _status: "in_progress",
        _patch_timer: false,
      })
        .then(({ error }) => {
          if (error) console.warn("Live score sync failed:", error.message);
        });
    }, 500);
    return () => {
      if (liveSyncRef.current) window.clearTimeout(liveSyncRef.current);
    };
  }, [pointsA, pointsB, match, finished, memberPage]);


  // Countdown
  useEffect(() => {
    if (!running) return;
    tickRef.current = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          // Ring the bell
          window.clearInterval(tickRef.current!);
          if (liveSyncRef.current) {
            window.clearTimeout(liveSyncRef.current);
            liveSyncRef.current = null;
          }
          liveSyncEnabledRef.current = false;
          setRunning(false);
          setFinished(true);
          timerStateRef.current = { bell_ends_at: null, bell_paused_seconds: 0 };
          if (match) {
            const latest = scoreStateRef.current;
            autoSubmitRef.current(latest.pointsA, latest.pointsB);
          }
          ringBellSound(3);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
    };
  }, [running, match, qc]);

  const mmss = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const getName = (p: any) => p?.name || "—";
  const hcA = Number(match?.handicap_a) || 0;
  const hcB = Number(match?.handicap_b) || 0;
  const hcSuffix = (h: number) => (h !== 0 ? ` · HCP ${h > 0 ? "+" : ""}${h}` : "");
  const pairAName = `${getName(match?.player_a)}${match?.partner_a ? " & " + getName(match.partner_a) : ""}${hcSuffix(hcA)}`;
  const pairBName = `${getName(match?.player_b)}${match?.partner_b ? " & " + getName(match.partner_b) : ""}${hcSuffix(hcB)}`;
  const sideAName = diamondTeamNames ? `${diamondTeamNames[0]} · ${pairAName}` : pairAName;
  const sideBName = diamondTeamNames ? `${diamondTeamNames[1]} · ${pairBName}` : pairBName;

  // Doubles: name the actual server and the side, driven by the configured serving method.
  const isDoublesMatch = !!(match?.partner_a && match?.partner_b);
  // Diamond League always plays guided doubles; older events saved without a method default to Even / Odd.
  const servingMethod = parseServingMethod(servingMethodRow) ?? (diamondTeamNames ? "even_odd" : null);
  const doublesPairs = isDoublesMatch
    ? { a: [getName(match.player_a), getName(match.partner_a)] as PairNames, b: [getName(match.player_b), getName(match.partner_b)] as PairNames }
    : null;
  // Same rule as doubles tournaments: never guess Forehand/Backhand — the marker sets positions first.
  const shownServe: DoublesServeState | null = doublesPairs && servingMethod ? dServe : null;
  const needsDoublesSetup = !!(doublesPairs && servingMethod && !dServe);
  const switchServingPair = (team: "a" | "b") => {
    setServer(team);
    setDServe((cur) => cur ? startDoubles({ method: cur.method, positions: cur.positions, servingTeam: team, scores: { a: pointsA, b: pointsB } }) : null);
  };


  // Ring the boxing-bell sound (also vibrates on mobile). Used at start of
  // play, when "Ring bell now" is pressed, and when the countdown expires.
  const ringBellSound = (times = 3) => {
    try {
      const Ctx = (window.AudioContext || (window as any).webkitAudioContext);
      const ctx = new Ctx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const ringAt = (t0: number) => {
        const partials = [
          { f: 880, g: 0.35 },
          { f: 1320, g: 0.22 },
          { f: 1760, g: 0.15 },
          { f: 2640, g: 0.08 },
        ];
        partials.forEach(({ f, g }) => {
          const o = ctx.createOscillator();
          const gn = ctx.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(f, t0);
          gn.gain.setValueAtTime(0.0001, t0);
          gn.gain.exponentialRampToValueAtTime(g, t0 + 0.01);
          gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.8);
          o.connect(gn);
          gn.connect(ctx.destination);
          o.start(t0);
          o.stop(t0 + 1.9);
        });
      };
      const t = ctx.currentTime;
      for (let i = 0; i < times; i++) ringAt(t + i * 0.6);
      setTimeout(() => ctx.close().catch(() => {}), 1000 + times * 700);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { navigator.vibrate([400, 150, 400]); } catch { /* noop */ }
      }
    } catch { /* noop */ }
  };

  // ----- Timer persistence helpers -----
  const persistTimer = (patch: { bell_ends_at?: string | null; bell_paused_seconds?: number | null; status?: string; side_a_points?: number; side_b_points?: number }) => {
    if (!match) return;
    // NOTE: use `in patch` rather than `??` so an explicit `null` actually
    // clears the field on the server (Reset / Ring bell rely on this).
    const endsAt = "bell_ends_at" in patch ? patch.bell_ends_at : (match.bell_ends_at ?? null);
    const paused = "bell_paused_seconds" in patch ? patch.bell_paused_seconds : null;
    timerStateRef.current = {
      bell_ends_at: endsAt ?? null,
      bell_paused_seconds: typeof paused === "number" ? paused : null,
    };
    rpcExt("sync_bells_match_state", {
      _match_id: match.id,
      _side_a_points: patch.side_a_points ?? pointsA,
      _side_b_points: patch.side_b_points ?? pointsB,
      _bell_ends_at: endsAt,
      _bell_paused_seconds: paused,
      _status: patch.status ?? "in_progress",
      _patch_timer: true,
    }).then(({ error }) => {
      if (error) console.warn("Timer sync failed:", error.message);
    });
  };

  const startTimer = () => {
    if (finished || remaining <= 0) return;
    const end = new Date(Date.now() + remaining * 1000).toISOString();
    liveSyncEnabledRef.current = true;
    setRunning(true);
    // Ring the bell to signal "play starts now" (single ring).
    ringBellSound(1);
    persistTimer({ bell_ends_at: end, bell_paused_seconds: null, status: "in_progress" });
  };

  const pauseTimer = () => {
    liveSyncEnabledRef.current = true;
    setRunning(false);
    persistTimer({ bell_ends_at: null, bell_paused_seconds: remaining });
  };

  const toggleStart = () => {
    markedHereRef.current = true;
    if (running) pauseTimer(); else startTimer();
  };

  const handleIncrement = (side: "a" | "b") => {
    markedHereRef.current = true;
    if (finished) return;
    liveSyncEnabledRef.current = true;
    // Auto-start timer if marker forgot to press Start
    if (!running && remaining > 0) startTimer();
    if (side === "a") {
      setPointsA((v) => {
        const next = v + 1;
        scoreStateRef.current = { ...scoreStateRef.current, pointsA: next };
        return next;
      });
    } else {
      setPointsB((v) => {
        const next = v + 1;
        scoreStateRef.current = { ...scoreStateRef.current, pointsB: next };
        return next;
      });
    }

    // Doubles with a serving method: the pure state machine decides server + side.
    if (shownServe) {
      const latest = scoreStateRef.current;
      const next = afterRally(shownServe, side, { a: latest.pointsA, b: latest.pointsB });
      setDServe(next);
      setServeSide(next.side);
      if (next.team !== server) {
        setServer(next.team);
        setHandOutFlash(side);
        if (handOutTimerRef.current) clearTimeout(handOutTimerRef.current);
        handOutTimerRef.current = setTimeout(() => setHandOutFlash(null), 3000);
      }
      return;
    }
    // Serve switching logic (same as standard match marker)
    if (side === server) {
      setServeSide((s) => (s === "R" ? "L" : "R"));
    } else {
      setServer(side);
      setServeSide("R");
      // Hand-out: receiver won the rally, serve changes hands → flash indicator
      setHandOutFlash(side);
      if (handOutTimerRef.current) clearTimeout(handOutTimerRef.current);
      handOutTimerRef.current = setTimeout(() => setHandOutFlash(null), 3000);
    }
  };

  const handleDecrement = (side: "a" | "b") => {
    markedHereRef.current = true;
    if (finished) return;
    const floorA = Number(match?.handicap_a) || 0;
    const floorB = Number(match?.handicap_b) || 0;
    if (side === "a") {
      setPointsA((v) => {
        const next = Math.max(floorA, v - 1);
        scoreStateRef.current = { ...scoreStateRef.current, pointsA: next };
        return next;
      });
    } else {
      setPointsB((v) => {
        const next = Math.max(floorB, v - 1);
        scoreStateRef.current = { ...scoreStateRef.current, pointsB: next };
        return next;
      });
    }
  };

  const ringBellNow = () => {
    liveSyncEnabledRef.current = false;
    if (liveSyncRef.current) {
      window.clearTimeout(liveSyncRef.current);
      liveSyncRef.current = null;
    }
    if (tickRef.current) window.clearInterval(tickRef.current);
    setRunning(false);
    setFinished(true);
    ringBellSound(3);
    const latest = scoreStateRef.current;
    autoSubmitRef.current(latest.pointsA, latest.pointsB);
  };


  const resetAll = () => {
    markedHereRef.current = true;
    const hcA = Number(match?.handicap_a) || 0;
    const hcB = Number(match?.handicap_b) || 0;
    liveSyncEnabledRef.current = false;
    if (liveSyncRef.current) {
      window.clearTimeout(liveSyncRef.current);
      liveSyncRef.current = null;
    }
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    setPointsA(hcA);
    setPointsB(hcB);
    scoreStateRef.current = { pointsA: hcA, pointsB: hcB };
    setRemaining(capMinutes * 60);
    setRunning(false);
    setFinished(false);
    setServer("a");
    setDServe(null);
    setServeSide("R");
    persistTimer({ bell_ends_at: null, bell_paused_seconds: null, status: "scheduled", side_a_points: hcA, side_b_points: hcB });
    qc.setQueryData(["bells-match", matchId], (old: any) => old ? ({
      ...old,
      status: "scheduled",
      side_a_points: hcA,
      side_b_points: hcB,
      bell_ends_at: null,
      bell_paused_seconds: null,
    }) : old);
    qc.invalidateQueries({ queryKey: ["club-champ-matches", match?.champ_id] });
    qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
  };

  // Leaving the marker only releases the active LIVE scorer. It must not stop
  // the Bells countdown or clear points, so another marker can take over.
  // Reset / Ring bell are the only controls that clear or finish the timer.
  const handleLeave = async (to: string | number) => {
    if (leftRef.current) return;
    leftRef.current = true;
    if (liveSyncRef.current) {
      window.clearTimeout(liveSyncRef.current);
      liveSyncRef.current = null;
    }
    if (match && match.status !== "completed" && (markedHereRef.current || !memberPage)) {
      liveSyncEnabledRef.current = false;
      const timerState = timerStateRef.current;
      const latest = scoreStateRef.current;
      try {
        const { error } = await rpcExt("sync_bells_match_state", {
          _match_id: match.id,
          _side_a_points: latest.pointsA,
          _side_b_points: latest.pointsB,
          _bell_ends_at: timerState.bell_ends_at,
          _bell_paused_seconds: timerState.bell_paused_seconds,
          _status: "scheduled",
          _patch_timer: true,
        });
        if (error) throw error;
      } catch (error: any) {
        leftRef.current = false;
        liveSyncEnabledRef.current = true;
        toast.error("Could not save the last score. Please try Back again.", { description: error?.message });
        return;
      }
    }
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    qc.invalidateQueries({ queryKey: ["club-champ-matches", match?.champ_id] });
    qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
    if (typeof to === "number") navigate(to); else navigate(to, { replace: true });
  };



  const saveResult = async () => {
    if (!match) return;
    // Cancel any pending live-score sync so it cannot overwrite status back to in_progress
    if (liveSyncRef.current) window.clearTimeout(liveSyncRef.current);
    setSaving(true);
    try {
      // Winner + score string come from the format strategy
      const winnerMemberId = BellsFormat.resolveWinnerMemberId(match, pointsA, pointsB);
      const scoreStr = BellsFormat.formatScore(pointsA, pointsB);

      const { error } = await rpcExt("save_bells_match_result", {
        _match_id: match.id,
        _side_a_points: pointsA,
        _side_b_points: pointsB,
      });
      if (error) throw error;

      // Navigate back to the tournament immediately so the scorer isn't stuck
      // staring at a disabled scoring screen while the mirror insert runs.
      qc.invalidateQueries({ queryKey: ["bells-match", matchId] });
      qc.invalidateQueries({ queryKey: ["club-champ-matches", match.champ_id] });
      qc.invalidateQueries({ queryKey: ["tournaments-all-matches"] });
      toast.success(`Result saved · ${pairAName} ${scoreStr} ${pairBName}`);
      navigate(`/tournaments`, { replace: true });

      // Best-effort: also drop a row into matches so it shows up in players'
      // history. Fire-and-forget — do not block navigation on this.
      (async () => {
        try {
          const memberIds = [
            match.player_a_member_id,
            match.player_b_member_id,
            match.partner_a_member_id,
            match.partner_b_member_id,
          ].filter(Boolean) as string[];
          const { data: members } = await supabase
            .rpc("get_bells_participant_min", { _member_ids: memberIds });
          const memberMap = new Map((members || []).map((m: any) => [m.id, m]));
          const clubIdResolved = (memberMap.values().next().value as any)?.club_id || null;
          // Same authorised, idempotent save path as the Live Match Marker.
          const { error: mirrorError } = await rpcExt("save_marker_match_result", {
            _match_id: crypto.randomUUID(),
            _club_id: clubIdResolved,
            _player_a_member_id: match.player_a_member_id,
            _player_b_member_id: match.player_b_member_id,
            _winner_member_id: winnerMemberId,
            _score: scoreStr,
            _game_scores: null,
            _duration_s: capMinutes * 60 - remaining,
            _confirmed: true,
            _notes: `${match.partner_a_member_id || match.partner_b_member_id ? "Bells doubles tournament" : "Bells tournament"}: ${champ?.name || ""} (League ${match.group_number}). ${pairAName} vs ${pairBName}. Final ${scoreStr}.`,
            _tournament_match_id: match.id,
          });
          if (mirrorError) throw mirrorError;
        } catch (e) {
          console.warn("Could not mirror to matches table:", e);
        }
      })();
    } catch (e: any) {
      toast.error(e.message || "Could not save result");
    } finally {
      setSaving(false);
    }
  };


  if (isLoading || diamondTimingLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!match) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Match not found.
      </div>
    );
  }

  if (String(match.stage_key || "").startsWith("dl:") && (diamondTimingError || !diamondConfig)) {
    return <div className="min-h-screen flex items-center justify-center p-6 text-sm text-destructive">Diamond League timing is unavailable. Please retry before starting this game.</div>;
  }

  if (!isBells) {
    // Wrong tool for this match — kick back to standard marker
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">
          This match isn't a Bells (time-capped) tournament match. Use the standard match marker instead.
        </p>
        <Button onClick={() => navigate(getTournamentFormat(champ?.scoring_mode).markerRoute(match.id))}>
          Open Match Marker
        </Button>
      </div>
    );
  }

  const Counter = ({
    label,
    value,
    onPlus,
    onMinus,
    side,
    isServer,
    serveSide,
    onBadgeClick,
  }: {
    label: string;
    value: number;
    onPlus: () => void;
    onMinus: () => void;
    side: "a" | "b";
    isServer: boolean;
    serveSide: "L" | "R";
    onBadgeClick: () => void;
  }) => (
    <div
      data-side={side}
      className={cn(
        "flex flex-col items-center justify-between rounded-2xl border p-2 sm:p-3",
        side === "a" ? "bg-primary/5 border-primary/30" : "bg-amber-500/5 border-amber-500/30",
      )}
    >
      <div className="flex items-center gap-1.5 max-w-full">
        <p className="text-xs font-medium text-center line-clamp-2">{label}</p>
        <button
          type="button"
          onClick={onBadgeClick}
          disabled={finished}
          className={cn(
            "text-xs font-bold px-1.5 py-0.5 rounded transition active:scale-95 min-w-[1.5rem]",
            isServer
              ? "bg-accent text-accent-foreground"
              : "bg-muted text-muted-foreground border border-dashed",
          )}
          aria-label={isServer ? "Toggle serve side" : "Set as server"}
          title={isServer ? "Tap to switch L/R" : "Tap to make this pair the server"}
        >
          {isServer ? serveSide : "S"}
        </button>
      </div>
      <button
        onClick={onPlus}
        disabled={finished}
        className={cn(
          "my-2 w-full rounded-xl text-5xl sm:text-6xl font-bold tabular-nums py-3 active:scale-95 transition disabled:opacity-60",
          side === "a" ? "bg-primary text-primary-foreground" : "bg-amber-500 text-white",
        )}
        aria-label={`Add point to ${label}`}
      >
        {value}
      </button>
      <div className="flex gap-2 w-full">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 h-7"
          onClick={onMinus}
          disabled={finished || value === 0}
        >
          <Minus className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1 h-7"
          onClick={onPlus}
          disabled={finished}
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );

  // Player pulled out / injured: always available. On a member's page the score comes first.
  const pulledOut = (
    <Card className={memberPage ? undefined : "border-amber-500/60 bg-amber-50/60 dark:bg-amber-950/20"}>
      <CardContent className="p-2 flex items-center justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <UserX className={cn("w-4 h-4 shrink-0 mt-0.5", !memberPage && "text-amber-600 dark:text-amber-400")} />
          <div className="min-w-0">
            <p className="text-xs font-semibold leading-tight">Player pulled out?</p>
            <p className="text-[10px] text-muted-foreground leading-tight">
              Mark no show / injured to award the forfeit points.
            </p>
          </div>
        </div>
        <Button
          onClick={() => setNoShowOpen(true)}
          size="sm"
          variant={memberPage ? "outline" : "default"}
          className={cn("gap-1 h-8 shrink-0", !memberPage && "bg-amber-600 hover:bg-amber-700 text-white")}
        >
          <UserX className="w-3.5 h-3.5" /> No show
        </Button>
      </CardContent>
    </Card>
  );

  return (
    <div className="bottom-nav-safe">
      <SEO title="Bells Marker" description="Time-capped doubles tournament scorer" noIndex />
      <PageHeader
        title="Bells Scorer"
        subtitle={`${champ?.name} · ${getGroupLabel(champ, match.group_number)} · ${capMinutes} min cap`}
        onBack={memberPage ? () => handleLeave(window.history.state?.idx > 0 ? -1 : "/tournaments") : undefined}
      />

      <div className={cn("px-3 mt-2 mb-16 max-w-2xl mx-auto space-y-2", memberPage && "member-bells")}>
        {!memberPage && <button
          onClick={() => handleLeave("/tournaments")}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to tournaments
        </button>}



        {/* How-to */}
        <details className="rounded-lg border border-primary/30 bg-card shadow-sm p-2 text-[11px] text-foreground">
          <summary className="flex gap-2 items-center cursor-pointer">
            <Info className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="font-medium">How to use the Bells scorer</span>
          </summary>
          <div className="space-y-0.5 mt-1 pl-5">
            <p><b>Start</b> — begin the {capMinutes}-minute countdown.</p>
            <p>Tap each pair's big number (or <b>+</b>) to add a point during play.</p>
            <p>Tap the <b>S</b> badge on the non-server pair to switch server, or tap the server's <b>L / R</b> badge to toggle the serve side.</p>
            <p>The <b>bell</b> rings automatically when time is up. Use <b>Ring bell now</b> to end early, then <b>Save result</b> to post the score.</p>
          </div>
        </details>



        {/* Timer */}
        <Card>
          <CardHeader className="pb-1 pt-2 px-3">
            <CardTitle className="text-xs flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" /> Bell timer
              </span>
              {finished && <Badge variant="secondary" className="text-[10px]">Bell rung</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 px-3 pb-3">
            <div
              className={cn(
                "text-center font-bold tabular-nums text-4xl sm:text-5xl",
                remaining <= 60 && !finished && "text-destructive animate-pulse",
                finished && "text-muted-foreground line-through",
              )}
            >
              {mmss(remaining)}
            </div>
            <div className="flex flex-wrap gap-2 justify-center">
              {!finished && (
                <Button
                  onClick={toggleStart}
                  variant={running ? "outline" : "default"}
                  size="sm"
                  className="gap-1 h-8"
                >
                  {running ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Start</>}
                </Button>

              )}
              {!finished && (
                <Button onClick={ringBellNow} variant={memberPage ? "outline" : "destructive"} size="sm" className="gap-1 h-8">
                  <Bell className="w-3.5 h-3.5" /> Ring bell now
                </Button>
              )}
              <Button onClick={resetAll} variant="outline" size="sm" className="gap-1 h-8">
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        {!memberPage && pulledOut}

        {/* Hand-out / serve indicator */}
        {!finished && (
          <div
            className={cn(
              "rounded-lg border px-3 py-2.5 flex items-center justify-center gap-2 transition-all",
              handOutFlash
                ? "border-amber-500 bg-amber-100 text-amber-900 shadow-[0_0_0_2px_hsl(var(--amber-500))] dark:bg-amber-500/25 dark:text-amber-100"
                : "border-border bg-muted/50 text-foreground",
            )}
          >
            {shownServe && doublesPairs ? (
              <div className="flex flex-col items-center text-center leading-tight">
                <span className={cn("font-semibold", handOutFlash && "text-base uppercase tracking-wide")}>
                  {handOutFlash ? "HAND-OUT · " : "Serving: "}
                  <span className="font-bold">{doublesPairs[shownServe.team][shownServe.server]}</span>
                  {" — serve from the "}<span className="font-bold">{sideWord(shownServe.side)}</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {(diamondTeamNames ? diamondTeamNames[shownServe.team === "a" ? 0 : 1] + " · " : "")}
                  partner {doublesPairs[shownServe.team][shownServe.server === 0 ? 1 : 0]} serves next time they win serve back · {methodLabel(shownServe.method)}
                </span>
              </div>
            ) : server === "a" ? (
              <>
                <Hand className="w-5 h-5" />
                <span className={cn("font-semibold", handOutFlash && "text-base uppercase tracking-wide")}>
                   {handOutFlash ? "HAND-OUT · serve to" : "Serving:"} <span className={cn(handOutFlash && "font-bold")}>{sideAName}</span>
                </span>
                <ArrowLeft className="w-5 h-5" />
              </>
            ) : (
              <>
                <ArrowRight className="w-5 h-5" />
                <span className={cn("font-semibold", handOutFlash && "text-base uppercase tracking-wide")}>
                   {handOutFlash ? "HAND-OUT · serve to" : "Serving:"} <span className={cn(handOutFlash && "font-bold")}>{sideBName}</span>
                </span>
                <Hand className="w-5 h-5 scale-x-[-1]" />
              </>
            )}
          </div>
        )}

        {needsDoublesSetup && doublesPairs && servingMethod ? (
          <DoublesServeSetup
            method={servingMethod}
            pairs={doublesPairs}
            resuming={pointsA + pointsB > 0}
            onStart={(r) => {
              setServer(r.servingTeam);
              setDServe(startDoubles({
                method: servingMethod,
                positions: { a: { forehand: r.forehand.a }, b: { forehand: r.forehand.b } },
                servingTeam: r.servingTeam,
                scores: { a: pointsA, b: pointsB },
              }));
            }}
          />
        ) : (
        /* Counters */
        <div className="grid grid-cols-2 gap-3">
          <Counter
             label={sideAName}
            value={pointsA}
            onPlus={() => handleIncrement("a")}
            onMinus={() => handleDecrement("a")}
            side="a"
            isServer={server === "a"}
            serveSide={serveSide}
            onBadgeClick={() => {
              if (server === "a") setServeSide((s) => (s === "L" ? "R" : "L"));
              else switchServingPair("a");
            }}
          />
          <Counter
             label={sideBName}
            value={pointsB}
            onPlus={() => handleIncrement("b")}
            onMinus={() => handleDecrement("b")}
            side="b"
            isServer={server === "b"}
            serveSide={serveSide}
            onBadgeClick={() => {
              if (server === "b") setServeSide((s) => (s === "L" ? "R" : "L"));
              else switchServingPair("b");
            }}
          />
        </div>
        )}


        {/* Save */}
        <Button
          className="w-full h-10 gap-2 text-sm"
          disabled={saving || (!finished && !(canAdminEdit && match.status === "completed")) || (pointsA === 0 && pointsB === 0)}
          onClick={saveResult}
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          {match.status === "completed" ? "Resubmit result" : "Save result"} · {pointsA}-{pointsB}
        </Button>

        {finished && canAdminEdit && (
          <Button
            variant="outline"
            className="w-full h-9 gap-2 text-xs border-destructive/40 text-destructive hover:bg-destructive/10"
            onClick={() => {
              setFinished(false);
              toast.info("Score unlocked — adjust points, then Resubmit to overwrite.");
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Redo score (admin override)
          </Button>
        )}

        <p className="text-[10px] text-muted-foreground text-center">
          Tap each pair's number (or +) to add a point. Ring the bell, then confirm the score to save.
        </p>
        {memberPage && pulledOut}
      </div>
      {!memberPage && <div className="px-3 py-2 mt-2">
        <Button variant="outline" className="w-full h-9 text-xs" onClick={() => handleLeave("/dashboard")}>
          <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
          Back to Dashboard
        </Button>
      </div>}


      <NoShowInjuredDialog
        onApplied={() => navigate("/dashboard", { replace: true })}

        open={noShowOpen}
        onOpenChange={setNoShowOpen}
        champId={match.champ_id}
        match={match}
        champ={champ}
        allMatches={allMatches}
        getName={(memberId) => {
          if (!memberId) return "—";
          const cands = [match.player_a, match.player_b, match.partner_a, match.partner_b];
          const hit = cands.find((p: any) => p?.id === memberId);
          if (hit?.name) return hit.name;
          for (const m of allMatches as any[]) {
            for (const p of [m.player_a, m.player_b, m.partner_a, m.partner_b]) {
              if (p?.id === memberId) return p.name;
            }
          }
          return "Player";
        }}
      />

    </div>
  );
}
