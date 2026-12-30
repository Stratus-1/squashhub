import { countOriginalPairs, pairKey, pairsEffectiveOn, splitPairLabel, splitPairLabelDisplay } from "@/lib/leagues/original-pair-bonus";
import { checkDoublesSub } from "@/lib/leagues/doubles-sub-eligibility";
import { applyFixtureResultChange, applyRubberChange, liveRubberPollMs } from "@/lib/leagues/live-rubber-cache";
import { useState, useMemo, useRef, useCallback, useEffect, type CSSProperties, type ReactNode } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMemberFrame } from "@/lib/member-frame";
import { LiveScore, LiveScoreLine } from "@/components/LiveScore";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SEO } from "@/components/SEO";
import { BackToDashboard } from "@/components/BackToDashboard";
import { Check, Loader2, Trophy, Play, Edit3, ArrowLeft, Save, ArrowLeftRight, UserX, RotateCcw, Trash2, X, Users, GripVertical, Undo2, Eye, Radio, ChevronLeft } from "lucide-react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useMatchDayDevice, useLeagueGamesHome } from "@/contexts/MatchDayDevice";
import { useIsClubAdmin } from "@/hooks/use-club";
import { useHasPermission } from "@/hooks/use-club-permissions";
import { canEditSubmittedLeagueScores, canManageLeagueFixtureSetup } from "@/lib/leagues/fixture-setup-access";
import { MarkerScoreboard, type GameScore } from "@/components/marker/MarkerScoreboard";
import { parseServingMethod } from "@/lib/marker/doubles-serving";
import type { MarkerConfig } from "@/components/marker/MarkerSetup";
import { clearMarkerStateForSession, getMarkerSessionKeys, hasMarkerStateForSession } from "@/lib/marker-storage";
import { cn } from "@/lib/utils";
import { shouldKeepSavedRow, resolveLineupPositions, applyPrefillSlot, lineupDiffers, rubberHasPlay, rubberEditRights, shouldUseCurrentDefault, sideIsExplicit, normalizeLineupName } from "@/lib/league/lineup";

import { LineupSwapDialog, type SwapCandidate } from "@/components/league-games/LineupSwapDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SelectLineupWizard, type LineupPick } from "@/components/league-games/SelectLineupWizard";
import { useNsaTeam, useNsaTeamByCode, type NsaTeamPlayer } from "@/hooks/use-nsa";
import { NsaSubmitDialog } from "@/components/league-games/NsaSubmitDialog";
import { AdminManualScoreDialog } from "@/components/league-games/AdminManualScoreDialog";
import { doublesRubberColumns, dropEmptyGames } from "@/lib/leagues/doubles-rubber-columns";
import { LadderImpactPreview } from "@/components/league-games/LadderImpactPreview";
import { useMemberContext } from "@/contexts/MemberContext";
import { useClubContext } from "@/contexts/ClubContext";
import { Send } from "lucide-react";
import { useAssociationRules } from "@/hooks/use-association-rules";
import { NsaPenaltyBadge } from "@/components/nsa/NsaPenaltyBadge";
import { FixturePenaltyBar } from "@/components/league-games/FixturePenaltyBar";
import { TeamLogo } from "@/components/league-games/TeamLogo";
import { DndContext, useDroppable, useDraggable, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { RotateToggle } from "@/components/RotateToggle";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

/** Droppable wrapper that BECOMES the grid row. Adds drop highlight ring. */
function DroppableSlotRow({
  side, idx, className, style, children,
}: {
  side: "home" | "away";
  idx: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { setNodeRef, isOver, active } = useDroppable({
    id: `slot:${side}:${idx}`,
    data: { kind: "slot", side, idx },
  });
  const dragSide = (active?.data.current as any)?.side as "home" | "away" | undefined;
  const matches = dragSide === side;
  const wrong = !!dragSide && dragSide !== side;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative",
        className,
        isOver && matches && "ring-2 ring-primary ring-inset bg-primary/10",
        isOver && wrong && "ring-2 ring-destructive ring-inset bg-destructive/10",
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * The H/V badge cell, made draggable when the slot is filled & editable so the
 * captain can re-order positions on the SAME side by dragging onto another
 * row. Position swaps do NOT count as a substitution because both players are
 * already in the team's original squad.
 */
function SlotDragHandle({
  side,
  idx,
  code,
  name,
  enabled,
  children,
}: {
  side: "home" | "away";
  idx: number;
  code: string;
  name: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `slot-drag:${side}:${idx}`,
    data: { kind: "slot-drag", side, idx, code, name },
    disabled: !enabled,
  });
  if (!enabled) return <>{children}</>;
  return (
    <span
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={cn("relative cursor-grab active:cursor-grabbing touch-none", isDragging && "opacity-40")}
      title="Drag onto another position to re-order — no substitution counted"
      aria-label={`Drag ${name} to re-order`}
    >
      {children}
      <GripVertical className="w-2.5 h-2.5 absolute -right-0.5 top-0 text-primary-foreground/70 pointer-events-none" />
    </span>
  );
}

interface PositionEntry {
  homeCode: string;
  homeName: string;
  awayCode: string;
  awayName: string;
  scores: { home: number; away: number }[];
  completed: boolean;
  isForfeit?: boolean;
  forfeitSide?: "home" | "away" | null;
  /** In-progress (not-yet-finished) game score. Display-only — never counted as a finished game. */
  currentGame?: { home: number; away: number } | null;
}

interface OriginalLineupSnapshot {
  home: string[];
  away: string[];
}

// Penalty points deducted from a team when one of their players forfeits a position
const FORFEIT_PENALTY_POINTS = 2;

// Maximum supported positions per team (NIL flexible mode can grow up to this; NSA standard is 4).
const MAX_POSITIONS = 8;
const DEFAULT_POSITIONS = 4;
const resolveFixtureBaseSize = (
  homeRule: { team_size?: number | null } | undefined,
  awayRule: { team_size?: number | null } | undefined,
  _mode: "fixed" | "flexible",
  fallback = DEFAULT_POSITIONS,
) => {
  const sizes = [homeRule?.team_size, awayRule?.team_size]
    .map((size) => Number(size))
    .filter((size) => Number.isFinite(size) && size > 0);
  if (sizes.length === 0) return fallback;
  return Math.max(...sizes);
};

type SavedMatchPosition = { position?: number | null };

const getSavedMaxPosition = (matches: SavedMatchPosition[] | null | undefined) => (
  Array.isArray(matches)
    ? Math.min(MAX_POSITIONS, Math.max(0, ...matches.map((m) => Number(m?.position) || 0)))
    : 0
);

const getLineupMaxPosition = (
  lineup: Record<string, Array<{ code?: string; name?: string }>> | null | undefined,
  codes: Array<string | null | undefined>,
) => {
  let maxPosition = 0;
  for (const code of codes) {
    if (!code) continue;
    const slots = lineup?.[code] || lineup?.[code.toUpperCase()] || [];
    for (let i = 0; i < Math.min(MAX_POSITIONS, slots.length); i++) {
      if (slots[i]?.code || slots[i]?.name) maxPosition = Math.max(maxPosition, i + 1);
    }
  }
  return maxPosition;
};
function emptyPositions(count: number = DEFAULT_POSITIONS): PositionEntry[] {
  return Array.from({ length: count }, () => ({
    homeCode: "", homeName: "", awayCode: "", awayName: "",
    scores: [], completed: false, isForfeit: false, forfeitSide: null,
  }));
}

const normalizePlayerCode = (code: string | null | undefined) => (code || "").trim().toUpperCase();
const normalizePlayerName = (name: string | null | undefined) => (name || "").trim().replace(/\s+/g, " ").toUpperCase();

const buildOriginalSnapshot = (rows: PositionEntry[]): OriginalLineupSnapshot => ({
  home: rows.map((p) => normalizePlayerCode(p.homeCode)),
  away: rows.map((p) => normalizePlayerCode(p.awayCode)),
});

const hasOriginalSnapshot = (snapshot: OriginalLineupSnapshot | null) =>
  !!snapshot && [...snapshot.home, ...snapshot.away].some(Boolean);

const countEligibleOriginalPlayers = (
  rows: PositionEntry[],
  side: "home" | "away",
  permanentSquadCodes: string[] = [],
  permanentSquadNames: string[] = [],
) => {
  const codeKey = side === "home" ? "homeCode" : "awayCode";
  const nameKey = side === "home" ? "homeName" : "awayName";
  const squadCodeSet = new Set(
    permanentSquadCodes.map((c) => normalizePlayerCode(c)).filter(Boolean),
  );
  const squadNameSet = new Set(
    permanentSquadNames.map((n) => normalizePlayerName(n)).filter(Boolean),
  );
  return rows.reduce((count, row) => {
    const currentCode = normalizePlayerCode(row[codeKey]);
    const currentName = normalizePlayerName(row[nameKey] as string);
    if (!currentCode && !currentName) return count;
    // Only players currently registered in the team's permanent squad qualify.
    // A substitute must never earn original-player bonus points.
    if (currentCode && squadCodeSet.has(currentCode)) return count + 1;
    if (currentName && squadNameSet.has(currentName)) return count + 1;
    return count;
  }, 0);
};

/* ---- Compact Signature ---- */
function SignaturePad({ onSave, label }: { onSave: (data: string) => void; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasContent, setHasContent] = useState(false);
  const getPos = (e: React.TouchEvent | React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };
  const startDraw = (e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault(); setDrawing(true); setHasContent(true);
    const ctx = canvasRef.current!.getContext("2d")!;
    const pos = getPos(e); ctx.beginPath(); ctx.moveTo(pos.x, pos.y);
  };
  const draw = (e: React.TouchEvent | React.MouseEvent) => {
    if (!drawing) return; e.preventDefault();
    const ctx = canvasRef.current!.getContext("2d")!;
    const pos = getPos(e); ctx.lineWidth = 2; ctx.strokeStyle = "#000";
    ctx.lineTo(pos.x, pos.y); ctx.stroke();
  };
  const endDraw = () => { setDrawing(false); if (hasContent) onSave(canvasRef.current!.toDataURL()); };
  const clear = () => {
    const ctx = canvasRef.current!.getContext("2d")!;
    ctx.clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height);
    setHasContent(false); onSave("");
  };
  return (
    <div className="flex-1">
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-[10px] font-semibold text-muted-foreground">{label}</span>
        {hasContent && <button className="text-[10px] text-primary underline" onClick={clear}>Clear</button>}
      </div>
      <canvas ref={canvasRef} width={200} height={60}
        className="border rounded bg-white w-full touch-none h-[60px]"
        onMouseDown={startDraw} onMouseMove={draw} onMouseUp={endDraw} onMouseLeave={endDraw}
        onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={endDraw}
      />
    </div>
  );
}

export default function LeagueGameDetail() {
  const memberPage = useMemberFrame();
  const { fixtureId } = useParams<{ fixtureId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Soft marker locks: { "fixtureId|position": { user_id, user_name, heartbeat_at } }
  const [markerLocks, setMarkerLocks] = useState<Record<string, { user_id: string; user_name: string; heartbeat_at: string }>>({});
  const [markerLocksFresh, setMarkerLocksFresh] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();
  // Match Day secure link: same screen, scoped device identity (no member, no admin).
  const md = useMatchDayDevice();
  const leagueGamesHome = useLeagueGamesHome();
  const { user: authUser } = useAuth();
  const { activeMember: memberCtxActive } = useMemberContext();
  const user = (md ? md.deviceUser : authUser) as typeof authUser;
  const activeMember = md ? null : memberCtxActive;
  const [nsaDialogOpen, setNsaDialogOpen] = useState(false);
  const [nsaPromptOpen, setNsaPromptOpen] = useState(false);
  const [adminManualOpen, setAdminManualOpen] = useState(false);
  const [ladderPreviewOpen, setLadderPreviewOpen] = useState(false);

  const [positions, setPositions] = useState<PositionEntry[]>(emptyPositions());
  const [setupDone, setSetupDone] = useState(false);
  /** True while the user is in the Edit players setup grid — background
   *  refetches (polling/realtime) must not flip the page back to scoring. */
  const editingLineupRef = useRef(false);
  /** Bumped whenever saved rows are (re)loaded so roster refresh re-applies. */
  const [positionsLoadTick, setPositionsLoadTick] = useState(0);
  /** Timestamp of the last successful lineup persist (drives the saved badge). */
  const [lineupSavedAt, setLineupSavedAt] = useState<string | null>(null);
  /** Lineup as last read from / written to the server — used for stale detection. */
  const positionsAtLoadRef = useRef<PositionEntry[] | null>(null);

  const [selectWizardOpen, setSelectWizardOpen] = useState(false);
  const [wizardStartEmpty, setWizardStartEmpty] = useState(false);
  const autoOpenWizardRef = useRef(false);
  // Players removed from THIS fixture's lineup by the captain.
  // They won't reappear in the NSA Squad pool (so they can't be accidentally
  // re-added and counted as subs). The captain can restore them via the
  // "Removed for this game" strip below the roster.
  const [excludedFromGame, setExcludedFromGame] = useState<{
    home: Record<string, string>; // code → name
    away: Record<string, string>;
  }>({ home: {}, away: {} });
  // Reset the excluded pool when switching between fixtures.
  useEffect(() => {
    setExcludedFromGame({ home: {}, away: {} });
    autoOpenWizardRef.current = false;
  }, [fixtureId]);
  const [activeMarker, setActiveMarker] = useState<number | null>(null);
  // Read-only spectator view of a position currently being marked by someone else.
  // Stays in sync via the same realtime channel that feeds `positions`.
  const [viewingPosition, setViewingPosition] = useState<number | null>(null);
  const [resumableMarker, setResumableMarker] = useState<number | null>(null);
  const [firstHintVisible, setFirstHintVisible] = useState(true);
  useEffect(() => {
    if (!firstHintVisible) return;
    const t = setTimeout(() => setFirstHintVisible(false), 2000);
    return () => clearTimeout(t);
  }, [firstHintVisible]);
  const liveScoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [manualEntry, setManualEntry] = useState<number | null>(null);
  // Indices of completed games (within the current manualEntry rubber) that the
  // user has explicitly chosen to edit. All other completed games are locked.
  const [manualUnlocked, setManualUnlocked] = useState<Set<number>>(new Set());
  const [homeSig, setHomeSig] = useState("");
  const [awaySig, setAwaySig] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [swapTarget, setSwapTarget] = useState<{ idx: number; side: "home" | "away"; correction?: boolean } | null>(null);
  // Doubles: when the target position is a pair, the dialog returns which half (0/1) is being replaced.
  const [savingCorrectedTotals, setSavingCorrectedTotals] = useState(false);
  const [originalLineupSnapshot, setOriginalLineupSnapshot] = useState<OriginalLineupSnapshot | null>(null);
  const [adminOverride, setAdminOverride] = useState(false);
  const isClubAdminRaw = useIsClubAdmin();
  const { club: memberClub } = useClubContext();
  const hasLeaguePermission = useHasPermission("leagues");
  const isClubAdmin = md ? false : isClubAdminRaw;
  // Admin manual adjustment to original-player count (e.g. unrecorded sub).
  // Stored as a signed delta applied on top of the computed count.
  const [originalCountAdj, setOriginalCountAdj] = useState<{ home: number; away: number }>({ home: 0, away: 0 });
  const [savingOpbAdj, setSavingOpbAdj] = useState(false);

  // Match format config
  const [scoringFormat, setScoringFormat] = useState<"par11" | "par15">("par11");
  const [bestOf, setBestOf] = useState<3 | 5>(5);
  const tournamentMatchId = fixtureId?.startsWith("champ-") ? fixtureId.slice(6) : null;

  const { data: tournamentRedirect } = useQuery({
    queryKey: ["league-game-tournament-redirect", tournamentMatchId],
    queryFn: async () => {
      if (!tournamentMatchId) return null;
      const { data, error } = await supabase
        .from("club_champs_matches" as any)
        .select("champ_id")
        .eq("id", tournamentMatchId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as { champ_id: string } | null;
    },
    enabled: !!tournamentMatchId,
  });

  useEffect(() => {
    if (tournamentRedirect?.champ_id) {
      navigate(`/club-champs/${tournamentRedirect.champ_id}`, { replace: true });
    }
  }, [navigate, tournamentRedirect]);

  const { data: fixture } = useQuery({
    queryKey: ["league-fixture", fixtureId],
    queryFn: async () => {
      const { data, error } = await supabase.from("platform_league_fixtures").select("*").eq("id", fixtureId!).single();
      if (error) throw error; return data;
    },
    enabled: !!fixtureId && !tournamentMatchId,
  });

  const { data: fixtureCourt } = useQuery({
    queryKey: ["league-fixture-court", fixture?.court_id],
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("name").eq("id", fixture!.court_id!).maybeSingle();
      if (error) throw error; return data as { name: string } | null;
    },
    enabled: !!fixture?.court_id,
  });

  const { data: existingResult, isFetched: existingResultFetched } = useQuery({
    queryKey: ["league-fixture-result", fixtureId],
    queryFn: async () => {
      const { data, error } = await supabase.from("league_fixture_results" as any).select("*").eq("fixture_id", fixtureId!).maybeSingle();
      if (error) throw error; return data as any;
    },
    enabled: !!fixtureId,
  });

  // True while the live-score channel for this fixture is connected; the
  // rubber poll below then only runs as a slow safety net.
  const [liveChannelConnected, setLiveChannelConnected] = useState(false);
  const { data: existingMatches, isFetched: existingMatchesFetched } = useQuery({
    queryKey: ["league-match-results", fixtureId],
    queryFn: async () => {
      const { data, error } = await supabase.from("league_match_results" as any).select("*").eq("fixture_id", fixtureId!).order("position");
      if (error) throw error; return data as any[];
    },
    enabled: !!fixtureId,
    // Realtime pushes live points; this poll is only a fallback, so keep it
    // slow and never run it while the screen/tab is hidden (DB load).
    refetchInterval: () => liveRubberPollMs(
      markerLocksFresh.size > 0 || positions.some((p) => !!p.currentGame),
      liveChannelConnected,
    ),
    refetchIntervalInBackground: false,
  });

  // ---- Live follow: subscribe to realtime score updates for this fixture ----
  // Anyone viewing the same game sees scores update game-by-game without refresh.
  // We do NOT overwrite local marker state for the position currently being marked.
  useEffect(() => {
    if (!fixtureId) return;
    let wasConnected = false;
    const ch = supabase
      .channel(`league-fixture:${fixtureId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "league_match_results", filter: `fixture_id=eq.${fixtureId}` },
        (payload: any) => {
          // Apply the changed rubber straight into the cache instead of
          // re-downloading the whole fixture for every viewer on every point.
          // Fixture totals arrive via their own change below.
          const key = ["league-match-results", fixtureId];
          const next = applyRubberChange(queryClient.getQueryData<any[]>(key), payload, fixtureId);
          if (next === undefined) queryClient.invalidateQueries({ queryKey: key });
          else queryClient.setQueryData(key, next);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "league_fixture_results", filter: `fixture_id=eq.${fixtureId}` },
        (payload: any) => {
          const key = ["league-fixture-result", fixtureId];
          const next = applyFixtureResultChange(queryClient.getQueryData<any>(key), payload, fixtureId);
          if (next === undefined) queryClient.invalidateQueries({ queryKey: key });
          else queryClient.setQueryData(key, next);
        }
      )
      .subscribe((status) => {
        const ok = status === "SUBSCRIBED";
        setLiveChannelConnected(ok);
        // On a reconnect (not the first connect) catch up on anything missed
        // while live updates were down.
        const reconnect = ok && wasConnected;
        if (ok) wasConnected = true;
        if (reconnect) {
          queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
          queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
        }
      });
    return () => { setLiveChannelConnected(false); supabase.removeChannel(ch); };
  }, [fixtureId, queryClient]);

  // ---- Soft marker presence: live map of who is currently marking which position ----
  useEffect(() => {
    if (!fixtureId) return;
    let cancelled = false;
    const refresh = async () => {
      const { data } = await supabase
        .from("league_marker_locks" as any)
        .select("position, user_id, user_name, heartbeat_at")
        .eq("fixture_id", fixtureId);
      if (cancelled) return;
      const next: Record<string, { user_id: string; user_name: string; heartbeat_at: string }> = {};
      for (const row of (data || []) as any[]) {
        next[`${fixtureId}|${row.position}`] = {
          user_id: row.user_id, user_name: row.user_name, heartbeat_at: row.heartbeat_at,
        };
      }
      setMarkerLocks(next);
    };
    refresh();
    const pollId = setInterval(refresh, 20_000);
    const ch = supabase
      .channel(`league-marker-locks:${fixtureId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "league_marker_locks", filter: `fixture_id=eq.${fixtureId}` },
        () => { refresh(); }
      )
      .subscribe();
    return () => { cancelled = true; clearInterval(pollId); supabase.removeChannel(ch); };
  }, [fixtureId]);

  // Recompute "fresh" lock set (heartbeat < 60s) every 10s so stale locks fade.
  useEffect(() => {
    const recompute = () => {
      const now = Date.now();
      const fresh = new Set<string>();
      for (const [k, v] of Object.entries(markerLocks)) {
        if (now - new Date(v.heartbeat_at).getTime() < 60_000) fresh.add(k);
      }
      setMarkerLocksFresh(fresh);
    };
    recompute();
    const id = setInterval(recompute, 10_000);
    return () => clearInterval(id);
  }, [markerLocks]);

  // ---- Acquire / heartbeat / release marker lock while actively marking ----
  useEffect(() => {
    if (activeMarker === null || !fixtureId || !user) return;
    const position = activeMarker + 1;
    const userName = (activeMember as any)?.full_name || user.email || "A captain";
    let cancelled = false;
    const upsertLock = async () => {
      try {
        await supabase.from("league_marker_locks" as any).upsert({
          fixture_id: fixtureId, position, user_id: user.id, user_name: userName,
          heartbeat_at: new Date().toISOString(),
        } as any, { onConflict: "fixture_id,position" });
      } catch (e) { console.warn("Lock heartbeat failed", e); }
    };
    upsertLock();
    const id = setInterval(() => { if (!cancelled) upsertLock(); }, 20_000);
    return () => {
      cancelled = true;
      clearInterval(id);
      supabase.from("league_marker_locks" as any)
        .delete()
        .eq("fixture_id", fixtureId)
        .eq("position", position)
        .eq("user_id", user.id)
        .then(() => {}, () => {});
    };
  }, [activeMarker, fixtureId, user, activeMember]);

  // ---- Detect takeover: if another user's lock appears on our position, bump us out ----
  const bumpGraceRef = useRef<number>(0);
  useEffect(() => {
    if (activeMarker === null || !fixtureId || !user) return;
    // Grace period after we start marking, to avoid racing our own first upsert
    bumpGraceRef.current = Date.now() + 5000;
  }, [activeMarker, fixtureId, user]);
  useEffect(() => {
    if (activeMarker === null || !fixtureId || !user) return;
    if (Date.now() < bumpGraceRef.current) return;
    const position = activeMarker + 1;
    const lockKey = `${fixtureId}|${position}`;
    const lock = markerLocks[lockKey];
    if (!lock) return;
    const fresh = markerLocksFresh.has(lockKey);
    if (fresh && lock.user_id !== user.id) {
      toast.error(`${lock.user_name} has taken over marking position ${position}.`, {
        description: "Returning you to the scorecard.",
      });
      setActiveMarker(null);
      setViewingPosition(activeMarker);
    }
  }, [markerLocks, markerLocksFresh, activeMarker, fixtureId, user]);
  // ---- NSA live roster: resolved by team code, no DB mapping needed ----
  // Codes are the contract — the club assigns "CSI006" and gives the same to NSA.
  const { data: nsaHomeTeam } = useNsaTeamByCode(fixture?.home_team_code, !!fixture);
  const { data: nsaAwayTeam } = useNsaTeamByCode(fixture?.away_team_code, !!fixture);

  // Resolve team codes (e.g. "NIL002") to friendly league/team names from the
  // `leagues` table. Hook lives here (above early returns) to obey Rules of Hooks.
  const { data: teamMeta } = useQuery({
    queryKey: ["league-team-meta", fixture?.home_team_code, fixture?.away_team_code],
    enabled: !!(fixture?.home_team_code || fixture?.away_team_code),
    queryFn: async () => {
      const empty = {
        nameByCode: {} as Record<string, string>,
        clubIdByCode: {} as Record<string, string>,
        captainCodeByCode: {} as Record<string, string>,
        captainMemberIdByCode: {} as Record<string, string>,
        logoByCode: {} as Record<string, string>,
        associationIdByCode: {} as Record<string, string>,
        ruleByCode: {} as Record<string, { team_size: number; team_size_mode: "fixed" | "flexible"; points_per_game: number | null; win_by: number | null }>,
      };
      const codes = [fixture?.home_team_code, fixture?.away_team_code].filter(Boolean) as string[];
      if (codes.length === 0) return empty;
      const { data: leagues } = await (supabase as any)
        .from("leagues").select("id, code, name, club_id, association_id, captain_member_id, logo_url").in("code", codes);
      const nameByCode: Record<string, string> = {};
      const clubIdByCode: Record<string, string> = {};
      const leagueIdToCode: Record<string, string> = {};
      const captainMemberIdByCode: Record<string, string> = {};
      const logoByCode: Record<string, string> = {};
      const associationIdByCode: Record<string, string> = {};
      for (const l of (leagues || []) as any[]) {
        const k = String(l.code || "").toUpperCase();
        if (l.name) nameByCode[k] = l.name;
        if (l.club_id) clubIdByCode[k] = l.club_id;
        if (l.association_id) associationIdByCode[k] = l.association_id;
        leagueIdToCode[l.id] = k;
        if (l.captain_member_id) captainMemberIdByCode[k] = l.captain_member_id;
        if (l.logo_url) logoByCode[k] = l.logo_url;
      }
      const leagueIds = (leagues || []).map((l: any) => l.id);
      const ruleByCode: Record<string, { team_size: number; team_size_mode: "fixed" | "flexible"; points_per_game: number | null; win_by: number | null }> = {};
      if (leagueIds.length) {
        const { data: teamRules } = await (supabase as any)
          .from("league_rules")
          .select("league_id, team_size, team_size_mode, points_per_game, win_by")
          .in("league_id", leagueIds);
        for (const r of (teamRules || []) as any[]) {
          const k = leagueIdToCode[r.league_id];
          const size = Number(r.team_size);
          if (k) {
            ruleByCode[k] = {
              team_size: Number.isFinite(size) && size > 0 ? Math.min(MAX_POSITIONS, Math.max(1, Math.floor(size))) : DEFAULT_POSITIONS,
              team_size_mode: r.team_size_mode === "flexible" ? "flexible" : "fixed",
              points_per_game: typeof r.points_per_game === "number" ? r.points_per_game : null,
              win_by: typeof r.win_by === "number" ? r.win_by : null,
            };
          }
        }
      }
      // Resolve captain player codes via SECURITY DEFINER RPC so opposing
      // captains/admins are visible even when RLS would otherwise hide the
      // other club's registrations / member rows.
      const captainCodeByCode: Record<string, string> = {};
      if (codes.length) {
        const { data: capRows } = await (supabase as any)
          .rpc("get_team_captain_codes", { _team_codes: codes });
        for (const r of (capRows || []) as any[]) {
          const k = String(r.team_code || "").toUpperCase();
          const c = String(r.captain_code || "").toUpperCase();
          if (k && c) captainCodeByCode[k] = c;
          // The live is_captain flag on the registration wins over the (often
          // unset) leagues.captain_member_id — otherwise a registration-flagged
          // captain loses lineup rights on the scorecard.
          if (k && r.captain_member_id) captainMemberIdByCode[k] = r.captain_member_id;
        }
      }

      return { nameByCode, clubIdByCode, captainCodeByCode, captainMemberIdByCode, logoByCode, associationIdByCode, ruleByCode };
    },
  });
  const teamNamesByCode = teamMeta?.nameByCode;
  const teamLogosByCode = teamMeta?.logoByCode;
  const teamRulesByCode = teamMeta?.ruleByCode;

  // ---- Doubles support -------------------------------------------------
  // A doubles league plays RUBBERS (pairs), not one row per player. The
  // scorecard must render one row per rubber and show both partner names.
  const { data: doublesInfo } = useQuery({
    queryKey: ["league-fixture-doubles", fixture?.home_team_code, fixture?.away_team_code, (fixture as any)?.fixture_date],
    enabled: !!(fixture?.home_team_code || fixture?.away_team_code),
    queryFn: async () => {
      const codes = [fixture?.home_team_code, fixture?.away_team_code].filter(Boolean) as string[];
      if (codes.length === 0) return null;
      const { data: leagues } = await (supabase as any)
        .from("leagues").select("id, code, association_id").in("code", codes);
      if (!leagues?.length) return null;
      const leagueIds = (leagues as any[]).map((l) => l.id);
      const codeByLeagueId = new Map<string, string>(
        (leagues as any[]).map((l) => [l.id, String(l.code || "").toUpperCase()]),
      );

      // Discipline is owned by the league's association (singles / doubles / hybrid).
      const assocIds = [...new Set((leagues as any[]).map((l) => l.association_id).filter(Boolean))];
      let isDoubles = false;
      if (assocIds.length) {
        const { data: assocs } = await (supabase as any)
          .from("league_associations").select("id, discipline").in("id", assocIds);
        isDoubles = (assocs || []).some((a: any) => a.discipline === "doubles" || a.discipline === "hybrid");
      }

      // The playing structure is owned by the league (association) record.
      // Per-team rows are legacy mirrors and are only used as a fallback.
      let authoritativeDoubles: number | null = null;
      if (assocIds.length) {
        const { data: assocRules } = await (supabase as any)
          .from("league_rules")
          .select("association_id, doubles_rubbers")
          .in("association_id", assocIds)
          .is("league_id", null);
        const vals = (assocRules || [])
          .map((r: any) => Number(r.doubles_rubbers) || 0)
          .filter((n: number) => n > 0);
        if (vals.length) authoritativeDoubles = Math.max(...vals);
      }

      const { data: rules } = await (supabase as any)
        .from("league_rules")
        .select("league_id, doubles_rubbers")
        .in("league_id", leagueIds);
      const rubberCounts = (rules || [])
        .map((r: any) => Number(r.doubles_rubbers) || 0)
        .filter((n: number) => n > 0);
      if (!isDoubles && authoritativeDoubles === null && rubberCounts.length === 0) {
        return { isDoubles: false, rubbers: 0, pairsByCode: {} as Record<string, Array<{ code: string; name: string }>> };
      }
      const rubbers = authoritativeDoubles ?? Math.max(1, ...rubberCounts);



      // Pairs official on the fixture date (admin edits start a new official
      // pair from their date; earlier fixtures keep the earlier pair).
      const fixtureDate: string | null = (fixture as any)?.fixture_date ?? null;
      const assocId = (leagues as any[])[0]?.association_id ?? null;

      // Bye teams: same-association teams with no fixture on this date.
      let byeLeagueIds: string[] = [];
      let byeCodeById = new Map<string, string>();
      // Other teams playing the same evening — eligible subs when the league
      // allows a player more than one game a night.
      const playingOtherIds: string[] = [];
      if (assocId && fixtureDate) {
        const { data: assocTeams } = await (supabase as any)
          .from("leagues").select("id, code").eq("association_id", assocId).is("archived_at", null);
        const { data: dayFx } = await (supabase as any)
          .from("platform_league_fixtures").select("home_team_code, away_team_code").eq("fixture_date", fixtureDate);
        const playing = new Set<string>();
        // A fixture against the "__BYE__" placeholder means that team is ON BYE,
        // so it must not count as playing (otherwise bye players are never offered).
        const isByeCode = (c: string) => /^_*BYE_*$/.test(c);
        for (const f of (dayFx || []) as any[]) {
          const h = String(f.home_team_code || "").toUpperCase();
          const a = String(f.away_team_code || "").toUpperCase();
          if (isByeCode(h) || isByeCode(a)) continue;
          playing.add(h);
          playing.add(a);
        }
        for (const t of (assocTeams || []) as any[]) {
          const c = String(t.code || "").toUpperCase();
          if (c && !playing.has(c)) { byeLeagueIds.push(t.id); byeCodeById.set(t.id, c); }
          else if (c && !leagueIds.includes(t.id)) playingOtherIds.push(t.id);
        }
      }

      const { data: allPairs } = await (supabase as any)
        .from("league_team_pairs")
        .select("league_id, pair_label, pair_order, player_one_member_id, player_two_member_id, is_active, effective_from, effective_to")
        .in("league_id", [...leagueIds, ...byeLeagueIds, ...playingOtherIds])
        .order("pair_order", { ascending: true });
      const pairs = pairsEffectiveOn(
        ((allPairs || []) as any[]).map((p) => ({ ...p, one: p.player_one_member_id, two: p.player_two_member_id })),
        fixtureDate,
      );

      // League reserve team (reserve_mode = per_league).
      const { data: perLeagueReserves } = assocId
        ? await (supabase as any).from("league_reserve_players")
            .select("member_id, rank").eq("association_id", assocId).eq("is_active", true)
        : { data: [] };
      let reserveRows: any[] = (perLeagueReserves || []) as any[];

      // Per-team reserve mode: reserves are registered in a same-association
      // "Reserves" league (the same pool the replacement picker offers).
      if (assocId) {
        const { data: resLeagues } = await (supabase as any)
          .from("leagues").select("id, name").eq("association_id", assocId).is("archived_at", null);
        const resIds = ((resLeagues || []) as any[]).filter((l) => /reserves?/i.test(l.name || "")).map((l) => l.id);
        if (resIds.length) {
          const { data: resRegs } = await (supabase as any)
            .from("member_league_registrations").select("club_member_id, player_rank").in("league_id", resIds);
          const extra = ((resRegs || []) as any[])
            .filter((r) => r.club_member_id && !((reserveRows || []) as any[]).some((x) => x.member_id === r.club_member_id))
            .map((r) => ({ member_id: r.club_member_id, rank: Number(r.player_rank) || 1 }));
          (reserveRows as any) = [...((reserveRows || []) as any[]), ...extra];
        }
      }

      const memberIds = new Set<string>();
      for (const p of pairs as any[]) {
        if (p.player_one_member_id) memberIds.add(p.player_one_member_id);
        if (p.player_two_member_id) memberIds.add(p.player_two_member_id);
      }
      for (const r of (reserveRows || []) as any[]) memberIds.add(r.member_id);
      const nameById = new Map<string, string>();
      if (memberIds.size) {
        const { data: members } = await supabase
          .from("club_members").select("id, name").in("id", [...memberIds]);
        for (const m of (members || []) as any[]) nameById.set(m.id, m.name || "");
      }

      const pairsByCode: Record<string, Array<{ code: string; name: string }>> = {};
      const pairKeysByCode: Record<string, string[]> = {};
      const byeRankByName: Record<string, number> = {};
      const byeOrderCount = new Map<string, number>();
      const playingTeamRankByName: Record<string, number> = {};
      for (const p of pairs as any[]) {
        const one = nameById.get(p.player_one_member_id) || "";
        const two = nameById.get(p.player_two_member_id) || "";
        if (playingOtherIds.includes(p.league_id)) {
          const rank = Number(p.pair_order) || 1;
          if (one) playingTeamRankByName[normalizePlayerName(one)] ??= rank;
          if (two) playingTeamRankByName[normalizePlayerName(two)] ??= rank;
          continue;
        }
        const byeCode = byeCodeById.get(p.league_id);
        if (byeCode) {
          const n = (byeOrderCount.get(byeCode) || 0) + 1;
          byeOrderCount.set(byeCode, n);
          const rank = Number(p.pair_order) || n;
          if (one) byeRankByName[normalizePlayerName(one)] = rank;
          if (two) byeRankByName[normalizePlayerName(two)] = rank;
          if (!leagueIds.includes(p.league_id)) continue;
        }
        const key = codeByLeagueId.get(p.league_id);
        if (!key) continue;
        const label = [one, two].filter(Boolean).join(" & ") || p.pair_label || "";
        if (!label) continue;
        (pairsByCode[key] ||= []).push({ code: "", name: label });
        if (one && two) (pairKeysByCode[key] ||= []).push(pairKey(one, two));
      }
      // Superseded pairs (no longer official on the fixture date) — a saved
      // copy of one of these on an unplayed fixture is a stale default.
      const stalePairNamesByCode: Record<string, string[]> = {};
      {
        const current = new Set((pairs as any[]).map((p) => `${p.league_id}|${p.player_one_member_id}|${p.player_two_member_id}`));
        const staleRows = ((allPairs || []) as any[]).filter((p) => leagueIds.includes(p.league_id) && !current.has(`${p.league_id}|${p.player_one_member_id}|${p.player_two_member_id}`));
        const extraIds = staleRows.flatMap((p) => [p.player_one_member_id, p.player_two_member_id]).filter((id) => id && !nameById.has(id));
        if (extraIds.length) {
          const { data: extraMembers } = await supabase.from("club_members").select("id, name").in("id", extraIds);
          for (const m of (extraMembers || []) as any[]) nameById.set(m.id, m.name || "");
        }
        for (const p of staleRows) {
          const key = codeByLeagueId.get(p.league_id);
          const label = [nameById.get(p.player_one_member_id) || "", nameById.get(p.player_two_member_id) || ""].filter(Boolean).join(" & ");
          if (key && label) (stalePairNamesByCode[key] ||= []).push(label);
        }
      }
      const reserveRankByName: Record<string, number> = {};
      for (const r of (reserveRows || []) as any[]) {
        const n = nameById.get(r.member_id);
        if (n) reserveRankByName[normalizePlayerName(n)] = Number(r.rank) || 1;
      }
      const memberIdByName: Record<string, string> = {};
      for (const [id, n] of nameById) if (n) memberIdByName[normalizePlayerName(n)] ||= id;
      return { isDoubles: true, memberIdByName, rubbers, pairsByCode, pairKeysByCode, byeRankByName, reserveRankByName, playingTeamRankByName, stalePairNamesByCode };
    },
  });
  const doublesRubbers = doublesInfo?.isDoubles ? doublesInfo.rubbers : 0;


  // NSF code -> overlay info from NSA roster
  const nsaRosterMap = useMemo(() => {
    const map = new Map<string, { name: string; won: number; lost: number; played: number; side: "home" | "away" }>();
    const ingest = (players: NsaTeamPlayer[] | undefined, side: "home" | "away") => {
      (players || []).forEach((p) => {
        const code = (p.code || "").toUpperCase().trim();
        if (!code) return;
        map.set(code, {
          name: `${p.name || ""} ${p.surname || ""}`.trim(),
          won: Number(p.result_summary?.won ?? 0) || 0,
          lost: Number(p.result_summary?.lost ?? 0) || 0,
          played: Number(p.result_summary?.played ?? 0) || 0,
          side,
        });
      });
    };
    ingest(nsaHomeTeam?.players, "home");
    ingest(nsaAwayTeam?.players, "away");
    return map;
  }, [nsaHomeTeam, nsaAwayTeam]);

  const nsaLive = !!(nsaHomeTeam || nsaAwayTeam);


  // How many positions this fixture needs (4 default, grows to 5 when both teams have a 5th player).
  // Updated by an effect below once prefill / saved matches are available.
  const [positionCount, setPositionCount] = useState<number>(DEFAULT_POSITIONS);

  // Apply association-level league rules — pulled up early because positionCount
  // logic below needs team_size_mode / team_size to clamp scorecard size.
  const homeRulesAssociationId = fixture?.home_team_code
    ? teamMeta?.associationIdByCode?.[fixture.home_team_code.toUpperCase()]
    : null;
  const awayRulesAssociationId = fixture?.away_team_code
    ? teamMeta?.associationIdByCode?.[fixture.away_team_code.toUpperCase()]
    : null;
  // Platform fixtures carry the organiser association ID, while club-specific
  // overrides live on the tenant association linked to each local team.
  const fixtureRulesAssociationId = homeRulesAssociationId ?? awayRulesAssociationId ?? fixture?.association_id;
  const { data: leagueRules } = useAssociationRules(fixtureRulesAssociationId);


  // Resize positions state when positionCount changes (preserves existing entries).
  useEffect(() => {
    setPositions((prev) => {
      if (prev.length === positionCount) return prev;
      if (prev.length < positionCount) {
        return [
          ...prev,
          ...Array.from({ length: positionCount - prev.length }, () => ({
            homeCode: "", homeName: "", awayCode: "", awayName: "",
            scores: [] as { home: number; away: number }[], completed: false, isForfeit: false, forfeitSide: null as "home" | "away" | null,
          })),
        ];
      }
      // Shrinking: only drop trailing slots that are still empty AND have no scores.
      const next = [...prev];
      while (next.length > positionCount) {
        const last = next[next.length - 1];
        const hasPlay = (last.scores && last.scores.length > 0) || !!last.isForfeit;
        if (hasPlay) break;
        next.pop();
      }
      return next;
    });
  }, [positionCount]);

  useEffect(() => {
    if (existingMatches && existingMatches.length > 0) {
      // Keep the scorecard large enough for the biggest configured team, any saved
      // rubber rows, or the already-expanded local lineup while async refreshes land.
      const homeRule = fixture?.home_team_code ? teamRulesByCode?.[fixture.home_team_code.toUpperCase()] : undefined;
      const awayRule = fixture?.away_team_code ? teamRulesByCode?.[fixture.away_team_code.toUpperCase()] : undefined;
      // Per-league rules win over the association-wide fallback. Only fall back to
      // leagueRules when NEITHER team has its own rule row.
      const hasTeamRule = !!(homeRule || awayRule);
      const mode = hasTeamRule
        ? ((homeRule?.team_size_mode ?? awayRule?.team_size_mode) as "fixed" | "flexible")
        : (leagueRules?.team_size_mode ?? "fixed");
      const baseSize = doublesRubbers > 0
        ? doublesRubbers
        : (hasTeamRule
          ? resolveFixtureBaseSize(homeRule, awayRule, mode)
          : (leagueRules?.team_size ?? DEFAULT_POSITIONS));
      const targetCount = Math.min(MAX_POSITIONS, Math.max(1, baseSize, getSavedMaxPosition(existingMatches), positionCount));
      const loaded = Array.from({ length: targetCount }, (_, i) => {
        const pos = i + 1;
        const m = existingMatches.find((r: any) => r.position === pos);
        if (!m) return { homeCode: "", homeName: "", awayCode: "", awayName: "", scores: [], completed: false, isForfeit: false, forfeitSide: null, currentGame: null };
        const scores = (m.game_scores as any[]) || [];
        const currentGame = (m.current_game && typeof m.current_game === "object")
          ? { home: Number((m.current_game as any).home) || 0, away: Number((m.current_game as any).away) || 0 }
          : null;
        // SERVER-AUTHORITATIVE completion: a rubber is only "done" when the DB
        // row explicitly carries a winner ('home'/'away') or is a forfeit.
        // Never infer completion from raw score counts — an in-progress 7-3
        // would otherwise be miscounted as a finished game and hide the
        // "Mark game" arrow mid-match (CSI006/PCC008 bug).
        const rowWinner = (m.winner as string | null) || null;
        const completedFromServer = rowWinner === "home" || rowWinner === "away" || !!m.is_forfeit;
        const hasSavedFixtureState = existingResultFetched && !!existingResult;
        // A saved player row is ALWAYS authoritative — blanking it here is what
        // let the default (original) lineup overwrite a captain's reserves.
        if (!shouldKeepSavedRow(m as any, hasSavedFixtureState)) {
          return { homeCode: "", homeName: "", awayCode: "", awayName: "", scores: [], completed: false, isForfeit: false, forfeitSide: null, currentGame: null };
        }

        return {
          homeCode: m.home_player_code || "", homeName: m.home_player_name || "",
          awayCode: m.away_player_code || "", awayName: m.away_player_name || "",
          scores, completed: completedFromServer,
          isForfeit: !!m.is_forfeit,
          forfeitSide: (m.forfeit_side as "home" | "away" | null) ?? null,
          currentGame,
        };
      });

      positionsAtLoadRef.current = loaded.map((p) => ({ ...p }));
      setPositions((prev) => {
        // Don't clobber the position the user is actively marking/editing locally —
        // realtime refresh would otherwise overwrite in-progress scores.
        return loaded.map((p, i) => (i === activeMarker || i === manualEntry ? (prev[i] ?? p) : p));
      });

      const savedSnapshot = (existingResult?.match_format as any)?.originalLineupSnapshot as OriginalLineupSnapshot | undefined;
      if (existingResultFetched && !hasOriginalSnapshot(savedSnapshot ?? null) && !hasOriginalSnapshot(originalLineupSnapshot)) {
        setOriginalLineupSnapshot(buildOriginalSnapshot(loaded));
      }
      setPositionsLoadTick((t) => t + 1);
      if (!editingLineupRef.current) setSetupDone(true);
    }
  }, [existingMatches, activeMarker, manualEntry, originalLineupSnapshot, existingResult, existingResultFetched, positionCount, leagueRules, fixture, teamRulesByCode, doublesRubbers]);

  useEffect(() => {
    const savedSnapshot = (existingResult?.match_format as any)?.originalLineupSnapshot as OriginalLineupSnapshot | undefined;
    if (hasOriginalSnapshot(originalLineupSnapshot) || !hasOriginalSnapshot(savedSnapshot ?? null)) return;
    setOriginalLineupSnapshot(savedSnapshot!);
  }, [existingResult, originalLineupSnapshot]);

  // ---- Prefill lineup from Fill-Up Leagues / registrations for known club teams ----
  const { data: prefillLineup, isFetched: prefillFetched } = useQuery({
    queryKey: ["league-fixture-prefill", fixtureId, fixture?.home_team_code, fixture?.away_team_code, fixture?.fixture_date],
    queryFn: async () => {
      if (!fixture) return null;
      const codes = [fixture.home_team_code, fixture.away_team_code].filter(Boolean) as string[];
      if (codes.length === 0) return null;

      // Find leagues in our system whose code matches either team code
      const { data: leagues } = await (supabase as any)
        .from("leagues").select("id, code, club_id").in("code", codes);
      if (!leagues || leagues.length === 0) return null;

      const leagueIds = leagues.map((l: any) => l.id);
      const clubIds = [...new Set(leagues.map((l: any) => l.club_id).filter(Boolean))];
      const leagueIdToCode = new Map<string, string>();
      for (const l of leagues as any[]) {
        if (l.id && l.code) leagueIdToCode.set(l.id, String(l.code).toUpperCase());
      }
      const ruleByCode: Record<string, { team_size: number; team_size_mode: "fixed" | "flexible" }> = {};
      const { data: teamRules } = await (supabase as any)
        .from("league_rules")
        .select("league_id, team_size, team_size_mode")
        .in("league_id", leagueIds);
      for (const r of (teamRules || []) as any[]) {
        const k = leagueIdToCode.get(r.league_id);
        const size = Number(r.team_size);
        if (k && Number.isFinite(size) && size > 0) {
          ruleByCode[k] = {
            team_size: Math.min(MAX_POSITIONS, Math.max(1, Math.floor(size))),
            team_size_mode: r.team_size_mode === "flexible" ? "flexible" : "fixed",
          };
        }
      }

      // Compute squash week_start_date from fixture_date.
      // Priority: fixture's association week_start_dow > club's league_week_start_dow > Wed default.
      // This MUST match the dow used by FillUpLeaguesTab when saving league_week_lineups,
      // otherwise the captain's lineup won't be picked up here.
      let weekStartDate: string | null = null;
      if (fixture.fixture_date && clubIds.length > 0) {
        let startDow: number | null = null;
        if (fixture.association_id) {
          const { data: assocRow } = await (supabase as any)
            .from("league_associations").select("week_start_dow").eq("id", fixture.association_id).maybeSingle();
          if (assocRow?.week_start_dow != null) startDow = assocRow.week_start_dow;
        }
        if (startDow == null) {
          const { data: clubRow } = await (supabase as any)
            .from("clubs").select("league_week_start_dow").eq("id", clubIds[0]).maybeSingle();
          startDow = clubRow?.league_week_start_dow ?? 3; // default Wed
        }
        const fxDate = parseISO(fixture.fixture_date);
        const fxDow = fxDate.getDay();
        const diff = (fxDow - startDow + 7) % 7;
        const ws = new Date(fxDate);
        ws.setDate(ws.getDate() - diff);
        weekStartDate = format(ws, "yyyy-MM-dd");
      }

      // 1) Captain's Fill-Up Leagues lineup for that squash week
      let weekLineups: any[] = [];
      if (weekStartDate) {
        const { data } = await (supabase as any)
          .from("league_week_lineups")
          .select("league_id, position, club_member_id")
          .eq("week_start_date", weekStartDate)
          .in("league_id", leagueIds);
        weekLineups = data || [];
      }

      // 2) Per-fixture lineups (legacy / explicit per-fixture override)
      const { data: fixtureLineups } = await (supabase as any)
        .from("league_fixture_lineups")
        .select("league_id, position, club_member_id")
        .eq("fixture_id", fixtureId!)
        .in("league_id", leagueIds);

      // 3) Registrations as final fallback (player_rank ordered, scoped to these team leagues)
      const { data: regs } = await (supabase as any)
        .from("member_league_registrations")
        .select("league_id, club_member_id, player_rank, league_association_number, ssa_number")
        .in("league_id", leagueIds);

      // Collect all member ids needed
      const memberIds = new Set<string>();
      weekLineups.forEach((l: any) => memberIds.add(l.club_member_id));
      (fixtureLineups || []).forEach((l: any) => memberIds.add(l.club_member_id));
      (regs || []).forEach((r: any) => memberIds.add(r.club_member_id));
      if (memberIds.size === 0) return null;

      // Cross-league NSF lookup: a player guested from another league still has an NSF in their own registration
      const { data: anyRegs } = await (supabase as any)
        .from("member_league_registrations")
        .select("club_member_id, league_association_number, ssa_number")
        .in("club_member_id", [...memberIds]);
      const nsfByMember = new Map<string, string>();
      for (const r of (anyRegs || []) as any[]) {
        const code = (r.league_association_number || r.ssa_number || "").toString().toUpperCase();
        if (code && !nsfByMember.has(r.club_member_id)) nsfByMember.set(r.club_member_id, code);
      }

      const { data: members } = await supabase
        .from("club_members")
        .select("id, name, club_member_number")
        .in("id", [...memberIds]);
      const memberMap = new Map((members || []).map((m: any) => [m.id, m]));

      // Build per-team-code positions [1..5]
      // We build TWO maps:
      //   - result: prefill for the scorecard (week → fixture override → regs)
      //   - originals: snapshot of captain's ORIGINAL allocation (week → regs only,
      //     ignoring per-fixture overrides). Used to award the original-player bonus
      //     so swapping in a reserve via Edit Players never re-classifies them as original.
      const result: Record<string, Array<{ code: string; name: string }>> = {};
      const originals: Record<string, Array<{ code: string; name: string }>> = {};
      // Fixture-wide floor: if one team plays 5/match the scorecard renders 5
      // rows, so the opposing team should also fill up to that many positions
      // from its registered squad — otherwise its 5th player (e.g. Susan
      // Crafford) silently disappears from the lineup.
      const fixtureWideSize = Math.min(
        MAX_POSITIONS,
        Math.max(
          DEFAULT_POSITIONS,
          ...codes.map((c) => ruleByCode[String(c || "").toUpperCase()]?.team_size ?? DEFAULT_POSITIONS),
        ),
      );
      for (const code of codes) {
        const slots: Array<{ code: string; name: string }> = Array.from({ length: MAX_POSITIONS }, () => ({ code: "", name: "" }));
        const origSlots: Array<{ code: string; name: string }> = Array.from({ length: MAX_POSITIONS }, () => ({ code: "", name: "" }));
        const matchingLeagues = leagues.filter((l: any) => l.code === code).map((l: any) => l.id);

        const regByMember = new Map<string, any>();
        (regs || [])
          .filter((r: any) => matchingLeagues.includes(r.league_id))
          .forEach((r: any) => regByMember.set(r.club_member_id, r));

        const buildSlot = (memberId: string) => {
          const m = memberMap.get(memberId) as any;
          const reg = regByMember.get(memberId);
          const code =
            (reg?.league_association_number || reg?.ssa_number || nsfByMember.get(memberId) || m?.club_member_number || "")
              .toString()
              .toUpperCase();
          return { code, name: m?.name || "" };
        };

        const teamRegs = (regs || [])
          .filter((r: any) => matchingLeagues.includes(r.league_id))
          .sort((a: any, b: any) => (a.player_rank || 99) - (b.player_rank || 99));
        const teamRule = ruleByCode[String(code || "").toUpperCase()];
        const fallbackSize = teamRule?.team_size ?? DEFAULT_POSITIONS;
        // In flexible team-size mode (e.g. NIL), grow the scorecard to include
        // all registered players (capped at MAX_POSITIONS).
        const flexibleCap = teamRule?.team_size_mode === "flexible"
          ? Math.min(MAX_POSITIONS, Math.max(fallbackSize, teamRegs.length))
          : Math.max(fallbackSize, fixtureWideSize);
        const weekEntries = weekLineups
          .filter((l: any) => matchingLeagues.includes(l.league_id))
          .map((l: any) => ({ position: l.position, memberId: l.club_member_id }));
        const fixtureEntries = (fixtureLineups || [])
          .filter((l: any) => matchingLeagues.includes(l.league_id))
          .map((l: any) => ({ position: l.position, memberId: l.club_member_id }));
        const maxExplicitPos = Math.min(MAX_POSITIONS, Math.max(
          flexibleCap,
          ...weekEntries.map((e) => e.position || 0),
          ...fixtureEntries.map((e) => e.position || 0),
        ));

        // Precedence: per-fixture override → week lineup → registrations.
        const { lineup: lineupIds, originals: originalIds } = resolveLineupPositions({
          fixtureOverrides: fixtureEntries,
          weekLineup: weekEntries,
          registrations: teamRegs.map((r: any) => r.club_member_id),
          maxPositions: MAX_POSITIONS,
          fallbackCount: maxExplicitPos,
        });
        for (let i = 0; i < MAX_POSITIONS; i++) {
          if (lineupIds[i]) slots[i] = buildSlot(lineupIds[i]!);
          if (originalIds[i]) origSlots[i] = buildSlot(originalIds[i]!);
        }

        result[code] = slots;
        originals[code] = origSlots;
      }
      return { lineup: result, originals };
    },
    enabled: !!fixture && !!fixtureId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });

  // (team-size effect moved below leagueRules declaration)


  // (e.g. user returns from Edit Players in another tab/route).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && fixtureId) {
        queryClient.invalidateQueries({ queryKey: ["league-fixture-prefill", fixtureId] });
        queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
        queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [fixtureId, queryClient]);

  // Match has started once any rubber has play, or the result is submitted.
  const fixtureStarted = useMemo(() => {
    const st = String((existingResult as any)?.status || "");
    if (st === "submitted" || st === "completed") return true;
    return (existingMatches || []).some((m: any) => rubberHasPlay(m));
  }, [existingMatches, existingResult]);
  const defaultSlotFor = useCallback((side: "home" | "away", i: number): { code: string; name: string } | undefined => {
    if (!fixture) return undefined;
    const code = side === "home" ? fixture.home_team_code : fixture.away_team_code;
    if ((doublesInfo as any)?.isDoubles) return ((doublesInfo as any).pairsByCode?.[String(code || "").toUpperCase()] || [])[i];
    return ((prefillLineup as any)?.lineup?.[code] || [])[i];
  }, [fixture, doublesInfo, prefillLineup]);
  // Doubles rows: also store player 2 + member links (pair label stays the display name).
  const doublesCols = useCallback((homeName?: string | null, awayName?: string | null) => {
    if (!(doublesInfo as any)?.isDoubles) return {};
    return doublesRubberColumns(homeName, awayName, (doublesInfo as any).memberIdByName || {});
  }, [doublesInfo]);

  // Apply prefill from the captain's Fill-Up Leagues lineup.
  //  - For each position, if real play has been recorded for THAT slot
  //    (scores or forfeit), keep it as-is.
  //  - Otherwise, populate from the captain's latest Fill-Up lineup so
  //    additional slots (e.g. a 5th player added after positions 1-2 were
  //    already scored) appear immediately.
  useEffect(() => {
    if (doublesRubbers > 0) return; // doubles rows are filled from pairs below
    if (!prefillLineup || !fixture) return;
    const lineup = (prefillLineup as any)?.lineup || {};
    const homeSlots = lineup[fixture.home_team_code] || [];
    const awaySlots = lineup[fixture.away_team_code] || [];
    const homeHasAny = homeSlots.some((s: any) => s?.code || s?.name);
    const awayHasAny = awaySlots.some((s: any) => s?.code || s?.name);
    if (!homeHasAny && !awayHasAny) return;

    setPositions((prev) => {
      const next = prev.map((p, i) => {
        const slotHasPlay = (Array.isArray(p.scores) && p.scores.length > 0) || !!p.isForfeit;
        // Prefill only fills genuinely empty sides — a saved reserve (with or
        // without an NSF code) is never overwritten by the default lineup.
        const row = (existingMatches || []).find((r: any) => r.position === i + 1);
        const common = { rowLocked: !!row?.participants_locked_at, matchStarted: fixtureStarted };
        const refreshHome = shouldUseCurrentDefault({ ...common,
          saved: { name: row?.home_player_name || "", code: row?.home_player_code || "" },
          local: { name: p.homeName, code: p.homeCode }, current: homeSlots[i], explicit: row?.home_lineup_explicit });
        const refreshAway = shouldUseCurrentDefault({ ...common,
          saved: { name: row?.away_player_name || "", code: row?.away_player_code || "" },
          local: { name: p.awayName, code: p.awayCode }, current: awaySlots[i], explicit: row?.away_lineup_explicit });
        const home = refreshHome ? { code: homeSlots[i]?.code || "", name: homeSlots[i]?.name || "" } : applyPrefillSlot(
          { code: p.homeCode, name: p.homeName },
          homeSlots[i],
          { slotHasPlay, sourceHasAny: homeHasAny },
        );
        const away = refreshAway ? { code: awaySlots[i]?.code || "", name: awaySlots[i]?.name || "" } : applyPrefillSlot(
          { code: p.awayCode, name: p.awayName },
          awaySlots[i],
          { slotHasPlay, sourceHasAny: awayHasAny },
        );
        return { ...p, homeCode: home.code, homeName: home.name, awayCode: away.code, awayName: away.name };
      });

      if (
        !hasOriginalSnapshot(originalLineupSnapshot) ||
        next.length > Math.max(originalLineupSnapshot?.home.length ?? 0, originalLineupSnapshot?.away.length ?? 0)
      ) {
        setOriginalLineupSnapshot(buildOriginalSnapshot(next));
      }
      return next;
    });
  }, [prefillLineup, existingMatches, fixture, originalLineupSnapshot, positionCount, doublesRubbers, fixtureStarted, positionsLoadTick]);

  // Doubles prefill — each rubber row shows the team's registered PAIR
  // ("Player one & Player two") instead of a single player name.
  useEffect(() => {
    if (!doublesInfo?.isDoubles || !fixture) return;
    const byCode = doublesInfo.pairsByCode || {};
    const homePairs = byCode[String(fixture.home_team_code || "").toUpperCase()] || [];
    const awayPairs = byCode[String(fixture.away_team_code || "").toUpperCase()] || [];
    if (homePairs.length === 0 && awayPairs.length === 0) return;

    setPositions((prev) =>
      prev.map((p, i) => {
        const slotHasPlay = (Array.isArray(p.scores) && p.scores.length > 0) || !!p.isForfeit;
        if (slotHasPlay) return p;
        const home = homePairs[i];
        const away = awayPairs[i];
        const row = (existingMatches || []).find((r: any) => r.position === i + 1);
        const stale = (doublesInfo as any).stalePairNamesByCode || {};
        const common = { rowLocked: !!row?.participants_locked_at, matchStarted: fixtureStarted };
        const useHome = shouldUseCurrentDefault({ ...common,
          saved: { name: row?.home_player_name || "", code: row?.home_player_code || "" },
          local: { name: p.homeName, code: p.homeCode }, current: home,
          explicit: row?.home_lineup_explicit,
          staleDefaults: new Set((stale[String(fixture.home_team_code || "").toUpperCase()] || []).map(normalizeLineupName)) });
        const useAway = shouldUseCurrentDefault({ ...common,
          saved: { name: row?.away_player_name || "", code: row?.away_player_code || "" },
          local: { name: p.awayName, code: p.awayCode }, current: away,
          explicit: row?.away_lineup_explicit,
          staleDefaults: new Set((stale[String(fixture.away_team_code || "").toUpperCase()] || []).map(normalizeLineupName)) });
        return {
          ...p,
          homeName: useHome ? (home?.name || "") : (p.homeName || home?.name || ""),
          homeCode: useHome ? "" : p.homeCode,
          awayName: useAway ? (away?.name || "") : (p.awayName || away?.name || ""),
          awayCode: useAway ? "" : p.awayCode,
        };
      }),
    );
  }, [doublesInfo, fixture, positionCount, existingMatches, fixtureStarted, positionsLoadTick]);



  // (leagueRules fetched above near positionCount declaration)

  // Decide team size from association rules.
  //   - Starts from configured team size and grows to include saved/local lineup rows.
  //   - This prevents 5-player NIL scorecards briefly rendering correctly, then
  //     shrinking back to 4 when saved results or rule metadata refresh later.
  useEffect(() => {
    // Doubles: one row per RUBBER (pair vs pair) — never one row per player.
    if (doublesRubbers > 0) {
      const target = Math.min(
        MAX_POSITIONS,
        Math.max(doublesRubbers, getSavedMaxPosition(existingMatches)),
      );
      setPositionCount((prev) => (prev === target ? prev : target));
      return;
    }
    const homeRule = fixture?.home_team_code ? teamRulesByCode?.[fixture.home_team_code.toUpperCase()] : undefined;
    const awayRule = fixture?.away_team_code ? teamRulesByCode?.[fixture.away_team_code.toUpperCase()] : undefined;
    // Per-league rule wins over the association-wide fallback (which may be
    // "flexible" while individual leagues are fixed at 4 or 5).
    const hasTeamRule = !!(homeRule || awayRule);
    const mode = hasTeamRule
      ? ((homeRule?.team_size_mode ?? awayRule?.team_size_mode) as "fixed" | "flexible")
      : (leagueRules?.team_size_mode ?? "fixed");
    const baseSize = Math.min(
      MAX_POSITIONS,
      Math.max(
        1,
        hasTeamRule
          ? resolveFixtureBaseSize(homeRule, awayRule, mode)
          : (leagueRules?.team_size ?? DEFAULT_POSITIONS),
      ),
    );
    const homeCode = fixture?.home_team_code;
    const awayCode = fixture?.away_team_code;
    const lineup = (prefillLineup as any)?.lineup || {};
    const maxFilled = Math.min(
      MAX_POSITIONS,
      Math.max(baseSize, getSavedMaxPosition(existingMatches), getLineupMaxPosition(lineup, [homeCode, awayCode])),
    );
    setPositionCount((prev) => (prev === maxFilled ? prev : maxFilled));
  }, [fixture, prefillLineup, existingMatches, leagueRules, teamRulesByCode, doublesRubbers]);

  useEffect(() => {
    if (leagueRules) {
      const homeRule = fixture?.home_team_code ? teamRulesByCode?.[fixture.home_team_code.toUpperCase()] : undefined;
      const awayRule = fixture?.away_team_code ? teamRulesByCode?.[fixture.away_team_code.toUpperCase()] : undefined;
      const ppg = homeRule?.points_per_game ?? awayRule?.points_per_game ?? leagueRules.points_per_game;
      if (ppg === 15) setScoringFormat("par15");
      else if (ppg === 11) setScoringFormat("par11");
      if (leagueRules.games_format === "best_of_3") setBestOf(3);
      else if (leagueRules.games_format === "best_of_5") setBestOf(5);
      return;
    }
    // Fallback to saved per-fixture format only when no association rule exists
    if (existingResult?.match_format) {
      const fmt = existingResult.match_format as any;
      if (fmt.scoringFormat) setScoringFormat(fmt.scoringFormat);
      if (fmt.bestOf) setBestOf(fmt.bestOf);
      if (fmt.originalCountAdjustment) {
        setOriginalCountAdj({
          home: Number(fmt.originalCountAdjustment.home) || 0,
          away: Number(fmt.originalCountAdjustment.away) || 0,
        });
      }
    }
  }, [leagueRules, existingResult, fixture, teamRulesByCode]);

  const lookupPlayer = useCallback(async (code: string): Promise<string> => {
    if (!code || code.length < 3) return "";
    const upper = code.toUpperCase();
    // Prefer NSA live roster when available
    const nsa = nsaRosterMap.get(upper);
    if (nsa?.name) return nsa.name;
    const { data } = await supabase.from("platform_league_members" as any).select("first_name, surname").eq("user_code", upper).maybeSingle();
    if (data) return `${(data as any).first_name} ${(data as any).surname}`;
    return "";
  }, [nsaRosterMap]);

  const updatePosition = (idx: number, field: keyof PositionEntry, value: any) => {
    setPositions((prev) => { const next = [...prev]; next[idx] = { ...next[idx], [field]: value }; return next; });
  };

  const checkDuplicateCode = (idx: number, side: "home" | "away", code: string): boolean => {
    if (!code || code.length < 2) return false;
    const upperCode = code.toUpperCase();
    for (let i = 0; i < positions.length; i++) {
      if (i === idx) continue;
      if (positions[i].homeCode.toUpperCase() === upperCode || positions[i].awayCode.toUpperCase() === upperCode) {
        return true;
      }
    }
    const otherCode = side === "home" ? positions[idx].awayCode : positions[idx].homeCode;
    if (otherCode && otherCode.toUpperCase() === upperCode) return true;
    return false;
  };

  const handleCodeBlur = async (idx: number, side: "home" | "away") => {
    const code = side === "home" ? positions[idx].homeCode : positions[idx].awayCode;
    if (checkDuplicateCode(idx, side, code)) {
      toast.error(`Player ${code.toUpperCase()} is already entered in another position`);
      updatePosition(idx, side === "home" ? "homeCode" : "awayCode", "");
      updatePosition(idx, side === "home" ? "homeName" : "awayName", "");
      return;
    }
    const name = await lookupPlayer(code);
    updatePosition(idx, side === "home" ? "homeName" : "awayName", name);
  };

  const setupValid = positions.some((p) => (p.homeCode || p.homeName) && (p.awayCode || p.awayName));

  // Map of currently-assigned NSF codes -> location, for the swap dialog
  const buildInUseMap = useCallback((side: "home" | "away") => {
    const map = new Map<string, { side: "home" | "away"; position: number }>();
    positions.forEach((p, i) => {
      if (p.homeCode) map.set(p.homeCode.toUpperCase(), { side: "home", position: i + 1 });
      if (p.awayCode) map.set(p.awayCode.toUpperCase(), { side: "away", position: i + 1 });
      // Doubles rows store "A & B" with no codes, so also index each player by
      // name — otherwise a sub already used in another pair is never detected.
      ([["home", p.homeName], ["away", p.awayName]] as const).forEach(([sd, nm]) => {
        String(nm || "").split("&").map((x) => x.trim().toLowerCase()).filter(Boolean)
          .forEach((n) => { if (!map.has(`name:${n}`)) map.set(`name:${n}`, { side: sd, position: i + 1 }); });
      });
    });
    return map;
  }, [positions]);

  // Set of all NSF codes currently assigned (used by RosterPanel to disable taken players)
  const assignedCodes = useMemo(() => {
    const s = new Set<string>();
    positions.forEach((p) => {
      if (p.homeCode) s.add(p.homeCode.toUpperCase());
      if (p.awayCode) s.add(p.awayCode.toUpperCase());
    });
    return s;
  }, [positions]);

  // Helper: drop a code from the excluded-for-this-game pool (used when a
  // captain re-adds a previously removed player via roster click / drag).
  const clearFromExcluded = useCallback((side: "home" | "away", code: string) => {
    const upper = (code || "").toUpperCase();
    if (!upper) return;
    setExcludedFromGame((prev) => {
      if (!prev[side][upper]) return prev;
      const nextSide = { ...prev[side] };
      delete nextSide[upper];
      return { ...prev, [side]: nextSide };
    });
  }, []);

  // Click a roster player → fill the next empty position on their side
  const handleRosterAssign = useCallback((side: "home" | "away", player: NsaTeamPlayer) => {
    const codeUpper = (player.code || "").toUpperCase();
    if (!codeUpper) return;
    if (assignedCodes.has(codeUpper)) {
      toast.error(`${player.name} ${player.surname} is already in the lineup`);
      return;
    }
    const fullName = `${player.name || ""} ${player.surname || ""}`.trim();
    const codeKey = side === "home" ? "homeCode" : "awayCode";
    const nameKey = side === "home" ? "homeName" : "awayName";
    setPositions((prev) => {
      const emptyIdx = prev.findIndex((p) => !p[codeKey] && !p[nameKey]);
      if (emptyIdx === -1) {
        toast.error(`All ${side === "home" ? "home" : "visitors"} positions are full`);
        return prev;
      }
      const next = [...prev];
      next[emptyIdx] = { ...next[emptyIdx], [codeKey]: codeUpper, [nameKey]: fullName };
      toast.success(`${fullName} → position ${emptyIdx + 1}`);
      return next;
    });
    clearFromExcluded(side, codeUpper);
  }, [assignedCodes, clearFromExcluded]);

  // Guided "Select players" wizard → replace the whole lineup in one shot.
  const handleWizardApply = useCallback((home: LineupPick[], away: LineupPick[]) => {
    setPositions((prev) => prev.map((p, i) => ({
      ...p,
      homeCode: home[i]?.code || "",
      homeName: home[i]?.name || "",
      awayCode: away[i]?.code || "",
      awayName: away[i]?.name || "",
    })));
    setExcludedFromGame({ home: {}, away: {} });
    toast.success("Lineup updated");
  }, []);

  // Drag a roster player onto a specific H/V slot. If the slot is occupied,
  // the new player overwrites it (the displaced player simply returns to the
  // squad pool — same semantics as the Replace dialog).
  const handleRosterDrop = useCallback((side: "home" | "away", idx: number, code: string, name: string) => {
    const codeUpper = (code || "").toUpperCase();
    if (!codeUpper) return;
    const codeKey = side === "home" ? "homeCode" : "awayCode";
    const nameKey = side === "home" ? "homeName" : "awayName";
    setPositions((prev) => {
      // Already in the lineup somewhere? Move them (swap with target).
      const existingIdx = prev.findIndex((p) => (p[codeKey] || "").toUpperCase() === codeUpper);
      const next = prev.map((p) => ({ ...p }));
      const targetOldCode = next[idx][codeKey];
      const targetOldName = next[idx][nameKey];
      next[idx] = { ...next[idx], [codeKey]: codeUpper, [nameKey]: name };
      if (existingIdx >= 0 && existingIdx !== idx) {
        next[existingIdx] = { ...next[existingIdx], [codeKey]: targetOldCode, [nameKey]: targetOldName };
        toast.success(`${name} → position ${idx + 1} (swapped)`);
      } else {
        toast.success(`${name} → position ${idx + 1}`);
      }
      return next;
    });
    clearFromExcluded(side, codeUpper);
  }, [clearFromExcluded]);

  // Reorder two filled slots on the same side by swapping their players.
  // No substitution is implied — both players are already in the lineup, so
  // the SUB badge / original-player-bonus rules are unaffected.
  const handleSlotReorder = useCallback((side: "home" | "away", fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const codeKey = side === "home" ? "homeCode" : "awayCode";
    const nameKey = side === "home" ? "homeName" : "awayName";
    setPositions((prev) => {
      const next = prev.map((p) => ({ ...p }));
      const aCode = next[fromIdx][codeKey];
      const aName = next[fromIdx][nameKey];
      const bCode = next[toIdx][codeKey];
      const bName = next[toIdx][nameKey];
      next[fromIdx] = { ...next[fromIdx], [codeKey]: bCode, [nameKey]: bName };
      next[toIdx] = { ...next[toIdx], [codeKey]: aCode, [nameKey]: aName };
      toast.success(`Position ${fromIdx + 1} ↔ ${toIdx + 1} swapped`);
      return next;
    });
  }, []);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  );

  const handleDragEnd = useCallback((e: DragEndEvent) => {
    const a = e.active?.data.current as any;
    const o = e.over?.data.current as any;
    if (!a || !o) return;
    // Reorder filled slot → another slot on the SAME side
    if (a.kind === "slot-drag" && o.kind === "slot") {
      if (a.side !== o.side) {
        toast.error(`Can't move a ${a.side} player onto the ${o.side} side`);
        return;
      }
      handleSlotReorder(a.side, a.idx, o.idx);
      return;
    }
    // Roster pick → slot
    if (a.kind !== "roster" || o.kind !== "slot") return;
    if (a.side !== o.side) {
      toast.error(`${a.side === "home" ? "Home" : "Visitor"} player can't go on the ${o.side === "home" ? "home" : "visitor"} side`);
      return;
    }
    handleRosterDrop(o.side, o.idx, a.code, a.name);
  }, [handleRosterDrop, handleSlotReorder]);

  const buildSwappedPositions = useCallback((rows: PositionEntry[], idx: number, side: "home" | "away", c: SwapCandidate, half?: 0 | 1) => {
    const next = rows.map((p) => ({ ...p }));
    const codeUpper = c.code.toUpperCase();
    const candidateNameKey = normalizePlayerName(c.name);
    const targetCodeKey = side === "home" ? "homeCode" : "awayCode";
    const targetNameKey = side === "home" ? "homeName" : "awayName";
    // Doubles half-swap: replace only the chosen player of the pair, keep the partner.
    if (half != null) {
      const pair = splitPairLabelDisplay(next[idx][targetNameKey]);
      if (pair) {
        const outgoing = pair[half];
        const newLabel = half === 0 ? `${c.name} & ${pair[1]}` : `${pair[0]} & ${c.name}`;
        // If the substitute already plays in another pair on this side, move
        // the outgoing player into their old spot so nobody is listed twice.
        // Reserves may deliberately fill two pairs in one match: keep both.
        if (!c.reserve) next.forEach((p, i) => {
          if (i === idx) return;
          const other = splitPairLabelDisplay(p[targetNameKey]);
          if (!other) return;
          const at = other.findIndex((n) => normalizePlayerName(n) === candidateNameKey);
          if (at < 0) return;
          const replaced = at === 0 ? `${outgoing} & ${other[1]}` : `${other[0]} & ${outgoing}`;
          next[i] = { ...next[i], [targetNameKey]: replaced };
        });
        next[idx] = { ...next[idx], [targetNameKey]: newLabel };
        return next;
      }
    }
    let existingIdx = -1;
    let existingSide: "home" | "away" | null = null;
    next.forEach((p, i) => {
      const homeMatches = codeUpper ? p.homeCode.toUpperCase() === codeUpper : normalizePlayerName(p.homeName) === candidateNameKey;
      const awayMatches = codeUpper ? p.awayCode.toUpperCase() === codeUpper : normalizePlayerName(p.awayName) === candidateNameKey;
      if (homeMatches) { existingIdx = i; existingSide = "home"; }
      else if (awayMatches) { existingIdx = i; existingSide = "away"; }
    });
    const targetOldCode = next[idx][targetCodeKey];
    const targetOldName = next[idx][targetNameKey];
    next[idx] = { ...next[idx], [targetCodeKey]: codeUpper, [targetNameKey]: c.name };
    if (existingIdx >= 0 && existingSide === side && existingIdx !== idx) {
      const oldCodeKey = existingSide === "home" ? "homeCode" : "awayCode";
      const oldNameKey = existingSide === "home" ? "homeName" : "awayName";
      next[existingIdx] = { ...next[existingIdx], [oldCodeKey]: targetOldCode, [oldNameKey]: targetOldName };
    } else if (existingIdx >= 0 && existingSide && existingSide !== side) {
      const oldCodeKey = existingSide === "home" ? "homeCode" : "awayCode";
      const oldNameKey = existingSide === "home" ? "homeName" : "awayName";
      next[existingIdx] = { ...next[existingIdx], [oldCodeKey]: "", [oldNameKey]: "" };
    }
    return next;
  }, []);

  /**
   * Persist the captain-confirmed players for every position.
   *
   * Runs for ANY lineup edit (not only after "Complete Setup") — previously a
   * reserve swap made before setup was saved existed only in local state and
   * was silently replaced by the default lineup on the next page load.
   * NEVER writes scores/winner: another captain may be marking live.
   */
  const persistLineupPlayers = useCallback(async (rows: PositionEntry[], opts?: { silent?: boolean }) => {
    if (!fixtureId || !user) return false;
    try {
      // Stale-write detection: what does the server hold right now?
      const { data: serverRows } = await supabase
        .from("league_match_results" as any)
        .select("position, home_player_code, home_player_name, away_player_code, away_player_name")
        .eq("fixture_id", fixtureId);
      const changedElsewhere = lineupDiffers(
        positionsAtLoadRef.current ?? [],
        (serverRows || []) as any[],
      );

      const stamp = new Date().toISOString();
      const setBy = activeMember?.id || user.id;
      for (let i = 0; i < rows.length; i++) {
        const p = rows[i];
        if (!p.homeCode && !p.awayCode && !p.homeName && !p.awayName) continue;
        const { error } = await supabase.from("league_match_results" as any).upsert({
          fixture_id: fixtureId, position: i + 1,
          home_player_code: p.homeCode.toUpperCase(),
          away_player_code: p.awayCode.toUpperCase(),
          home_player_name: p.homeName,
          away_player_name: p.awayName,
          ...doublesCols(p.homeName, p.awayName),
          updated_at: stamp,
          lineup_set_by: setBy,
          lineup_set_at: stamp,
          home_lineup_explicit: sideIsExplicit({ code: p.homeCode, name: p.homeName }, defaultSlotFor("home", i)),
          away_lineup_explicit: sideIsExplicit({ code: p.awayCode, name: p.awayName }, defaultSlotFor("away", i)),
        } as any, { onConflict: "fixture_id,position" });
        if (error) throw error;
      }
      // Fixture-level confirmation stamp — update only, so we never create or
      // overwrite the result row's status/scores.
      await supabase
        .from("league_fixture_results" as any)
        .update({ lineup_confirmed_by: setBy, lineup_confirmed_at: stamp } as any)
        .eq("fixture_id", fixtureId);

      setLineupSavedAt(stamp);
      positionsAtLoadRef.current = rows.map((p) => ({ ...p }));
      queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      if (changedElsewhere && !opts?.silent) {
        toast.warning("Someone else had changed this lineup — your version is now saved.");
      }
      return true;
    } catch (e: any) {
      console.error("Lineup persist failed", e);
      if (!opts?.silent) toast.error(e?.message || "Could not save the lineup — please retry");
      return false;
    }
  }, [fixtureId, user, activeMember?.id, queryClient, defaultSlotFor, doublesCols]);

  const handleSwap = useCallback(async (c: SwapCandidate, half?: 0 | 1) => {
    if (!swapTarget) return;
    const { idx, side, correction } = swapTarget;
    const updatedPositionsForSave = buildSwappedPositions(positions, idx, side, c, half);

    setPositions(updatedPositionsForSave);
    setSwapTarget(null);

    // ---- Post-play admin correction ----------------------------------
    // The rubber has already been played: scores stay exactly as they are.
    // Only the recorded player identity changes, through an audited RPC.
    // Bonus points / totals are then recalculated and saved by the admin
    // from the "corrected totals" banner in the summary.
    if (correction) {
      const p = updatedPositionsForSave[idx];
      const newCode = (side === "home" ? p.homeCode : p.awayCode) || "";
      const newName = (side === "home" ? p.homeName : p.awayName) || "";
      const { error } = await (supabase as any).rpc("admin_correct_rubber_participant", {
        p_fixture_id: fixtureId,
        p_position: idx + 1,
        p_side: side,
        p_player_code: newCode.toUpperCase(),
        p_player_name: newName,
        p_reason: "Club admin post-play correction",
      });
      if (error) {
        toast.error(error.message || "Could not correct the recorded player");
        setPositions(positions);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      toast.success("Player corrected — review and save the recalculated points below");
      return;
    }

    const ok = await persistLineupPlayers(updatedPositionsForSave);
    if (ok) toast.success("Player swapped and lineup saved");
    else toast.success("Player swapped — save the setup to keep this change");
  }, [swapTarget, positions, buildSwappedPositions, persistLineupPlayers, fixtureId, queryClient]);


  const handleClearSlot = useCallback((idx: number, side: "home" | "away") => {
    // Capture the player BEFORE clearing so we can park them in the
    // "Removed for this game" pool — preventing accidental re-selection
    // from the NSA squad (which would trigger SUB tracking).
    const pos = positions[idx];
    const code = side === "home" ? pos?.homeCode : pos?.awayCode;
    const name = side === "home" ? pos?.homeName : pos?.awayName;
    const codeUpper = (code || "").toUpperCase();
    if (codeUpper) {
      setExcludedFromGame((prev) => ({
        ...prev,
        [side]: { ...prev[side], [codeUpper]: name || codeUpper },
      }));
    }
    updatePosition(idx, side === "home" ? "homeCode" : "awayCode", "");
    updatePosition(idx, side === "home" ? "homeName" : "awayName", "");
  }, [positions]);

  // Restore a previously-excluded player back to the NSA squad pool so the
  // captain can pick them again. Does NOT auto-place them in a slot.
  const restoreExcluded = useCallback((side: "home" | "away", code: string) => {
    clearFromExcluded(side, code);
  }, [clearFromExcluded]);


  // ---- Never let a score write clobber the saved lineup. ----
  // Score/live-rally upserts historically carried player codes from local
  // state, so a device holding a stale lineup could silently re-apply the
  // original players over a newer reserve swap. The server row is the
  // authority: only send player fields when the server has none yet (i.e. we
  // are materialising the row for the first time).
  const playerFieldsForScoreWrite = useCallback(async (
    posIdx: number,
    p: { homeCode?: string; awayCode?: string; homeName?: string; awayName?: string } | null | undefined,
  ): Promise<Record<string, string | null>> => {
    const fields = {
      home_player_code: (p?.homeCode || "").toUpperCase(),
      away_player_code: (p?.awayCode || "").toUpperCase(),
      home_player_name: p?.homeName || "",
      away_player_name: p?.awayName || "",
    };
    if (!fixtureId) return fields;
    const { data } = await supabase
      .from("league_match_results" as any)
      .select("home_player_code,away_player_code,home_player_name,away_player_name")
      .eq("fixture_id", fixtureId)
      .eq("position", posIdx + 1)
      .maybeSingle();
    const row = data as any;
    const serverHasPlayers = !!row && !!(
      row.home_player_code || row.home_player_name || row.away_player_code || row.away_player_name
    );
    return serverHasPlayers ? {} : { ...fields, ...doublesCols(fields.home_player_name, fields.away_player_name) };
  }, [fixtureId, doublesCols]);

  // ---- Auto-save a single position's FINISHED game scores to DB.
  // Always clears `current_game` (the in-progress rally is over once a game ends).
  // Only sets `winner` when the rubber is truly decided — never from mid-match counts.
  const persistPositionScores = useCallback(async (posIdx: number, updatedPos: PositionEntry) => {
    if (!fixtureId || !user) return;
    try {
      let hw = 0, aw = 0;
      for (const s of updatedPos.scores) { if (s.home > s.away) hw++; else if (s.away > s.home) aw++; }
      const gamesToWin = bestOf === 5 ? 3 : 2;
      const matchDecided = hw >= gamesToWin || aw >= gamesToWin;
      const explicitWinner = matchDecided ? (hw > aw ? "home" : "away") : null;
      // ---- Unfreeze a completed rubber so edits actually persist. ----
      // A DB trigger (freeze_completed_rubber) silently reverts game_scores
      // when OLD.winner IS NOT NULL and NEW.winner IS NOT NULL. To allow a
      // captain/admin to correct a previously-completed rubber, we first
      // clear the winner — then the upsert below sets the new scores and
      // recomputes the winner.
      await supabase
        .from("league_match_results" as any)
        .update({ winner: null } as any)
        .eq("fixture_id", fixtureId)
        .eq("position", posIdx + 1);
      const playerFields = await playerFieldsForScoreWrite(posIdx, updatedPos);
      await supabase.from("league_match_results" as any).upsert({
        fixture_id: fixtureId, position: posIdx + 1,
        ...playerFields,
        game_scores: updatedPos.scores, home_games_won: hw, away_games_won: aw,
        winner: updatedPos.isForfeit
          ? (updatedPos.forfeitSide === "home" ? "away" : "home")
          : explicitWinner,
        is_forfeit: !!updatedPos.isForfeit,
        forfeit_side: updatedPos.forfeitSide ?? null,
        current_game: null,
        updated_at: new Date().toISOString(),
      } as any, { onConflict: "fixture_id,position" });
      // Also update fixture result summary
      queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
      queryClient.invalidateQueries({ queryKey: ["league-fixture-results"] });
      queryClient.invalidateQueries({ queryKey: ["assoc-fixture-results"] });
    } catch (err: any) {
      console.error("Auto-save failed:", err);
    }
  }, [fixtureId, user, queryClient, bestOf, playerFieldsForScoreWrite]);


  // ---- Persist only the IN-PROGRESS rally (e.g. 7-3 in the current game).
  // Writes to `current_game` column so realtime viewers see live points without
  // the row ever looking "completed" to the refetch logic.
  const persistCurrentGame = useCallback(async (posIdx: number, current: { home: number; away: number } | null, completedScores: Array<{ home: number; away: number }> = []) => {
    if (!fixtureId || !user) return;
    try {
      // Upsert, not update: if setup rows were not created yet or another
      // device is joining mid-rubber, the live rally must still materialise on
      // the team scorecard immediately.
      const pos = positions[posIdx];
      let hw = 0, aw = 0;
      for (const s of completedScores) { if (s.home > s.away) hw++; else if (s.away > s.home) aw++; }
      const playerFields = await playerFieldsForScoreWrite(posIdx, pos);
      await supabase.from("league_match_results" as any).upsert({
        fixture_id: fixtureId,
        position: posIdx + 1,
        ...playerFields,
        game_scores: completedScores,
        home_games_won: hw,
        away_games_won: aw,
        current_game: current,
        updated_at: new Date().toISOString(),
      } as any, { onConflict: "fixture_id,position" });
    } catch (err) {
      console.error("Live-rally save failed:", err);
    }
  }, [fixtureId, user, positions, playerFieldsForScoreWrite]);

  // ---- Mark a position as a forfeit (player unavailable) ----
  // Awards the non-forfeiting side 3 clean games (15-0, 15-0, 15-0) and applies a
  // penalty of FORFEIT_PENALTY_POINTS to the forfeiting team in the summary.
  const markForfeit = useCallback((posIdx: number, side: "home" | "away") => {
    const winningGame = side === "home"
      ? { home: 0, away: 15 }   // home forfeits → away wins each game 15-0
      : { home: 15, away: 0 };
    const games = bestOf === 5 ? 3 : 2; // win majority of best-of
    const scores = Array.from({ length: games }, () => ({ ...winningGame }));
    const current = positions[posIdx];
    // If the forfeiting side has no player listed, fill with a "—" placeholder so
    // the row still persists and shows the no-show clearly.
    const updatedPos: PositionEntry = {
      ...current,
      homeCode: side === "home" && !current.homeCode ? "—" : current.homeCode,
      homeName: side === "home" && !current.homeName ? "No player" : current.homeName,
      awayCode: side === "away" && !current.awayCode ? "—" : current.awayCode,
      awayName: side === "away" && !current.awayName ? "No player" : current.awayName,
      scores,
      completed: true,
      isForfeit: true,
      forfeitSide: side,
    };
    setPositions((prev) => { const next = [...prev]; next[posIdx] = updatedPos; return next; });
    persistPositionScores(posIdx, updatedPos);
    toast.success(`Position ${posIdx + 1} forfeited — ${side === "home" ? "away" : "home"} team awarded a clean sweep`);
  }, [positions, bestOf, persistPositionScores]);

  // ---- Undo a forfeit: clears scores, completion, and forfeit flags so the
  // position can be played/marked normally again. ----
  const undoForfeit = useCallback((posIdx: number) => {
    const current = positions[posIdx];
    if (!current?.isForfeit) return;
    const updatedPos: PositionEntry = {
      ...current,
      // Clear placeholder "—"/"No player" entries inserted by markForfeit
      homeCode: current.homeCode === "—" ? "" : current.homeCode,
      homeName: current.homeName === "No player" ? "" : current.homeName,
      awayCode: current.awayCode === "—" ? "" : current.awayCode,
      awayName: current.awayName === "No player" ? "" : current.awayName,
      scores: [],
      completed: false,
      isForfeit: false,
      forfeitSide: null,
    };
    setPositions((prev) => { const next = [...prev]; next[posIdx] = updatedPos; return next; });
    persistPositionScores(posIdx, updatedPos);
    toast.success(`Position ${posIdx + 1} forfeit undone`);
  }, [positions, persistPositionScores]);

  // ---- Clear scores for a completed (non-forfeit) position so it can be re-entered. ----
  const clearScores = useCallback((posIdx: number) => {
    const current = positions[posIdx];
    if (!current) return;
    const updatedPos: PositionEntry = {
      ...current,
      scores: [],
      completed: false,
      isForfeit: false,
      forfeitSide: null,
    };
    setPositions((prev) => { const next = [...prev]; next[posIdx] = updatedPos; return next; });
    persistPositionScores(posIdx, updatedPos);
    toast.success(`Position ${posIdx + 1} scores cleared`);
  }, [positions, persistPositionScores]);


  // ---- Reset to default league players (clears Edit Players overrides) ----
  const handleResetToDefault = async () => {
    if (!fixtureId || !fixture) return;
    const hasRecordedPlay =
      Array.isArray(existingMatches) &&
      existingMatches.some((m: any) => (Array.isArray(m.game_scores) && m.game_scores.length > 0) || !!m.is_forfeit);
    if (hasRecordedPlay) {
      toast.error("Cannot reset — scores have already been recorded.");
      return;
    }
    if (!window.confirm("Reset both teams to the default league allocation? This will discard any reserve swaps for this fixture.")) return;
    try {
      // 1) Wipe per-fixture lineup overrides so prefill rebuilds from week/regs.
      await (supabase as any).from("league_fixture_lineups").delete().eq("fixture_id", fixtureId);
      // 2) Wipe any saved setup placeholders so reserves don't re-load.
      await (supabase as any).from("league_match_results").delete().eq("fixture_id", fixtureId);
      // 3) Reset snapshot so it rebuilds from the fresh defaults.
      setOriginalLineupSnapshot(null);
      // 4) Apply originals immediately from cached prefill.
      const originalsMap = (prefillLineup as any)?.originals || {};
      const homeOrig = originalsMap[fixture.home_team_code] || [];
      const awayOrig = originalsMap[fixture.away_team_code] || [];
      setPositions((prev) => prev.map((p, i) => ({
        ...p,
        homeCode: (homeOrig[i]?.code || "").toString().toUpperCase(),
        homeName: homeOrig[i]?.name || "",
        awayCode: (awayOrig[i]?.code || "").toString().toUpperCase(),
        awayName: awayOrig[i]?.name || "",
        scores: [],
        completed: false,
        isForfeit: false,
        forfeitSide: null,
      })));
      // 5) Refetch authoritative lineup data.
      await queryClient.invalidateQueries({ queryKey: ["league-fixture-prefill", fixtureId] });
      await queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      await queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
      toast.success("Reset to default league players");
    } catch (e: any) {
      toast.error(e?.message || "Failed to reset");
    }
  };

  // ---- Save Setup (persist player data without submitting results) ----
  const handleSaveSetup = useCallback(async (overridePositions?: PositionEntry[]) => {
    if (!fixtureId || !user) return;
    const positionsToSave = overridePositions ?? positions;
    setSavingSetup(true);
    try {
      const setupOriginalSnapshot = hasOriginalSnapshot(originalLineupSnapshot)
        ? originalLineupSnapshot!
        : buildOriginalSnapshot(positionsToSave);
      if (!hasOriginalSnapshot(originalLineupSnapshot)) setOriginalLineupSnapshot(setupOriginalSnapshot);
      for (let i = 0; i < positionsToSave.length; i++) {
        const pos = positionsToSave[i];
        if (!pos.homeCode && !pos.awayCode && !pos.homeName && !pos.awayName) continue;
        // Compute winner + games-won from scores so a setup-save never wipes
        // out a previously-decided rubber's winner column (which would hide
        // the per-row G/P totals on the scorecard).
        let hw = 0, aw = 0;
        for (const s of pos.scores) { if (s.home > s.away) hw++; else if (s.away > s.home) aw++; }
        const gamesToWin = bestOf === 5 ? 3 : 2;
        const decided = hw >= gamesToWin || aw >= gamesToWin;
        const computedWinner = pos.isForfeit
          ? (pos.forfeitSide === "home" ? "away" : "home")
          : (decided ? (hw > aw ? "home" : "away") : null);
        const { error } = await supabase.from("league_match_results" as any).upsert({
          fixture_id: fixtureId, position: i + 1,
          home_player_code: pos.homeCode.toUpperCase(), away_player_code: pos.awayCode.toUpperCase(),
          home_player_name: pos.homeName, away_player_name: pos.awayName,
          home_lineup_explicit: sideIsExplicit({ code: pos.homeCode, name: pos.homeName }, defaultSlotFor("home", i)),
          away_lineup_explicit: sideIsExplicit({ code: pos.awayCode, name: pos.awayName }, defaultSlotFor("away", i)),
          ...doublesCols(pos.homeName, pos.awayName),
          updated_at: new Date().toISOString(),
          game_scores: dropEmptyGames(pos.scores), home_games_won: hw, away_games_won: aw,
          winner: computedWinner,
          is_forfeit: !!pos.isForfeit,
          forfeit_side: pos.forfeitSide ?? null,
        } as any, { onConflict: "fixture_id,position" });
        if (error) throw error;
      }
      // Guardrail: remove any stale match rows beyond the configured team size
      // (e.g. a phantom 5th player left over from a captain editing mistake).
      await (supabase as any)
        .from("league_match_results")
        .delete()
        .eq("fixture_id", fixtureId)
        .gt("position", positionsToSave.length);
      // Never let a setup-save blank an authoritative submitted result: once a
      // fixture has been submitted/completed, only refresh the format snapshot.
      const savedStatus = String((existingResult as any)?.status || "");
      const isAuthoritative = savedStatus === "submitted" || savedStatus === "completed";
      const { error: sumErr } = isAuthoritative
        ? await supabase.from("league_fixture_results" as any)
            .update({
              match_format: {
                ...(((existingResult as any)?.match_format as any) || {}),
                scoringFormat, bestOf, originalLineupSnapshot: setupOriginalSnapshot,
              },
            } as any)
            .eq("fixture_id", fixtureId)
        : await supabase.from("league_fixture_results" as any).upsert({
            fixture_id: fixtureId,
            home_total_games: 0, away_total_games: 0,
            home_bonus_points: 0, away_bonus_points: 0,
            home_total_points: 0, away_total_points: 0,
            winner: null, status: "setup",
            submitted_by: user.id,
            match_format: { scoringFormat, bestOf, originalLineupSnapshot: setupOriginalSnapshot },
          } as any, { onConflict: "fixture_id" });
      if (sumErr) throw sumErr;
      queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
      queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      toast.success("Setup saved! You can now mark games.");
      editingLineupRef.current = false;
      setSetupDone(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to save setup");
    } finally {
      setSavingSetup(false);
    }
  }, [fixtureId, user, positions, originalLineupSnapshot, scoringFormat, bestOf, queryClient, existingResult, defaultSlotFor]);

  // ---- Marker ----
  const buildMarkerConfigForPosition = useCallback((posIdx: number): MarkerConfig | null => {
    const pos = positions[posIdx];
    if (!pos || !fixtureId) return null;
    // Always derive from association rules when present so Super Admin's
    // configured format wins over any stale local state.
    const homeRule = fixture?.home_team_code ? teamRulesByCode?.[fixture.home_team_code.toUpperCase()] : undefined;
    const awayRule = fixture?.away_team_code ? teamRulesByCode?.[fixture.away_team_code.toUpperCase()] : undefined;
    // The association-scoped rules row is authoritative; team rows are
    // mirrors (often holding defaults) and only fill gaps.
    const effectivePpg = leagueRules?.points_per_game ?? homeRule?.points_per_game ?? awayRule?.points_per_game;
    const effectiveFormat = effectivePpg === 15 ? "par15"
      : effectivePpg === 11 ? "par11"
      : scoringFormat;
    const effectiveBestOf = leagueRules?.games_format === "best_of_5" ? 5
      : leagueRules?.games_format === "best_of_3" ? 3
      : bestOf;
    // win_by 1 = sudden death at deuce; anything else plays win-by-2.
    const effectiveWinBy = leagueRules?.win_by ?? homeRule?.win_by ?? awayRule?.win_by ?? 2;
    const deuceRule: MarkerConfig["deuceRule"] = effectiveWinBy <= 1 ? "sudden_death" : "win_by_2";
    // Doubles rubber: both sides hold a "Name & Name" pair label. Pass both
    // players so the marker can guide the actual server (never just the first name).
    const pairA = doublesRubbers > 0 ? splitPairLabelDisplay(pos.homeName) : null;
    const pairB = doublesRubbers > 0 ? splitPairLabelDisplay(pos.awayName) : null;
    const doublesServing = pairA && pairB
      ? { method: parseServingMethod((leagueRules as any)?.doubles_serving_method), pairA, pairB }
      : undefined;
    return {
      doublesServing,
      playerA: { name: pos.homeName || pos.homeCode, number: pos.homeCode, club: fixture?.home_team_code || "" },
      playerB: { name: pos.awayName || pos.awayCode, number: pos.awayCode, club: fixture?.away_team_code || "" },
      isDoubles: false, matchType: "league", scoringFormat: effectiveFormat, bestOf: effectiveBestOf, deuceRule,
      source: "league", sourceId: fixtureId,
      sourcePosition: posIdx + 1,
    };
  }, [positions, fixture, fixtureId, scoringFormat, bestOf, leagueRules, teamRulesByCode, doublesRubbers]);

  const startMarking = (posIdx: number) => {
    const pos = positions[posIdx];
    const homeOk = !!(pos.homeCode || pos.homeName);
    const awayOk = !!(pos.awayCode || pos.awayName);
    if (!homeOk || !awayOk) { toast.error("Both players required"); return; }
    // Soft lock check: if another captain is actively marking this position
    // (heartbeat < 60s), confirm before taking over.
    const lockKey = `${fixtureId}|${posIdx + 1}`;
    const existing = markerLocks[lockKey];
    const isFresh = markerLocksFresh.has(lockKey);
    if (existing && isFresh && existing.user_id !== user?.id) {
      const ok = window.confirm(`${existing.user_name} is currently marking position ${posIdx + 1}. Take over?`);
      if (!ok) return;
    }
    const config = buildMarkerConfigForPosition(posIdx);
    if (config) clearMarkerStateForSession(getMarkerSessionKeys(config));
    setResumableMarker(null);
    setActiveMarker(posIdx);
  };

  const markerConfig = useMemo((): MarkerConfig | null => {
    if (activeMarker === null) return null;
    return buildMarkerConfigForPosition(activeMarker);
  }, [activeMarker, buildMarkerConfigForPosition]);

  useEffect(() => {
    if (!setupDone || activeMarker !== null) return;
    const idx = positions.findIndex((pos, posIdx) => {
      if (pos.completed || !pos.homeCode || !pos.awayCode) return false;
      const config = buildMarkerConfigForPosition(posIdx);
      return !!config && hasMarkerStateForSession(getMarkerSessionKeys(config));
    });
    setResumableMarker(idx >= 0 ? idx : null);
  }, [setupDone, activeMarker, positions, buildMarkerConfigForPosition]);

  const handleMarkerComplete = useCallback((result: { games: GameScore[]; winnerId: "a" | "b"; durationSeconds: number }) => {
    if (activeMarker === null) return;
    // Cancel any pending debounced live-rally write so a stale rally
    // (e.g. 4-10 just before an 11-4 winner) cannot clobber the finalised
    // game by re-setting current_game after persistPositionScores cleared it.
    if (liveScoreTimerRef.current) { clearTimeout(liveScoreTimerRef.current); liveScoreTimerRef.current = null; }
    const scores = result.games.map((g) => ({ home: g.a, away: g.b }));
    const updatedPos = { ...positions[activeMarker], scores, completed: true, currentGame: null };
    setPositions((prev) => { const next = [...prev]; next[activeMarker] = updatedPos; return next; });
    // Auto-save to DB
    persistPositionScores(activeMarker, updatedPos);
    toast.success(`Position ${activeMarker + 1} complete!`);
    setActiveMarker(null);
  }, [activeMarker, positions, persistPositionScores]);

  // ---- Manual ----
  const addGame = (posIdx: number) => {
    setPositions((prev) => { const next = [...prev]; next[posIdx] = { ...next[posIdx], scores: [...next[posIdx].scores, { home: 0, away: 0 }] }; return next; });
  };
  const updateScore = (posIdx: number, gameIdx: number, side: "home" | "away", val: number) => {
    setPositions((prev) => { const next = [...prev]; const scores = [...next[posIdx].scores]; scores[gameIdx] = { ...scores[gameIdx], [side]: val }; next[posIdx] = { ...next[posIdx], scores }; return next; });
  };
  const removeGame = (posIdx: number, gameIdx: number) => {
    setPositions((prev) => { const next = [...prev]; next[posIdx] = { ...next[posIdx], scores: next[posIdx].scores.filter((_, i) => i !== gameIdx) }; return next; });
  };

  // ---- Summary ----
  const summary = useMemo(() => {
    let homeTotalGames = 0, awayTotalGames = 0;
    let homeMatchWins = 0, awayMatchWins = 0;
    let homePenaltyPoints = 0, awayPenaltyPoints = 0;
    let homeAllPoints = 0, awayAllPoints = 0;
    const posResults: { homeWins: number; awayWins: number }[] = [];
    for (const pos of positions) {
      let hw = 0, aw = 0;
      for (const s of pos.scores) {
        if (s.home > s.away) hw++; else if (s.away > s.home) aw++;
        homeAllPoints += s.home; awayAllPoints += s.away;
      }
      homeTotalGames += hw; awayTotalGames += aw;
      if (hw > aw) homeMatchWins++; else if (aw > hw) awayMatchWins++;
      posResults.push({ homeWins: hw, awayWins: aw });
      if (pos.isForfeit && pos.forfeitSide === "home") homePenaltyPoints += FORFEIT_PENALTY_POINTS;
      if (pos.isForfeit && pos.forfeitSide === "away") awayPenaltyPoints += FORFEIT_PENALTY_POINTS;
    }

    // Determine fixture winner: match wins → games → total points (NIL/NSA tiebreak)
    let fixtureWinner: "home" | "away" | "draw";
    if (homeMatchWins > awayMatchWins) fixtureWinner = "home";
    else if (awayMatchWins > homeMatchWins) fixtureWinner = "away";
    else if (homeTotalGames > awayTotalGames) fixtureWinner = "home";
    else if (awayTotalGames > homeTotalGames) fixtureWinner = "away";
    else if (homeAllPoints > awayAllPoints) fixtureWinner = "home";
    else if (awayAllPoints > homeAllPoints) fixtureWinner = "away";
    else fixtureWinner = "draw";

    // Match-result bonus (per association rules; defaults: per_match, value 1, no share)
    // - fixed_winner : flat bonusValue to fixture winner only
    // - per_match    : winning team gets bonusValue × rubbers they won (NSA rule); loser 0
    // - per_game_won : each side gets bonusValue × games they won
    const mode = leagueRules?.bonus_points_mode ?? "per_match";
    const bonusValue = leagueRules?.bonus_points_value ?? 1;
    const shareOnTie = !!leagueRules?.share_bonus_on_tie;
    let homeMatchBonus = 0, awayMatchBonus = 0;
    if (mode === "fixed_winner") {
      if (fixtureWinner === "home") homeMatchBonus = bonusValue;
      else if (fixtureWinner === "away") awayMatchBonus = bonusValue;
      else if (shareOnTie) { homeMatchBonus = bonusValue / 2; awayMatchBonus = bonusValue / 2; }
    } else if (mode === "per_match") {
      if (fixtureWinner === "home") homeMatchBonus = homeMatchWins * bonusValue;
      else if (fixtureWinner === "away") awayMatchBonus = awayMatchWins * bonusValue;
      else if (shareOnTie) {
        homeMatchBonus = (homeMatchWins * bonusValue) / 2;
        awayMatchBonus = (awayMatchWins * bonusValue) / 2;
      }
    } else if (mode === "per_game_won") {
      homeMatchBonus = homeMatchWins * bonusValue;
      awayMatchBonus = awayMatchWins * bonusValue;
    }

    // Original-player bonus (NIL): only registered permanent squad members qualify.
    // Subs/replacements never earn this bonus, regardless of snapshots or prior saves.
    const opbEnabled = !!leagueRules?.original_player_bonus_enabled;
    const opbValue = leagueRules?.original_player_bonus_value ?? 0;
    const homeTeamCode = fixture?.home_team_code || "";
    const awayTeamCode = fixture?.away_team_code || "";
    const originalsMap = (prefillLineup as any)?.originals || {};
    const fallbackOriginalCodes = (teamCode: string) =>
      (originalsMap[teamCode] || []).map((s: any) => normalizePlayerCode(s.code)).filter(Boolean);
    const fallbackOriginalNames = (teamCode: string) =>
      (originalsMap[teamCode] || []).map((s: any) => normalizePlayerName(s.name)).filter(Boolean);
    // SNAPSHOT-FIRST: once a fixture has been saved, the captain's permanent
    // squad at that moment is frozen in match_format.permanentSquadSnapshot.
    // We use that for bonus + SUB calcs forever after, so later registration
    // changes (promoting a reserve, removing a player) don't retroactively
    // change who counts as an "original" player for historical fixtures.
    // Re-edits to scores keep using the same snapshot.
    const savedSquad = (existingResult?.match_format as any)?.permanentSquadSnapshot as
      | { home?: { codes?: string[]; names?: string[] }; away?: { codes?: string[]; names?: string[] } }
      | undefined;
    const homePermanentSquad = (savedSquad?.home?.codes && savedSquad.home.codes.length > 0)
      ? savedSquad.home.codes.map(normalizePlayerCode).filter(Boolean)
      : fallbackOriginalCodes(homeTeamCode);
    const awayPermanentSquad = (savedSquad?.away?.codes && savedSquad.away.codes.length > 0)
      ? savedSquad.away.codes.map(normalizePlayerCode).filter(Boolean)
      : fallbackOriginalCodes(awayTeamCode);
    const homePermanentSquadNames = (savedSquad?.home?.names && savedSquad.home.names.length > 0)
      ? savedSquad.home.names.map(normalizePlayerName).filter(Boolean)
      : fallbackOriginalNames(homeTeamCode);
    const awayPermanentSquadNames = (savedSquad?.away?.names && savedSquad.away.names.length > 0)
      ? savedSquad.away.names.map(normalizePlayerName).filter(Boolean)
      : fallbackOriginalNames(awayTeamCode);
    // DOUBLES: bonus per original pair (both players together), using the
    // pairs official on the fixture date — frozen into the snapshot on first save.
    const isDoublesCard = !!doublesInfo?.isDoubles;
    const liveKeys = (doublesInfo as any)?.pairKeysByCode || {};
    const homePairKeys: string[] = (savedSquad as any)?.home?.pairs?.length
      ? (savedSquad as any).home.pairs : (liveKeys[homeTeamCode.toUpperCase()] || []);
    const awayPairKeys: string[] = (savedSquad as any)?.away?.pairs?.length
      ? (savedSquad as any).away.pairs : (liveKeys[awayTeamCode.toUpperCase()] || []);
    const homeOriginalCountRaw = isDoublesCard
      ? countOriginalPairs(positions.map((p) => p.homeName), homePairKeys)
      : countEligibleOriginalPlayers(positions, "home", homePermanentSquad, homePermanentSquadNames);
    const awayOriginalCountRaw = isDoublesCard
      ? countOriginalPairs(positions.map((p) => p.awayName), awayPairKeys)
      : countEligibleOriginalPlayers(positions, "away", awayPermanentSquad, awayPermanentSquadNames);
    // Admin manual delta (e.g. recorded player didn't actually play; an unlisted sub stepped in).
    const homeOriginalCount = Math.max(0, homeOriginalCountRaw + (originalCountAdj.home || 0));
    const awayOriginalCount = Math.max(0, awayOriginalCountRaw + (originalCountAdj.away || 0));
    const homeOriginalBonus = opbEnabled ? homeOriginalCount * opbValue : 0;
    const awayOriginalBonus = opbEnabled ? awayOriginalCount * opbValue : 0;

    const homeBonusPoints = homeMatchBonus + homeOriginalBonus;
    const awayBonusPoints = awayMatchBonus + awayOriginalBonus;
    const homeTotal = homeTotalGames + homeBonusPoints - homePenaltyPoints;
    const awayTotal = awayTotalGames + awayBonusPoints - awayPenaltyPoints;

    return {
      homeTotalGames, awayTotalGames,
      homeBonusPoints, awayBonusPoints,
      homeMatchBonus, awayMatchBonus,
      homeOriginalBonus, awayOriginalBonus,
      homeOriginalCount, awayOriginalCount,
      homePenaltyPoints, awayPenaltyPoints,
      homeAllPoints, awayAllPoints,
      homeTotal, awayTotal,
      winner: fixtureWinner,
      posResults,
      opbEnabled, opbValue,
      bonusMode: mode,
      // Expose the squad arrays used by THIS calc so handleSubmit can persist
      // them verbatim into match_format on first save (then freeze forever).
      _homePermanentSquadCodes: homePermanentSquad,
      _awayPermanentSquadCodes: awayPermanentSquad,
      _homePermanentSquadNames: homePermanentSquadNames,
      _awayPermanentSquadNames: awayPermanentSquadNames,
      _homePairKeys: isDoublesCard ? homePairKeys : [],
      _awayPairKeys: isDoublesCard ? awayPairKeys : [],
      _hadSavedSquad: !!(savedSquad?.home?.codes?.length || savedSquad?.away?.codes?.length
        || savedSquad?.home?.names?.length || savedSquad?.away?.names?.length),
    };
  }, [positions, leagueRules, prefillLineup, fixture, originalLineupSnapshot, existingResult, originalCountAdj, doublesInfo]);

  // ---- Submit ----
  const handleSubmit = async () => {
    if (!fixtureId || !user) return;
    // GUARD: if the league awards an original-player bonus, the snapshot of
    // who counts as "original" depends on prefillLineup (week lineup +
    // registrations). If that query hasn't resolved yet, OPB silently saves
    // as 0 and the standings post short by the OPB amount (bug seen in NIL).
    // Block submission until prefill data is loaded.
    if (!!leagueRules?.original_player_bonus_enabled && !prefillFetched) {
      toast.error("Still loading team lineup — please wait a moment and try again.");
      return;
    }
    // ---- Submission protection guards ----
    const _fxDateStr: string | undefined = (fixture as any)?.fixture_date;
    const _fxStartTime: string | undefined = (fixture as any)?.start_time;
    const _todayStr = format(new Date(), "yyyy-MM-dd");
    const isFixtureSameDayOrPast = !!_fxDateStr && _fxDateStr <= _todayStr;
    const wouldFinalize = !!(adminOverride || (canManageLeagueResults && isFixtureSameDayOrPast) || (homeSig && awaySig));
    if (wouldFinalize && !adminOverride) {
      // Doubles sub rules: block a final result with a sub the league doesn't allow.
      for (let i = 0; i < positions.length; i++) {
        const issue = doublesSubIssue(i, "home") || doublesSubIssue(i, "away");
        if (issue) {
          toast.error(`Pair ${i + 1}: ${issue}`);
          return;
        }
      }
    }
    if (wouldFinalize) {
      // GUARD 1: never submit a final result with zero games played and no
      // forfeits recorded. A bonus/penalty-only submission posts phantom
      // points to the standings (Nelspruit, 26 Aug 2026: scorecards submitted
      // in the morning with placeholder totals before any squash was played).
      const totalGames = (summary.homeTotalGames ?? 0) + (summary.awayTotalGames ?? 0);
      const anyForfeit = positions.some((p) => !!p.isForfeit);
      if (totalGames === 0 && !anyForfeit) {
        toast.error("No games have been played yet — you can't submit results. Capture rubber scores first, or record a forfeit.");
        return;
      }
      // GUARD 2: warn when finalising before the scheduled start — submitting
      // early pre-empts live marking and locks the scorecard for players.
      if (_fxDateStr) {
        const start = new Date(`${_fxDateStr}T${(_fxStartTime || "00:00:00").slice(0, 8)}`);
        const isBeforeStart = _fxStartTime ? Date.now() < start.getTime() : _fxDateStr > _todayStr;
        if (isBeforeStart && !window.confirm(
          `This match hasn't been played yet — it is scheduled for ${format(parseISO(_fxDateStr), "dd MMM yyyy")}${_fxStartTime ? ` at ${_fxStartTime.slice(0, 5)}` : ""}.\n\nSubmitting now will pre-empt live marking and post unplayed results to the standings.\n\nSubmit anyway?`
        )) {
          return;
        }
      }
    }
    setSubmitting(true);
    try {
      const setupOriginalSnapshot = hasOriginalSnapshot(originalLineupSnapshot)
        ? originalLineupSnapshot!
        : buildOriginalSnapshot(positions);
      // FREEZE the permanent squad on first save and PRESERVE it on every
      // subsequent edit. This is the historical-integrity guarantee: bonus
      // points and SUB badges for a saved fixture never change just because
      // the captain later promoted a reserve or removed a player.
      const existingSavedSquad = (existingResult?.match_format as any)?.permanentSquadSnapshot as
        | { home?: { codes?: string[]; names?: string[] }; away?: { codes?: string[]; names?: string[] } }
        | undefined;
      const hasExistingSavedSquad = !!(
        existingSavedSquad?.home?.codes?.length || existingSavedSquad?.away?.codes?.length
        || existingSavedSquad?.home?.names?.length || existingSavedSquad?.away?.names?.length
      );
      // Never freeze an EMPTY snapshot — that would lock OPB to 0 forever
      // until someone re-edits the result (the exact bug we just hit). If
      // the computed squad is empty, omit the snapshot so OPB can be
      // recomputed from prefillLineup on the next open/save.
      const computedHomeCodes = ((summary as any)._homePermanentSquadCodes as string[]) || [];
      const computedAwayCodes = ((summary as any)._awayPermanentSquadCodes as string[]) || [];
      const computedHomeNames = ((summary as any)._homePermanentSquadNames as string[]) || [];
      const computedAwayNames = ((summary as any)._awayPermanentSquadNames as string[]) || [];
      const computedHasAny =
        computedHomeCodes.length || computedAwayCodes.length ||
        computedHomeNames.length || computedAwayNames.length;
      let permanentSquadSnapshot: any = hasExistingSavedSquad
        ? existingSavedSquad!
        : (computedHasAny
            ? {
                home: { codes: computedHomeCodes, names: computedHomeNames },
                away: { codes: computedAwayCodes, names: computedAwayNames },
              }
            : undefined);
      // Doubles: freeze the original pairs (official on the fixture date) once.
      const hp = ((summary as any)._homePairKeys as string[]) || [];
      const ap = ((summary as any)._awayPairKeys as string[]) || [];
      const frozenHasPairs = !!((existingSavedSquad as any)?.home?.pairs?.length || (existingSavedSquad as any)?.away?.pairs?.length);
      if (!frozenHasPairs && (hp.length || ap.length)) {
        permanentSquadSnapshot = {
          ...(permanentSquadSnapshot || {}),
          home: { ...(permanentSquadSnapshot?.home || {}), pairs: hp },
          away: { ...(permanentSquadSnapshot?.away || {}), pairs: ap },
        };
      }
      // Final submit: per-position scores are already live-saved via persistPositionScores.
      // Only re-assert player setup + forfeit state here — NEVER overwrite game_scores
      // or winner from local state (could clobber another captain's live progress).
      for (let i = 0; i < positions.length; i++) {
        const pos = positions[i];
        if (!pos.homeCode && !pos.awayCode && !pos.homeName && !pos.awayName) continue;
        const { error } = await supabase.from("league_match_results" as any).upsert({
          fixture_id: fixtureId, position: i + 1,
          home_player_code: pos.homeCode.toUpperCase(), away_player_code: pos.awayCode.toUpperCase(),
          home_player_name: pos.homeName, away_player_name: pos.awayName,
          ...doublesCols(pos.homeName, pos.awayName),
          updated_at: new Date().toISOString(),
          is_forfeit: !!pos.isForfeit,
          forfeit_side: pos.forfeitSide ?? null,
        } as any, { onConflict: "fixture_id,position" });
        if (error) throw error;
      }
      const { error: sumErr } = await supabase.from("league_fixture_results" as any).upsert({
        fixture_id: fixtureId,
        home_total_games: summary.homeTotalGames, away_total_games: summary.awayTotalGames,
        home_bonus_points: summary.homeBonusPoints, away_bonus_points: summary.awayBonusPoints,
        home_penalty_points: summary.homePenaltyPoints, away_penalty_points: summary.awayPenaltyPoints,
        home_total_points: summary.homeTotal, away_total_points: summary.awayTotal,
        winner: summary.winner,
        // A full scorecard submission is authoritative again — release any
        // previous admin manual-total override.
        totals_locked: false,
        status: (adminOverride || (canManageLeagueResults && isFixtureSameDayOrPast) || (homeSig && awaySig)) ? "submitted" : "draft",
        home_captain_signature: homeSig || (existingResult as any)?.home_captain_signature || ((adminOverride || (canManageLeagueResults && isFixtureSameDayOrPast)) ? "ADMIN_OVERRIDE" : null),
        away_captain_signature: awaySig || (existingResult as any)?.away_captain_signature || ((adminOverride || (canManageLeagueResults && isFixtureSameDayOrPast)) ? "ADMIN_OVERRIDE" : null),
        submitted_by: user.id, submitted_at: new Date().toISOString(),
        match_format: { scoringFormat, bestOf, originalLineupSnapshot: setupOriginalSnapshot, permanentSquadSnapshot, originalCountAdjustment: originalCountAdj },
      } as any, { onConflict: "fixture_id" });
      if (sumErr) throw sumErr;
      // Fire-and-forget: try to shift the next queued fixture onto this
      // now-free court + time. Never block submission on this.
      try {
        supabase.functions.invoke("reflow-freed-court", {
          body: { fixture_id: fixtureId },
        }).catch(() => {});
      } catch { /* ignore */ }
      toast.success("League results submitted!");
      queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
      queryClient.invalidateQueries({ queryKey: ["league-match-results", fixtureId] });
      // NSA-affiliated fixture: prompt the captain to post the scorecard to NSA
      // before leaving the page (results are locked once submitted).
      if (nsaLive && activeMember?.id) {
        setNsaPromptOpen(true);
        return;
      }
      if (window.history.length > 1) navigate(-1);
      else navigate(leagueGamesHome);

    } catch (err: any) {
      toast.error(err.message || "Failed to submit");
    } finally {
      setSubmitting(false);
    }
  };

  // Permanent squad lookup (codes + names) for each team — used to keep SUB badge
  // in sync with original-player bonus logic: anyone who is a current full-time
  // squad member is NOT a sub, even if they swap slots.
  // Prefers the FROZEN snapshot stored in match_format.permanentSquadSnapshot
  // for any fixture that has already been saved (so historical SUB badges stay
  // consistent with the bonus points captured on the day).
  const { homeSquadSet, awaySquadSet, homeSquadNameSet, awaySquadNameSet } = useMemo(() => {
    const savedSquad = (existingResult?.match_format as any)?.permanentSquadSnapshot as
      | { home?: { codes?: string[]; names?: string[] }; away?: { codes?: string[]; names?: string[] } }
      | undefined;
    const originalsMap = (prefillLineup as any)?.originals || {};
    const codesFromLive = (teamCode: string) => new Set(
      (originalsMap[teamCode] || []).map((s: any) => normalizePlayerCode(s.code)).filter(Boolean) as string[]
    );
    const namesFromLive = (teamCode: string) => new Set(
      (originalsMap[teamCode] || []).map((s: any) => normalizePlayerName(s.name)).filter(Boolean) as string[]
    );
    const codesFromSaved = (arr?: string[]) =>
      arr && arr.length > 0 ? new Set(arr.map(normalizePlayerCode).filter(Boolean) as string[]) : null;
    const namesFromSaved = (arr?: string[]) =>
      arr && arr.length > 0 ? new Set(arr.map(normalizePlayerName).filter(Boolean) as string[]) : null;
    return {
      homeSquadSet: codesFromSaved(savedSquad?.home?.codes) || codesFromLive(fixture?.home_team_code || ""),
      awaySquadSet: codesFromSaved(savedSquad?.away?.codes) || codesFromLive(fixture?.away_team_code || ""),
      homeSquadNameSet: namesFromSaved(savedSquad?.home?.names) || namesFromLive(fixture?.home_team_code || ""),
      awaySquadNameSet: namesFromSaved(savedSquad?.away?.names) || namesFromLive(fixture?.away_team_code || ""),
    };
  }, [prefillLineup, fixture, existingResult]);

  const isSubmittedRaw = existingResult?.status === "submitted" || existingResult?.status === "confirmed";
  const hasUnfinishedPlayablePositions = positions.some((pos) => {
    const hasPlayers = !!(pos.homeCode || pos.homeName) && !!(pos.awayCode || pos.awayName);
    return hasPlayers && !pos.completed && !pos.isForfeit;
  });
  const fixtureDateStr: string | undefined = (fixture as any)?.fixture_date;
  const fixtureStartTime: string | undefined = (fixture as any)?.start_time;
  // A scorecard that was "submitted" BEFORE the match actually started (an
  // admin/captain pre-submitting placeholder scores in the morning) must never
  // lock the marker on match night. Nelspruit 26 Aug: the fixture was submitted
  // at 09:47 for a 17:00 start, which hid every "Mark" button for the players.
  const isPreMatchSubmission = (() => {
    const submittedAt = (existingResult as any)?.submitted_at;
    if (!isSubmittedRaw || !submittedAt || !fixtureDateStr) return false;
    const start = new Date(`${fixtureDateStr}T${(fixtureStartTime || "00:00:00").slice(0, 8)}`);
    return new Date(submittedAt).getTime() < start.getTime();
  })();
  const isSubmittedLocked = isSubmittedRaw && !hasUnfinishedPlayablePositions && !isPreMatchSubmission;

  const isFixturePast = (() => {
    // Date-only check: a fixture is only "overdue" once its scheduled day has
    // fully passed. Same-day matches (even past start time) are never
    // overdue — captains routinely capture scores during/after the night.
    if (!fixtureDateStr) return false;
    const today = format(new Date(), "yyyy-MM-dd");
    return fixtureDateStr < today;
  })();
  // Suppress unused warning — kept in case we reintroduce same-day grace logic.
  void fixtureStartTime;
  // Captains can edit until results are submitted. Once submitted, only admins
  // (with adminOverride) may re-open. We no longer auto-lock past-date fixtures
  // that have not yet been captured — captains often fill the scorecard the
  // morning after league night.
  const isSubmittedReal = isSubmittedLocked && !adminOverride;
  // ---- View Game (read-only live spectator) ----
  // Activated explicitly via ?mode=view OR implicitly when the user has no
  // editing rights on this fixture. All edit controls render disabled and the
  // page becomes a pure live-follow scorecard via the realtime channel.
  const isViewMode = (searchParams.get("mode") || "") === "view";
  const isSubmitted = isSubmittedReal || isViewMode;
  // ?mode=mark — any club member may score rubbers, but only setup holders
  // (captains, admins, lineup players, league permission) choose the lineup.
  const isMarkOnly = (searchParams.get("mode") || "") === "mark";
  // For NSA fixtures the tap-to-pick wizard is the ONLY setup surface — the
  // intermediate grid/format/complete-setup page is redundant and hidden.
  const nsaPreSetup = nsaLive && !setupDone && !isSubmitted && !isMarkOnly;

  // Auto-open the lineup wizard ONLY on genuinely fresh fixtures.
  //
  // Gap fixed (Aug 2026): the effect fired on first render while the saved
  // rubber rows were still loading, so a second captain joining a match that
  // was already set up and being marked was prompted to re-pick both teams.
  // We now wait for the saved state to land and never prompt when a lineup,
  // a scorecard row or a live rally already exists.
  const hasSavedLineupRows = Array.isArray(existingMatches)
    && existingMatches.some((m: any) => m?.home_player_code || m?.home_player_name || m?.away_player_code || m?.away_player_name);
  const hasLiveOrSavedPlay = positions.some((p) => !!p.currentGame || p.completed || (p.scores?.length ?? 0) > 0);
  useEffect(() => {
    if (!nsaLive || setupDone || isSubmitted || isMarkOnly || autoOpenWizardRef.current) return;
    // Wait until both saved-state queries have resolved.
    if (!existingMatchesFetched || !existingResultFetched) return;
    if (hasSavedLineupRows || hasLiveOrSavedPlay || markerLocksFresh.size > 0) {
      autoOpenWizardRef.current = true; // never auto-prompt for this fixture
      return;
    }
    autoOpenWizardRef.current = true;
    setWizardStartEmpty(true);
    setSelectWizardOpen(true);
  }, [nsaLive, setupDone, isSubmitted, existingMatchesFetched, existingResultFetched, hasSavedLineupRows, hasLiveOrSavedPlay, markerLocksFresh]);

  // Keep every hook above the loading return. The fixture is undefined on the
  // first render; conditionally reaching this effect only after it loads makes
  // React throw "Rendered more hooks than during the previous render" and
  // leaves Set up & mark on a blank screen.
  if (!fixture) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  }

  // ---- LIVE indicator: any position has an in-progress rally or a fresh marker lock ----
  const isLiveNow = positions.some((p) => !!p.currentGame) || markerLocksFresh.size > 0;

  // Scoreboard always shows the live recomputed summary (current rules).
  // Standings reads stored fixture totals — when association rules change,
  // run the admin recalc to bring stored totals back in sync.
  const displaySummary = summary;
  // On member pages the code stands under the name and the buttons under the two players, so the scores have the whole width. A wide screen has a column for them (--score-buttons).
  const scoreColumns = memberPage
    ? `26px 22px minmax(0,1fr) repeat(${bestOf}, clamp(20px, 6.4vw, 60px)) clamp(20px, 6.4vw, 60px) clamp(28px, 8vw, 60px) var(--score-buttons,)`
    : `24px 20px 48px minmax(0,1fr) ${Array(bestOf).fill('22px').join(' ')} 22px 28px 48px`;




  // ---- Read-only spectator view (live follow another marker) ----
  if (viewingPosition !== null && positions[viewingPosition]) {
    const vIdx = viewingPosition;
    const vPos = positions[vIdx];
    const lockKey = `${fixtureId}|${vIdx + 1}`;
    const lock = markerLocks[lockKey];
    const isLockFresh = markerLocksFresh.has(lockKey);
    const cur = vPos.currentGame;
    const gamesToWin = bestOf === 5 ? 3 : 2;
    let hw = 0, aw = 0;
    for (const s of vPos.scores) { if (s.home > s.away) hw++; else if (s.away > s.home) aw++; }
    if (memberPage) {
      const homeTeam = teamNamesByCode?.[(fixture.home_team_code || "").toUpperCase()] || fixture.home_team_code || "";
      const awayTeam = teamNamesByCode?.[(fixture.away_team_code || "").toUpperCase()] || fixture.away_team_code || "";
      const nameOf = (p: PositionEntry, side: "home" | "away") => (side === "home" ? p.homeName || p.homeCode : p.awayName || p.awayCode) || "—";
      const gamesOf = (p: PositionEntry) => p.scores.map((s) => ({ a: s.home, b: s.away }));
      const nowOf = (p: PositionEntry) => (p.currentGame ? { a: p.currentGame.home, b: p.currentGame.away } : null);
      const others = positions.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== vIdx && (p.homeName || p.homeCode) && (p.awayName || p.awayCode));
      return (
        <div className="bottom-nav-safe">
          <SEO title="Live View" description="Live spectator view" path={`/league-games/${fixtureId}`} noIndex />
          <PageHeader title={vPos.completed ? "Result" : isLockFresh || cur ? "Live score" : "Score"} subtitle={`${homeTeam} v ${awayTeam} · match ${vIdx + 1}`} onBack={() => setViewingPosition(null)} />
          <div className="member-live-score px-4 space-y-3">
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                {isLockFresh && <p className="flex flex-wrap items-center gap-2"><span className="live-indicator text-[11px] px-2.5 py-1"><Radio className="w-3 h-3" /> LIVE</span>{lock && <span className="text-muted-foreground">Being marked by <strong>{lock.user_name}</strong></span>}</p>}
                <LiveScore a={{ name: nameOf(vPos, "home"), team: homeTeam }} b={{ name: nameOf(vPos, "away"), team: awayTeam }} games={gamesOf(vPos)}
                  now={vPos.completed ? null : nowOf(vPos) ?? (isLockFresh ? { a: 0, b: 0 } : null)} bestOf={bestOf} />
                <p className="text-muted-foreground">{vPos.isForfeit ? <>Forfeit: {vPos.forfeitSide === "home" ? nameOf(vPos, "home") : nameOf(vPos, "away")} did not play. </> : null}Best of {bestOf}: the first to win {gamesToWin} games.{!vPos.completed && " You’re only watching: the score updates by itself."}</p>
              </CardContent>
            </Card>
            {others.length > 0 && (
              <section>
                <h2>The other matches</h2>
                {others.map(({ p, i }) => {
                  // Opened by a marker, also before the first point.
                  const opened = markerLocksFresh.has(`${fixtureId}|${i + 1}`);
                  return <LiveScoreLine key={i} a={nameOf(p, "home")} b={nameOf(p, "away")} where={p.isForfeit ? "Forfeit" : p.completed ? "Finished" : p.currentGame || opened ? "On court now" : p.scores.length ? null : "Still to play"}
                    games={gamesOf(p)} now={p.completed ? null : nowOf(p) ?? (opened ? { a: 0, b: 0 } : null)} onOpen={() => setViewingPosition(i)} />;
                })}
              </section>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="bottom-nav-safe">
        <SEO title="Live View" description="Live spectator view" path={`/league-games/${fixtureId}`} noIndex />
        <div className="px-4 pt-4 space-y-4 max-w-2xl mx-auto">
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="ghost" size="sm" onClick={() => setViewingPosition(null)}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate(md ? leagueGamesHome : "/")}>
              Exit to Dashboard
            </Button>
            <Badge variant="outline" className="text-xs">
              Pos {vIdx + 1} · {fixture.home_team_code} vs {fixture.away_team_code}
            </Badge>
            {isLockFresh && (
              <span className="live-indicator text-[10px] px-2.5 py-1">
                <Radio className="w-3 h-3" /> LIVE
              </span>
            )}
            <Badge variant="secondary" className="text-[10px]">Viewer · read-only</Badge>
          </div>

          {lock && isLockFresh && (
            <div className="text-xs text-muted-foreground flex items-center gap-2">
              <Radio className="w-3 h-3 text-red-600 animate-pulse" />
              <span><strong>{lock.user_name}</strong> is marking this game</span>
            </div>
          )}

          {/* Player headers — color-coded: home = blue, away = amber */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg p-3 bg-card border-l-4 border-l-[hsl(217,91%,55%)] border border-border">
              <div className="text-[10px] font-mono font-bold text-[hsl(217,91%,45%)]">{fixture.home_team_code}</div>
              <div className="text-lg font-bold truncate">{vPos.homeName || vPos.homeCode || "—"}</div>
              <div className="text-3xl font-black tabular-nums mt-2 text-[hsl(217,91%,45%)]">{cur?.home ?? 0}</div>
              <div className="text-[10px] uppercase text-muted-foreground tracking-wide">Current game</div>
              <div className="text-xs mt-2">Games won: <span className="font-bold text-[hsl(217,91%,45%)]">{hw}</span></div>
            </div>
            <div className="rounded-lg p-3 bg-card border-r-4 border-r-[hsl(32,95%,50%)] border border-border">
              <div className="text-[10px] font-mono font-bold text-[hsl(32,95%,42%)]">{fixture.away_team_code}</div>
              <div className="text-lg font-bold truncate">{vPos.awayName || vPos.awayCode || "—"}</div>
              <div className="text-3xl font-black tabular-nums mt-2 text-[hsl(32,95%,42%)]">{cur?.away ?? 0}</div>
              <div className="text-[10px] uppercase text-muted-foreground tracking-wide">Current game</div>
              <div className="text-xs mt-2">Games won: <span className="font-bold text-[hsl(32,95%,42%)]">{aw}</span></div>
            </div>
          </div>

          {/* Finished games */}
          <div className="border rounded-lg p-3 bg-card">
            <div className="grid grid-cols-3 text-[10px] uppercase tracking-wide font-semibold mb-2 pb-2 border-b">
              <span className="text-muted-foreground">Completed</span>
              <span className="text-center text-[hsl(217,91%,45%)]">{fixture.home_team_code}</span>
              <span className="text-center text-[hsl(32,95%,42%)]">{fixture.away_team_code}</span>
            </div>
            {vPos.scores.length === 0 ? (
              <div className="text-xs text-muted-foreground">No games finished yet.</div>
            ) : (
              <div className="space-y-1">
                {vPos.scores.map((s, gi) => {
                  const homeWon = s.home > s.away;
                  return (
                    <div key={gi} className="grid grid-cols-3 text-sm items-center">
                      <span className="text-muted-foreground text-xs">Game {gi + 1}</span>
                      <span className={cn(
                        "text-center font-mono tabular-nums py-0.5 rounded",
                        homeWon ? "font-bold text-[hsl(217,91%,45%)] bg-[hsl(217,91%,55%)]/10" : "text-muted-foreground"
                      )}>{s.home}</span>
                      <span className={cn(
                        "text-center font-mono tabular-nums py-0.5 rounded",
                        !homeWon ? "font-bold text-[hsl(32,95%,42%)] bg-[hsl(32,95%,50%)]/10" : "text-muted-foreground"
                      )}>{s.away}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="text-[11px] text-muted-foreground">
            Auto-updates live. Best of {bestOf}, first to {gamesToWin} games wins.
          </div>
        </div>
      </div>
    );
  }

  // ---- Active marker fullscreen ----
  if (activeMarker !== null && markerConfig) {
    return (
      <div className="bottom-nav-safe">
        <SEO title="Marking Game" description="Live scoring" path={`/league-games/${fixtureId}`} noIndex />
        <div className="px-4 pt-4 space-y-3">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setActiveMarker(null)}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back
            </Button>
            <Badge variant="outline" className="text-xs">
              Pos {activeMarker + 1} · {fixture.home_team_code} vs {fixture.away_team_code}
            </Badge>
          </div>
          <MarkerScoreboard
            config={markerConfig}
            initialScores={(() => {
              const pos = positions[activeMarker];
              const completed = (pos?.scores || []).map((s) => ({ a: s.home, b: s.away }));
              // Append in-progress current_game so a takeover marker resumes
              // from the actual live score (e.g. 7-3) instead of 0-0.
              const cg = pos?.currentGame;
              if (cg && (cg.home > 0 || cg.away > 0)) {
                completed.push({ a: cg.home, b: cg.away });
              }
              return completed;
            })()}
            onMatchComplete={handleMarkerComplete}
            onReset={() => setActiveMarker(null)}
            onScratch={() => {
              if (activeMarker === null) return;
              const current = positions[activeMarker];
              if (current) {
                const cleared = { ...current, scores: [], completed: false, currentGame: null };
                setPositions((prev) => { const next = [...prev]; next[activeMarker] = cleared; return next; });
                persistPositionScores(activeMarker, cleared);
              }
              setActiveMarker(null);
            }}
            onProgress={(games) => {
              if (activeMarker === null) return;
              const current = positions[activeMarker];
              if (!current) return;
              // A finished game arrived — kill any pending live-rally debounce
              // so the just-cleared current_game can't be re-set to a stale rally.
              if (liveScoreTimerRef.current) { clearTimeout(liveScoreTimerRef.current); liveScoreTimerRef.current = null; }
              // Persist game-by-game so other viewers see live progress.
              const updated = { ...current, scores: games.map((g) => ({ home: g.a, away: g.b })), currentGame: null };
              setPositions((prev) => { const next = [...prev]; next[activeMarker] = updated; return next; });
              persistPositionScores(activeMarker, updated);
            }}
            onLiveScore={(games, cur) => {
              if (activeMarker === null) return;
              const current = positions[activeMarker];
              if (!current) return;
              // Store the in-progress rally on `currentGame` ONLY — never inside
              // `scores` (which is reserved for finished games). Local `scores`
              // stays as the finished games already saved via onProgress.
              const finishedScores = games.map((g) => ({ home: g.a, away: g.b }));
              const currentGame = (cur.a > 0 || cur.b > 0) ? { home: cur.a, away: cur.b } : null;
              const updated: PositionEntry = { ...current, scores: finishedScores, completed: false, currentGame };
              setPositions((prev) => { const next = [...prev]; next[activeMarker] = updated; return next; });
              // Debounce DB write of just the in-progress rally to ~600ms.
              if (liveScoreTimerRef.current) clearTimeout(liveScoreTimerRef.current);
              liveScoreTimerRef.current = setTimeout(() => {
                persistCurrentGame(activeMarker, currentGame, finishedScores);
              }, 600);
            }}
          />
        </div>
      </div>
    );
  }

  // ---- Manual entry overlay ----
  if (manualEntry !== null) {
    const pos = positions[manualEntry];
    // A game is "decided" once one side has scored more than the other (i.e. a clear winner).
    const isDecided = (s: { home: number; away: number }) => s.home !== s.away && (s.home > 0 || s.away > 0);
    // The game being typed stays open: after the first digit, 1–0 already looks decided.
    const keepOpen = (gi: number) => setManualUnlocked((prev) => new Set(prev).add(gi));
    const closeOverlay = () => {
      // Never save an empty 0–0 game row as if it were played.
      const realScores = dropEmptyGames(pos.scores);
      const updatedPos = { ...positions[manualEntry], scores: realScores, completed: realScores.length > 0 };
      updatePosition(manualEntry, "scores", realScores);
      updatePosition(manualEntry, "completed", realScores.length > 0);
      if (realScores.length > 0) persistPositionScores(manualEntry, updatedPos);
      setManualUnlocked(new Set());
      setManualEntry(null);
    };
    return (
      <div className="bottom-nav-safe">
        <SEO title="Enter Scores" description="Manual scores" path={`/league-games/${fixtureId}`} noIndex />
        {memberPage && <PageHeader title="Enter the scores" subtitle={`${fixture.home_team_code} v ${fixture.away_team_code} · match ${manualEntry + 1}`} onBack={closeOverlay} />}
        <div className={cn("px-4 pt-4 space-y-3 max-w-md", !memberPage && "mx-auto")}>
          {!memberPage && <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={closeOverlay}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back
            </Button>
            <span className="text-sm font-semibold">Position {manualEntry + 1} — Manual Scores</span>
          </div>}
          <div className="text-sm mb-1">
            <span className="font-medium">{pos.homeName || pos.homeCode}</span>
            <span className="text-muted-foreground mx-2">vs</span>
            <span className="font-medium">{pos.awayName || pos.awayCode}</span>
          </div>
          <div className="text-xs text-muted-foreground mb-1">
            Format: {scoringFormat === "par11" ? "PAR 11" : "PAR 15"} · Best of {bestOf}
          </div>
          {pos.scores.map((s, gi) => {
            const decided = isDecided(s);
            const unlocked = manualUnlocked.has(gi);
            const locked = decided && !unlocked;
            return (
              <div
                key={gi}
                className={cn(
                  "flex items-center gap-2 p-1.5 rounded border",
                  locked ? "bg-muted/50 border-muted" : "bg-background border-primary/40"
                )}
              >
                <span className="text-xs font-semibold w-16">Game {gi + 1}{locked && <span className="ml-1 text-[10px] text-muted-foreground">✓</span>}</span>
                <Input
                  type="number" min={0} inputMode="numeric" value={s.home === 0 ? "" : s.home}
                  placeholder="0"
                  onFocus={(e) => { keepOpen(gi); e.currentTarget.select(); }}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateScore(manualEntry, gi, "home", v === "" ? 0 : parseInt(v) || 0);
                  }}
                  className={cn("w-16 text-center text-sm", locked && "opacity-60 cursor-not-allowed")}
                  disabled={locked}
                />
                <span className="text-xs text-muted-foreground">-</span>
                <Input
                  type="number" min={0} inputMode="numeric" value={s.away === 0 ? "" : s.away}
                  placeholder="0"
                  onFocus={(e) => { keepOpen(gi); e.currentTarget.select(); }}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateScore(manualEntry, gi, "away", v === "" ? 0 : parseInt(v) || 0);
                  }}
                  className={cn("w-16 text-center text-sm", locked && "opacity-60 cursor-not-allowed")}
                  disabled={locked}
                />
                {locked ? (
                  <Button
                    variant="ghost" size="sm" className="h-7 px-2 text-[10px]"
                    onClick={() => keepOpen(gi)}
                    title="Unlock to edit completed game"
                  >
                    Edit
                  </Button>
                ) : (
                  <Button
                    variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive"
                    onClick={() => {
                      removeGame(manualEntry, gi);
                      setManualUnlocked((prev) => { const n = new Set(prev); n.delete(gi); return n; });
                    }}
                    title="Delete this game"
                  >
                    ×
                  </Button>
                )}
              </div>
            );
          })}
          {pos.scores.length < bestOf && (
            <Button
              variant="default"
              size="sm"
              className="w-full"
              onClick={() => { setManualUnlocked(new Set()); addGame(manualEntry); }}
            >
              + Add Game {pos.scores.length + 1}
            </Button>
          )}
          <p className="text-[10px] text-muted-foreground italic">
            Completed games are locked to prevent accidental overwrites. Tap <span className="font-semibold">Edit</span> to change a previous game.
          </p>
          <Button className="w-full mt-2" onClick={closeOverlay}>
            <Check className="w-4 h-4 mr-1" /> Done
          </Button>
        </div>
      </div>
    );
  }

  // ---- Main scorecard view ----
  const homeCode = fixture.home_team_code || "";
  const awayCode = fixture.away_team_code || "";
  const homeTeamName = teamNamesByCode?.[homeCode.toUpperCase()] || null;
  const awayTeamName = teamNamesByCode?.[awayCode.toUpperCase()] || null;
  const homeCaptainCode = (teamMeta?.captainCodeByCode?.[homeCode.toUpperCase()] || "").toUpperCase();
  const awayCaptainCode = (teamMeta?.captainCodeByCode?.[awayCode.toUpperCase()] || "").toUpperCase();
  const homeCaptainMemberId = teamMeta?.captainMemberIdByCode?.[homeCode.toUpperCase()] || null;
  const awayCaptainMemberId = teamMeta?.captainMemberIdByCode?.[awayCode.toUpperCase()] || null;
  const homeClubId = teamMeta?.clubIdByCode?.[homeCode.toUpperCase()];
  const awayClubId = teamMeta?.clubIdByCode?.[awayCode.toUpperCase()];
  const isInternalLeague = !!(homeClubId && awayClubId && homeClubId === awayClubId);
  const homeSigLabel = isInternalLeague ? `${homeTeamName || homeCode} Captain` : "Home Captain";
  const awaySigLabel = isInternalLeague ? `${awayTeamName || awayCode} Captain` : "Away Captain";
  // Who is allowed to re-order / remove / restore players on this scorecard?
  // - Platform super-admins & club admins → always (isClubAdmin covers both)
  // - The team captain of either side (matched by club_member_id)
  const isHomeCaptain = !!(activeMember?.id && homeCaptainMemberId && activeMember.id === homeCaptainMemberId);
  const isAwayCaptain = !!(activeMember?.id && awayCaptainMemberId && activeMember.id === awayCaptainMemberId);
  // Match Day device links are scoring/viewing only — player replacement
  // requires a signed-in captain or admin.
  const hasFixtureSetupPermission = canManageLeagueFixtureSetup({
    isDevice: !!md,
    hasLeaguePermission,
    memberClubId: activeMember ? memberClub?.id : null,
    fixtureClubIds: [homeClubId, awayClubId],
  });
  // Who may re-open a submitted scorecard: club admins plus Leagues permission
  // holders for fixtures played by their own club.
  const canEditSubmittedScores = canEditSubmittedLeagueScores({
    isDevice: !!md,
    isClubAdmin,
    hasLeaguePermission,
    memberClubId: activeMember ? memberClub?.id : null,
    fixtureClubIds: [homeClubId, awayClubId],
  });
  // Bonus-point (original players) adjustments and recalculated-points saves
  // follow the same authority as editing submitted scores.
  const canAdjustLeaguePoints = isClubAdmin || canEditSubmittedScores;
  // Full league result authority (owner request 22 Nov 2026): club admins and
  // Leagues-permission holders (e.g. Club Captain) for their own club's fixtures.
  const canManageLeagueResults = canAdjustLeaguePoints;
  const canEditLineup = !isSubmitted && !md && !isMarkOnly && (isClubAdmin || isHomeCaptain || isAwayCaptain || hasFixtureSetupPermission);
  /**
   * Per-rubber edit authority.
   *  - Not yet played → captain/admin may keep replacing players; latest save wins.
   *  - Played (scores, live game or forfeit) → captains are locked out; a club
   *    admin may still correct WHO is recorded through the audited RPC.
   */
  const rightsForPosition = (idx: number, side: "home" | "away") => {
    const pos = positions[idx];
    const isCaptain = side === "home" ? isHomeCaptain : isAwayCaptain;
    return rubberEditRights({
      hasPlay: rubberHasPlay(pos),
      isClubAdmin: canManageLeagueResults,
      isCaptain: !isMarkOnly && (isCaptain || isHomeCaptain || isAwayCaptain || hasFixtureSetupPermission),
      isViewMode,
    });
  };
  const isCaptainCode = (code: string | null | undefined, side: "home" | "away") => {
    const c = (code || "").toUpperCase();
    if (!c) return false;
    return side === "home" ? c === homeCaptainCode : c === awayCaptainCode;
  };
  const isSubstituted = (code: string | null | undefined, idx: number, side: "home" | "away") => {
    // SUB indicator only applies when the league has the original-player bonus rule.
    // Without that rule (e.g. NSA), substitutions are unrestricted and irrelevant.
    if (!leagueRules?.original_player_bonus_enabled && !doublesInfo?.isDoubles) return false;
    if (doublesInfo?.isDoubles) {
      const label = side === "home" ? positions[idx]?.homeName : positions[idx]?.awayName;
      if (!splitPairLabel(label)) return false;
      const keys = side === "home" ? (summary as any)._homePairKeys : (summary as any)._awayPairKeys;
      return countOriginalPairs([label], keys || []) === 0;
    }
    const cur = normalizePlayerCode(code);
    const pos = positions[idx];
    const curName = normalizePlayerName(side === "home" ? pos?.homeName : pos?.awayName);
    if (!cur && !curName) return false;
    // SUB = player is NOT in the team's original admin teams list in ANY position
    // (mirrors the original-player bonus logic).
    const squadCodes = side === "home" ? homeSquadSet : awaySquadSet;
    const squadNames = side === "home" ? homeSquadNameSet : awaySquadNameSet;
    if (cur && squadCodes.has(cur)) return false;
    if (curName && squadNames.has(curName)) return false;
    return true;
  };

  // Doubles sub rule check: returns a reason when a sub in this rubber is not
  // allowed (wrong source or wrong rank), otherwise null.
  const doublesSubIssue = (idx: number, side: "home" | "away"): string | null => {
    if (!doublesInfo?.isDoubles || !leagueRules?.enforce_sub_rules) return null;
    const label = side === "home" ? positions[idx]?.homeName : positions[idx]?.awayName;
    const split = splitPairLabel(label);
    if (!split) return null;
    const keys: string[] = (side === "home" ? (summary as any)._homePairKeys : (summary as any)._awayPairKeys) || [];
    const originals = new Set(keys.flatMap((k) => k.split("|")));
    const rules = {
      enforce: true,
      fromReserves: (leagueRules as any).sub_from_reserves ?? true,
      fromByeTeam: !!(leagueRules as any).sub_from_bye_team,
      rankRule: ((leagueRules as any).sub_rank_rule ?? "any") as any,
      fromPlayingTeams: !!(leagueRules as any).allow_multi_fixture_per_night,
    };
    const info: any = doublesInfo as any;
    for (const n of split) {
      if (originals.has(n)) continue;
      const key = normalizePlayerName(n);
      const r = checkDoublesSub(rules, {
        reserveRank: info.reserveRankByName?.[key] ?? null,
        byeRank: info.byeRankByName?.[key] ?? null,
        playingTeamRank: info.playingTeamRankByName?.[key] ?? null,
      }, idx + 1);
      if (r.ok === false) return `${n}: ${r.reason}`;
    }
    return null;
  };

  return (
    <div className="bottom-nav-safe">
      <SEO title="League Scorecard" description="League fixture scorecard" path={`/league-games/${fixtureId}`} noIndex />
      <PageHeader
        title={memberPage ? `${homeTeamName || homeCode} v ${awayTeamName || awayCode}` : "League Scorecard"}
        subtitle={memberPage ? `League game · ${format(parseISO(fixture.fixture_date), "EEE d MMM")}` : `${homeCode} vs ${awayCode}`}
        backTo={md ? leagueGamesHome : undefined}
        actions={memberPage ? <RotateToggle className="member-rotate md:hidden" /> : undefined}
      />

      {!memberPage && <div className="px-3 pt-2 flex justify-end">
        <RotateToggle />
      </div>}

      <div className={cn("px-3 space-y-3 pb-8", memberPage && "member-scorecard")}>
        {/* LIVE NOW banner — quick-jump to any position currently being marked */}
        {isLiveNow && (() => {
          const liveItems: { idx: number; userName?: string; score?: { home: number; away: number } }[] = [];
          positions.forEach((p, i) => {
            const lockKey = `${fixtureId}|${i + 1}`;
            const lock = markerLocks[lockKey];
            const isFresh = markerLocksFresh.has(lockKey);
            if (isFresh || p.currentGame) {
              liveItems.push({ idx: i, userName: lock?.user_name, score: p.currentGame || undefined });
            }
          });
          if (liveItems.length === 0) return null;
          return (
            <div className="border border-red-600/50 bg-red-50 dark:bg-red-950/20 rounded-lg p-2 flex items-center gap-2 flex-wrap">
              <span className="live-indicator text-xs px-2.5 py-1">
                <Radio className="w-3 h-3" /> LIVE NOW
              </span>
              {liveItems.map((it) => (
                <button
                  key={it.idx}
                  onClick={() => setViewingPosition(it.idx)}
                  className="text-xs px-2 py-1 rounded border border-red-600/40 bg-card hover:bg-red-100 dark:hover:bg-red-950/40 flex items-center gap-1.5"
                  title={it.userName ? `${it.userName} is marking` : "Live game"}
                >
                  <Eye className="w-3 h-3 text-red-600" />
                  <span className="font-semibold">Pos {it.idx + 1}</span>
                  {it.score && (
                    <span className="font-mono tabular-nums text-red-600 font-bold">
                      {it.score.home}–{it.score.away}
                    </span>
                  )}
                  {it.userName && (
                    <span className="text-muted-foreground truncate max-w-[100px]">· {it.userName}</span>
                  )}
                </button>
              ))}
            </div>
          );
        })()}
        {/* Header row */}
        <div className="border rounded-lg overflow-hidden text-xs bg-card text-card-foreground">
          <div className="grid grid-cols-2 border-b bg-muted/50">
            <div className="p-1.5 border-r">
              <span className="text-muted-foreground">League:</span>{" "}
              <span className="font-semibold">{fixture.division}</span>
            </div>
            <div className="p-1.5">
              <span className="text-muted-foreground">Date:</span>{" "}
              <span className="font-semibold">{format(parseISO(fixture.fixture_date), "dd MMM yyyy")}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 border-b">
            <div className="p-2 border-r bg-primary text-primary-foreground">
              <span className="text-xs font-black uppercase tracking-widest block">HOME TEAM</span>
              <div className="flex items-center gap-2 flex-wrap">
                {isInternalLeague && (
                  <TeamLogo logoUrl={teamLogosByCode?.[homeCode.toUpperCase()]} name={homeTeamName || homeCode} size={40} className="bg-white/20" />
                )}
                <span className="font-mono font-black text-lg">{homeCode}</span>
                {homeTeamName && (
                  <span className="text-xs font-semibold opacity-90 truncate">{homeTeamName}</span>
                )}
                <NsaPenaltyBadge fixtureId={fixture.nsa_fixture_id} teamSide="home" teamCode={homeCode} />
                {memberPage && setupDone && <strong className="member-team-total">{displaySummary.homeTotal}</strong>}
              </div>
            </div>
            <div className="p-2 bg-accent text-accent-foreground">
              <span className="text-xs font-black uppercase tracking-widest block">VISITORS TEAM</span>
              <div className="flex items-center gap-2 flex-wrap">
                {isInternalLeague && (
                  <TeamLogo logoUrl={teamLogosByCode?.[awayCode.toUpperCase()]} name={awayTeamName || awayCode} size={40} className="bg-white/20" />
                )}
                <span className="font-mono font-black text-lg">{awayCode}</span>
                {awayTeamName && (
                  <span className="text-xs font-semibold opacity-90 truncate">{awayTeamName}</span>
                )}
                <NsaPenaltyBadge fixtureId={fixture.nsa_fixture_id} teamSide="away" teamCode={awayCode} />
                {memberPage && setupDone && <strong className="member-team-total">{displaySummary.awayTotal}</strong>}
              </div>
            </div>
          </div>
          <div className="p-1.5 text-[10px] text-muted-foreground bg-muted/30 flex items-center justify-between">
            <span>Venue: {fixture.venue_name}{fixtureCourt?.name ? ` · ${fixtureCourt.name}` : ""}</span>
            <span className="font-medium">
              {scoringFormat === "par11" ? "PAR 11" : "PAR 15"} · Best of {bestOf}
            </span>
          </div>
        </div>
        {!md && isSubmittedRaw && fixtureRulesAssociationId && (
          <FixturePenaltyBar
            associationId={fixtureRulesAssociationId}
            fixture={{ id: fixture.id, date: fixture.fixture_date, label: `${homeTeamName || homeCode} v ${awayTeamName || awayCode}` }}
            teams={[{ code: homeCode, name: homeTeamName }, { code: awayCode, name: awayTeamName }]}
          />
        )}

        {/* Match format selection — only during setup */}
        {!setupDone && !isSubmitted && !nsaPreSetup && !isMarkOnly && (() => {
          const ruleScoring: "par11" | "par15" | null =
            leagueRules?.points_per_game === 15 ? "par15"
            : leagueRules?.points_per_game === 11 ? "par11"
            : null;
          const ruleBestOf: 3 | 5 | null =
            leagueRules?.games_format === "best_of_5" ? 5
            : leagueRules?.games_format === "best_of_3" ? 3
            : null;
          const scoringLocked = ruleScoring !== null;
          const bestOfLocked = ruleBestOf !== null;
          return (
            <div className="border rounded-lg p-3 space-y-3 bg-muted/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Match Format</span>
                {(scoringLocked || bestOfLocked) && (
                  <span className="text-[10px] text-muted-foreground italic">Set by league rules</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">
                    Scoring{scoringLocked && " · locked"}
                  </Label>
                  {scoringLocked ? (
                    <div className="text-sm font-semibold text-foreground">
                      {ruleScoring === "par11" ? "PAR 11" : "PAR 15"}
                    </div>
                  ) : (
                    <RadioGroup
                      value={scoringFormat}
                      onValueChange={(v) => setScoringFormat(v as "par11" | "par15")}
                      className="flex gap-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="par11" id="par11" />
                        <Label htmlFor="par11" className="text-xs font-normal cursor-pointer">PAR 11</Label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="par15" id="par15" />
                        <Label htmlFor="par15" className="text-xs font-normal cursor-pointer">PAR 15</Label>
                      </div>
                    </RadioGroup>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">
                    Best of{bestOfLocked && " · locked"}
                  </Label>
                  {bestOfLocked ? (
                    <div className="text-sm font-semibold text-foreground">Best of {ruleBestOf}</div>
                  ) : (
                    <RadioGroup
                      value={String(bestOf)}
                      onValueChange={(v) => setBestOf(Number(v) as 3 | 5)}
                      className="flex gap-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="3" id="bo3" />
                        <Label htmlFor="bo3" className="text-xs font-normal cursor-pointer">3</Label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="5" id="bo5" />
                        <Label htmlFor="bo5" className="text-xs font-normal cursor-pointer">5</Label>
                      </div>
                    </RadioGroup>
                  )}
                </div>
              </div>

            </div>
          );
        })()}

        {/* Live NSA roster banner */}
        {nsaLive && !setupDone && !isSubmitted && !isMarkOnly && (
          <div className="flex items-center gap-2 text-[11px] bg-card border border-border text-card-foreground rounded px-2 py-1">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
            <span className="font-semibold">Live NSA roster</span>
          </div>
        )}

        <DndContext sensors={dndSensors} onDragEnd={handleDragEnd}>
        {/* NSA Squad roster — click OR drag players onto H/V slots.
            Players the captain has removed for THIS game are hidden from
            the squad pool and parked in the "Removed for this game" strip
            below, so they can't be accidentally re-selected (which would
            count as a substitution). */}
        {nsaLive && !setupDone && !isSubmitted && !isMarkOnly && (
          <Button
            className="w-full h-12 font-semibold bg-gradient-to-r from-primary via-primary to-accent text-primary-foreground shadow-lg"
            onClick={() => {
              setWizardStartEmpty(true);
              setSelectWizardOpen(true);
            }}
          >
            <Users className="w-4 h-4 mr-2" /> Select players (1 → {positions.length})
          </Button>
        )}
        {/* Squad roster panel is intentionally hidden pre-setup for NSA fixtures —
            the tap-to-pick wizard (above) is the single entry point so markers
            always see numbered positions 1 → N. */}

        {!isSubmitted && (Object.keys(excludedFromGame.home).length > 0 || Object.keys(excludedFromGame.away).length > 0) && (
          <div className="border border-dashed border-amber-300 bg-amber-50 dark:bg-amber-950/20 rounded-lg p-2 text-[11px] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
              <X className="w-3 h-3" />
              Removed for this game
              <span className="font-normal text-amber-700/80 dark:text-amber-300/80">
                — click Add back to return the player to the lineup.
              </span>
            </div>
            {(["home", "away"] as const).map((side) => {
              const entries = Object.entries(excludedFromGame[side]);
              if (entries.length === 0) return null;
              return (
                <div key={side} className="flex flex-wrap gap-1 items-center">
                  <span className="text-[10px] uppercase tracking-wide font-bold text-muted-foreground w-12 shrink-0">
                    {side === "home" ? "Home" : "Visitors"}
                  </span>
                  {entries.map(([code, name]) => (
                    <button
                      key={`${side}:${code}`}
                      type="button"
                      onClick={() => restoreExcluded(side, code)}
                      onPointerUp={(e) => {
                        // iOS Safari sometimes swallows the synthetic click
                        // on small buttons inside dashed-border containers
                        // (hover-first behavior). Fire restore on pointerup
                        // as a belt-and-braces fallback for touch input.
                        if (e.pointerType === "touch" && canEditLineup) {
                          e.preventDefault();
                          restoreExcluded(side, code);
                        }
                      }}
                      disabled={!canEditLineup}
                      style={{ touchAction: "manipulation", WebkitTapHighlightColor: "rgba(217,119,6,0.25)" }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] rounded border border-amber-400 bg-background active:bg-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-[11px] disabled:opacity-50 disabled:cursor-not-allowed select-none"
                      title={canEditLineup ? "Add back to lineup" : "Only the team captain, club admin, or super admin can restore players"}
                    >
                      <span className="font-mono text-muted-foreground">{code}</span>
                      <span className="font-medium">{name}</span>
                      <Undo2 className="w-3.5 h-3.5 text-primary" />
                      <span className="text-primary font-semibold">Add back</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}


        {!nsaPreSetup && (
        <div className="border rounded-lg overflow-hidden bg-card text-card-foreground">
          <table className="w-full text-xs bg-card text-card-foreground">
            <thead>
              <tr className="bg-muted/70 text-[10px] font-semibold">
                <th className="p-0" colSpan={bestOf + 6}>
                  <div className="grid items-center"
                    style={setupDone
                      ? { gridTemplateColumns: scoreColumns }
                      : { gridTemplateColumns: '28px 24px 72px 1fr 32px' }
                    }>
                    <span className="p-1 text-left">#</span>
                    <span className="p-1 text-left"></span>
                    {!(memberPage && setupDone) && <span className="p-1 text-left">Code</span>}
                    <span className="p-1 text-left">Player</span>
                    {setupDone && Array.from({ length: bestOf }, (_, i) => (
                      <span key={i} className="p-1 text-center">{i + 1}</span>
                    ))}
                    {setupDone && <span className="p-1 text-center">G</span>}
                    {setupDone && <span className="p-1 text-center" title="Total points">P</span>}
                    {!(memberPage && setupDone) && <span className="p-1"></span>}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {(() => { return null; })()}
              {positions.map((pos, idx) => {
                const hasPlayers = (pos.homeCode || pos.homeName) && (pos.awayCode || pos.awayName);
                const noGamesMarkedYet = !isSubmitted && positions.every(p => !p.completed && (!p.scores || p.scores.length === 0));
                const isFirstPlayable = noGamesMarkedYet && positions.findIndex(p => (p.homeCode || p.homeName) && (p.awayCode || p.awayName) && !p.completed) === idx;
                const hasResumableMarker = resumableMarker === idx;
                const pr = summary.posResults[idx];
                const liveGameIndex = pos.scores.length;
                const displayScores = pos.currentGame
                  ? [...pos.scores, { home: pos.currentGame.home, away: pos.currentGame.away }]
                  : pos.scores;
                // Total points = sum of all individual game scores
                const homeTotalPts = pos.scores.reduce((sum, s) => sum + s.home, 0);
                const awayTotalPts = pos.scores.reduce((sum, s) => sum + s.away, 0);
                // Live-aware: include the in-progress game so the ahead/behind
                // tint updates point-by-point during marking.
                const liveHomeTotal = displayScores.reduce((sum, s) => sum + s.home, 0);
                const liveAwayTotal = displayScores.reduce((sum, s) => sum + s.away, 0);
                const anyProgress = pos.completed || pos.scores.length > 0 || !!pos.currentGame;
                // Standard play: the winner is whoever wins the most GAMES.
                // Total points are only a tiebreak while games are level.
                const homeGamesLive = pos.scores.filter(s => s.home > s.away).length;
                const awayGamesLive = pos.scores.filter(s => s.away > s.home).length;
                const homeAhead = anyProgress && (homeGamesLive !== awayGamesLive
                  ? homeGamesLive > awayGamesLive
                  : liveHomeTotal > liveAwayTotal);
                const awayAhead = anyProgress && (homeGamesLive !== awayGamesLive
                  ? awayGamesLive > homeGamesLive
                  : liveAwayTotal > liveHomeTotal);

                const homeNameTint = homeAhead
                  ? "bg-green-500/20 text-green-700 dark:text-green-300 rounded px-1"
                  : awayAhead
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded px-1"
                  : "";
                const awayNameTint = awayAhead
                  ? "bg-green-500/20 text-green-700 dark:text-green-300 rounded px-1"
                  : homeAhead
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded px-1"
                  : "";
                const swapButton = (side: "home" | "away") => {
                  const rights = rightsForPosition(idx, side);
                  if (!rights.canCaptainEdit && !rights.canAdminCorrect) return null;
                  const correction = rights.canAdminCorrect;
                  return (
                    <button
                      onClick={() => setSwapTarget({ idx, side, correction })}
                      aria-label={`${correction ? "Correct" : "Replace"} the ${side} player of match ${idx + 1}`}
                      className={cn("rounded p-0.5 hover:bg-accent", correction ? "text-amber-600 hover:text-amber-700" : "text-muted-foreground hover:text-primary")}
                      title={correction
                        ? "Admin correction: change the recorded player (score stays as played)"
                        : "Replace player"}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                  );
                };
                return (
                  <tr key={idx} className={cn("border-t", pos.isForfeit && "bg-destructive/10")}>
                    <td className="p-0" colSpan={bestOf + 6}>
                      {/* Home row */}
                      <DroppableSlotRow
                        side="home"
                        idx={idx}
                        className={cn(
                          "grid items-center border-b",
                          pos.isForfeit && pos.forfeitSide === "home" && "bg-destructive/20 text-destructive line-through"
                        )}
                        style={setupDone
                          ? { gridTemplateColumns: scoreColumns }
                          : { gridTemplateColumns: '28px 24px 72px 1fr 88px' }
                        }>
                        <span className={cn("p-1 text-center font-bold text-sm border-r", !(memberPage && setupDone) && "row-span-2")}>{idx + 1}</span>
                        <SlotDragHandle side="home" idx={idx} code={pos.homeCode} name={pos.homeName} enabled={canEditLineup && !setupDone && !!pos.homeCode}>
                          <span className="text-xs font-black text-center bg-primary text-primary-foreground py-1 block">H</span>
                        </SlotDragHandle>
                        {!setupDone ? (
                          <>
                            <Input value={pos.homeCode} onChange={(e) => updatePosition(idx, "homeCode", e.target.value.toUpperCase())}
                              onBlur={() => handleCodeBlur(idx, "home")} placeholder="Code"
                              className="h-6 text-[9px] font-mono border-0 rounded-none bg-transparent px-1" disabled={isSubmitted} />
                            <span className="text-xs truncate px-1 text-green-700 flex items-center gap-1">
                              <span className="truncate">{pos.homeName}</span>
                              {isCaptainCode(pos.homeCode, "home") && (
                                <Badge className="text-[9px] px-1 py-0 h-4 bg-amber-500 text-white font-bold" title="Team captain">C</Badge>
                              )}
                              {doublesSubIssue(idx, "home") && (
                                <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4" title={doublesSubIssue(idx, "home") || ""}>Sub not allowed</Badge>
                              )}
                              {isSubstituted(pos.homeCode, idx, "home") && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-orange-400 text-orange-600 font-bold" title="Substitute (replaced original player)">SUB</Badge>
                              )}
                              {(() => {
                                const r = pos.homeCode ? nsaRosterMap.get(pos.homeCode.toUpperCase()) : null;
                                if (!r || r.played === 0) return null;
                                return (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 font-mono border-emerald-300 text-emerald-700" title={`NSA season: ${r.played} played`}>
                                    {r.won}W–{r.lost}L
                                  </Badge>
                                );
                              })()}
                            </span>
                            <span className="flex items-center justify-end gap-1 pr-1">
                              {pos.isForfeit && pos.forfeitSide === "home" && (
                                <>
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 border-destructive text-destructive font-bold">FORFEIT</Badge>
                                  {!isSubmitted && (
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`Undo forfeit for position ${idx + 1} (home)?\n\nThis clears the 15-0 sweep and the ${FORFEIT_PENALTY_POINTS}-point penalty so the game can be played/marked normally.`)) {
                                          undoForfeit(idx);
                                        }
                                      }}
                                      className="text-primary hover:bg-primary/10 rounded px-1.5 py-0.5 border border-primary/50 flex items-center gap-1 text-[10px] font-medium"
                                      title="Undo forfeit"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Undo
                                    </button>
                                  )}
                                </>
                              )}
                              {(() => {
                                const rights = rightsForPosition(idx, "home");
                                if (!rights.canCaptainEdit && !rights.canAdminCorrect) return null;
                                const correction = rights.canAdminCorrect;
                                return (
                                  <button
                                    onClick={() => setSwapTarget({ idx, side: "home", correction })}
                                    className={correction ? "text-amber-600 hover:text-amber-700" : "text-muted-foreground hover:text-primary"}
                                    title={correction
                                      ? "Admin correction: change the recorded player (score stays as played)"
                                      : "Replace player (pick from squad / reserves)"}
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                  </button>
                                );
                              })()}
                              {!isSubmitted && !pos.isForfeit && (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Mark home player at position ${idx + 1} as a forfeit?\n\nAway team will be awarded a clean ${bestOf === 5 ? '3-0' : '2-0'} (15-0 each game), and home team will lose ${FORFEIT_PENALTY_POINTS} penalty points.`)) {
                                      markForfeit(idx, "home");
                                    }
                                  }}
                                  className="text-muted-foreground hover:text-destructive"
                                  title="Forfeit player"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!isSubmitted && pos.isForfeit && pos.forfeitSide === "home" && (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Undo forfeit for position ${idx + 1}?`)) undoForfeit(idx);
                                  }}
                                  className="text-primary hover:bg-primary/10 rounded p-0.5 border border-primary/40"
                                  title="Undo forfeit"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                              {canEditLineup && pos.homeCode && (
                                <button
                                  onClick={() => handleClearSlot(idx, "home")}
                                  className="text-muted-foreground hover:text-destructive"
                                  title="Remove player from this game (captain / club admin only)"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          </>
                        ) : (
                          <>
                            {!memberPage && <span className="text-[9px] font-mono px-1 text-muted-foreground truncate">{pos.homeCode}</span>}
                            <span className="text-xs px-1 font-medium flex items-center gap-1 min-w-0">
                              <span className={cn("truncate transition-colors", homeNameTint)}>{pos.homeName || "—"}</span>
                              {memberPage && <small>{pos.homeCode}</small>}
                              {memberPage && swapButton("home")}
                              {isCaptainCode(pos.homeCode, "home") && (
                                <Badge className="text-[9px] px-1 py-0 h-4 bg-amber-500 text-white font-bold shrink-0" title="Team captain">C</Badge>
                              )}
                              {doublesSubIssue(idx, "home") && (
                                <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4" title={doublesSubIssue(idx, "home") || ""}>Sub not allowed</Badge>
                              )}
                              {isSubstituted(pos.homeCode, idx, "home") && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-orange-400 text-orange-600 font-bold shrink-0" title="Substitute (replaced original player)">SUB</Badge>
                              )}
                            </span>
                            {Array.from({ length: bestOf }, (_, gi) => (
                              <span key={gi} className={cn(
                                "text-center text-xs py-0.5",
                                displayScores[gi] && displayScores[gi].home > displayScores[gi].away ? "font-bold" : "text-muted-foreground",
                                gi === liveGameIndex && pos.currentGame && "bg-accent/15 ring-1 ring-accent/40 text-foreground animate-pulse"
                              )}>
                                {displayScores[gi]?.home ?? ""}
                              </span>
                            ))}
                            <span className="text-center text-xs font-bold py-0.5">{(pos.completed || pos.scores.length > 0) ? pr.homeWins : ""}</span>
                            <span className="text-center text-xs font-bold py-0.5 text-primary">{(pos.completed || pos.scores.length > 0) ? homeTotalPts : ""}</span>
                            <span className="member-score-buttons flex items-center justify-center gap-0.5">
                              {!memberPage && swapButton("home")}
                              {!memberPage && !isSubmitted && !pos.isForfeit && (pos.completed || pos.scores.length > 0) && (
                                <>
                                  <button
                                    onClick={() => setManualEntry(idx)}
                                    className="text-muted-foreground hover:text-primary hover:bg-accent rounded px-1 py-0.5 flex items-center gap-0.5"
                                    title="Edit scores"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                    <span className="text-[10px] font-medium">Edit scores</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (!window.confirm(`Scratch the recorded score for position ${idx + 1}?\n\nThis clears the game so it can be re-marked or re-entered.`)) return;
                                      clearScores(idx);
                                    }}
                                    className="text-muted-foreground hover:text-destructive hover:bg-accent rounded p-0.5"
                                    title="Scratch / clear scores"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {pos.isForfeit && pos.forfeitSide === "home" && (
                                <>
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-destructive text-destructive font-bold">FORFEIT</Badge>
                                  {!isSubmitted && (
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`Undo forfeit for position ${idx + 1}?\n\nThis clears the 15-0 sweep and the ${FORFEIT_PENALTY_POINTS}-point penalty so the game can be played/marked normally.`)) {
                                          undoForfeit(idx);
                                        }
                                      }}
                                      className="text-primary hover:bg-primary/10 rounded p-0.5 border border-primary/40"
                                      title="Undo forfeit"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </span>
                          </>
                        )}
                      </DroppableSlotRow>
                      {/* Away row */}
                      <DroppableSlotRow
                        side="away"
                        idx={idx}
                        className={cn(
                          "grid items-center",
                          pos.isForfeit && pos.forfeitSide === "away" && "bg-destructive/20 text-destructive line-through"
                        )}
                        style={setupDone
                          ? { gridTemplateColumns: scoreColumns }
                          : { gridTemplateColumns: '28px 24px 72px 1fr 88px' }
                        }>
                        <span></span>
                        <SlotDragHandle side="away" idx={idx} code={pos.awayCode} name={pos.awayName} enabled={canEditLineup && !setupDone && !!pos.awayCode}>
                          <span className="text-xs font-black text-center bg-accent text-accent-foreground py-1 block">V</span>
                        </SlotDragHandle>
                        {!setupDone ? (
                          <>
                            <Input value={pos.awayCode} onChange={(e) => updatePosition(idx, "awayCode", e.target.value.toUpperCase())}
                              onBlur={() => handleCodeBlur(idx, "away")} placeholder="Code"
                              className="h-6 text-[9px] font-mono border-0 rounded-none bg-transparent px-1" disabled={isSubmitted} />
                            <span className="text-xs truncate px-1 text-green-700 flex items-center gap-1">
                              <span className="truncate">{pos.awayName}</span>
                              {isCaptainCode(pos.awayCode, "away") && (
                                <Badge className="text-[9px] px-1 py-0 h-4 bg-amber-500 text-white font-bold" title="Team captain">C</Badge>
                              )}
                              {doublesSubIssue(idx, "away") && (
                                <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4" title={doublesSubIssue(idx, "away") || ""}>Sub not allowed</Badge>
                              )}
                              {isSubstituted(pos.awayCode, idx, "away") && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-orange-400 text-orange-600 font-bold" title="Substitute (replaced original player)">SUB</Badge>
                              )}
                              {(() => {
                                const r = pos.awayCode ? nsaRosterMap.get(pos.awayCode.toUpperCase()) : null;
                                if (!r || r.played === 0) return null;
                                return (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 font-mono border-emerald-300 text-emerald-700" title={`NSA season: ${r.played} played`}>
                                    {r.won}W–{r.lost}L
                                  </Badge>
                                );
                              })()}
                            </span>
                            <span className="flex items-center justify-end gap-1 pr-1">
                              {pos.isForfeit && pos.forfeitSide === "away" && (
                                <>
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 border-destructive text-destructive font-bold">FORFEIT</Badge>
                                  {!isSubmitted && (
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`Undo forfeit for position ${idx + 1} (away)?\n\nThis clears the 15-0 sweep and the ${FORFEIT_PENALTY_POINTS}-point penalty so the game can be played/marked normally.`)) {
                                          undoForfeit(idx);
                                        }
                                      }}
                                      className="text-primary hover:bg-primary/10 rounded px-1.5 py-0.5 border border-primary/50 flex items-center gap-1 text-[10px] font-medium"
                                      title="Undo forfeit"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Undo
                                    </button>
                                  )}
                                </>
                              )}
                              {(() => {
                                const rights = rightsForPosition(idx, "away");
                                if (!rights.canCaptainEdit && !rights.canAdminCorrect) return null;
                                const correction = rights.canAdminCorrect;
                                return (
                                  <button
                                    onClick={() => setSwapTarget({ idx, side: "away", correction })}
                                    className={correction ? "text-amber-600 hover:text-amber-700" : "text-muted-foreground hover:text-primary"}
                                    title={correction
                                      ? "Admin correction: change the recorded player (score stays as played)"
                                      : "Replace player (pick from squad / reserves)"}
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                  </button>
                                );
                              })()}
                              {!isSubmitted && !pos.isForfeit && (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Mark away player at position ${idx + 1} as a forfeit?\n\nHome team will be awarded a clean ${bestOf === 5 ? '3-0' : '2-0'} (15-0 each game), and away team will lose ${FORFEIT_PENALTY_POINTS} penalty points.`)) {
                                      markForfeit(idx, "away");
                                    }
                                  }}
                                  className="text-muted-foreground hover:text-destructive"
                                  title="Forfeit player"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!isSubmitted && pos.isForfeit && pos.forfeitSide === "away" && (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Undo forfeit for position ${idx + 1}?`)) undoForfeit(idx);
                                  }}
                                  className="text-primary hover:bg-primary/10 rounded p-0.5 border border-primary/40"
                                  title="Undo forfeit"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                              {canEditLineup && pos.awayCode && (
                                <button
                                  onClick={() => handleClearSlot(idx, "away")}
                                  className="text-muted-foreground hover:text-destructive"
                                  title="Remove player from this game (captain / club admin only)"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          </>
                        ) : (
                          <>
                            {!memberPage && <span className="text-[9px] font-mono px-1 text-muted-foreground truncate">{pos.awayCode}</span>}
                            <span className="text-xs px-1 font-medium flex items-center gap-1 min-w-0">
                              <span className={cn("truncate transition-colors", awayNameTint)}>{pos.awayName || "—"}</span>
                              {memberPage && <small>{pos.awayCode}</small>}
                              {memberPage && swapButton("away")}
                              {isCaptainCode(pos.awayCode, "away") && (
                                <Badge className="text-[9px] px-1 py-0 h-4 bg-amber-500 text-white font-bold shrink-0" title="Team captain">C</Badge>
                              )}
                              {doublesSubIssue(idx, "away") && (
                                <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4" title={doublesSubIssue(idx, "away") || ""}>Sub not allowed</Badge>
                              )}
                              {isSubstituted(pos.awayCode, idx, "away") && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-orange-400 text-orange-600 font-bold shrink-0" title="Substitute (replaced original player)">SUB</Badge>
                              )}
                            </span>
                            {Array.from({ length: bestOf }, (_, gi) => (
                              <span key={gi} className={cn(
                                "text-center text-xs py-0.5",
                                displayScores[gi] && displayScores[gi].away > displayScores[gi].home ? "font-bold" : "text-muted-foreground",
                                gi === liveGameIndex && pos.currentGame && "bg-accent/15 ring-1 ring-accent/40 text-foreground animate-pulse"
                              )}>
                                {displayScores[gi]?.away ?? ""}
                              </span>
                            ))}
                            <span className="text-center text-xs font-bold py-0.5">{(pos.completed || pos.scores.length > 0) ? pr.awayWins : ""}</span>
                            <span className="text-center text-xs font-bold py-0.5 text-primary">{(pos.completed || pos.scores.length > 0) ? awayTotalPts : ""}</span>
                            {/* Action buttons */}
                            <span className="member-score-buttons flex items-center justify-center gap-0.5">
                              {!memberPage && swapButton("away")}
                              {(() => {
                                const lockKey = `${fixtureId}|${idx + 1}`;
                                const lock = markerLocks[lockKey];
                                const isLockFresh = markerLocksFresh.has(lockKey);
                                const showView = isLockFresh && lock && lock.user_id !== user?.id;
                                if (!showView) return null;
                                return (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button
                                        onClick={() => setViewingPosition(idx)}
                                        className="bg-destructive text-destructive-foreground rounded p-0.5 hover:bg-destructive/90 live-slow-pulse"
                                        title={`Live · ${lock.user_name} is marking — tap to view`}
                                      >
                                        <Eye className="w-3.5 h-3.5" />{memberPage && "Watch"}
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent side="left" className="max-w-[220px]">
                                      🔴 LIVE — {lock.user_name} is marking. Tap to follow live.
                                    </TooltipContent>
                                  </Tooltip>
                                );
                              })()}
                              {!isSubmitted && !pos.completed && (
                                <>
                                  {hasPlayers && (
                                    <Tooltip open={isFirstPlayable && !hasResumableMarker && firstHintVisible ? true : undefined}>
                                      <TooltipTrigger asChild>
                                        <button
                                          onClick={() => {
                                            if (hasResumableMarker) {
                                              setActiveMarker(idx);
                                              return;
                                            }
                                            startMarking(idx);
                                          }}
                                          className={cn(
                                            "bg-primary text-primary-foreground rounded p-0.5 hover:bg-primary/80",
                                            (isFirstPlayable || hasResumableMarker) && "animate-pulse ring-2 ring-accent ring-offset-1 ring-offset-background shadow-lg shadow-accent/40"
                                          )}
                                          title={hasResumableMarker ? "Resume live game" : "Mark game live"}
                                        >
                                          <Play className="w-3.5 h-3.5" />{memberPage && (hasResumableMarker ? "Resume" : "Mark")}
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent side="left" className="max-w-[220px]">
                                        {isFirstPlayable
                                          ? "Start marking your first game by clicking this Play button — live scoring will open for this position."
                                          : "Mark game live"}
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                  {(hasPlayers || (memberPage && pos.scores.length > 0)) && (
                                    <button
                                      onClick={() => {
                                        // Member pages have one button for both: a next game is added in the window itself.
                                        if (memberPage && pos.scores.length > 0) { setManualEntry(idx); return; }
                                        const gamesToWin = bestOf === 5 ? 3 : 2;
                                        let hw = 0, aw = 0;
                                        for (const s of pos.scores) { if (s.home > s.away) hw++; else if (s.away > s.home) aw++; }
                                        const matchDecided = hw >= gamesToWin || aw >= gamesToWin;
                                        const last = pos.scores[pos.scores.length - 1];
                                        const lastInProgress = last && last.home === last.away;
                                        if (pos.scores.length === 0) {
                                          addGame(idx);
                                        } else if (!matchDecided && !lastInProgress && pos.scores.length < bestOf) {
                                          addGame(idx);
                                        }
                                        setManualEntry(idx);
                                      }}
                                      className="text-primary hover:bg-accent rounded px-1.5 py-0.5 flex items-center gap-0.5 border border-primary/40"
                                      title="Enter scores manually"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                      <span className="text-[10px] font-semibold">{memberPage && pos.scores.length > 0 ? "Edit scores" : "Enter result"}</span>
                                    </button>
                                  )}
                                  {(pos.completed || pos.scores.length > 0) && (
                                    <button
                                      onClick={() => {
                                        if (!window.confirm(`Scratch the recorded score for position ${idx + 1}?\n\nThis clears the game so it can be re-marked or re-entered.`)) return;
                                        clearScores(idx);
                                      }}
                                      className="text-muted-foreground hover:text-destructive hover:bg-accent rounded p-0.5"
                                      title="Scratch / clear scores"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </>
                              )}
                              {!isSubmitted && pos.completed && !pos.isForfeit && (
                                <>
                                  <button
                                    onClick={() => {
                                      if (!window.confirm(`Re-mark position ${idx + 1} live?\n\nThe recorded score is cleared and the marker opens.`)) return;
                                      clearScores(idx);
                                      startMarking(idx);
                                    }}
                                    className="bg-primary/80 text-primary-foreground rounded p-0.5 hover:bg-primary"
                                    title="Re-mark this game live"
                                  >
                                    <Play className="w-3.5 h-3.5" />{memberPage && "Mark again"}
                                  </button>
                                  <button
                                    onClick={() => setManualEntry(idx)}
                                    className="text-muted-foreground hover:text-primary hover:bg-accent rounded px-1 py-0.5 flex items-center gap-0.5"
                                    title="Edit scores"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                    <span className="text-[10px] font-medium">Edit scores</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      if (!window.confirm(`Scratch the recorded score for position ${idx + 1}?\n\nThis clears the game so it can be re-marked or re-entered.`)) return;
                                      clearScores(idx);
                                    }}
                                    className="text-muted-foreground hover:text-destructive hover:bg-accent rounded p-0.5"
                                    title="Scratch / clear scores"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {pos.isForfeit && pos.forfeitSide === "away" && (
                                <>
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-destructive text-destructive font-bold">FORFEIT</Badge>
                                  {!isSubmitted && (
                                    <button
                                      onClick={() => {
                                        if (window.confirm(`Undo forfeit for position ${idx + 1}?\n\nThis clears the 15-0 sweep and the ${FORFEIT_PENALTY_POINTS}-point penalty so the game can be played/marked normally.`)) {
                                          undoForfeit(idx);
                                        }
                                      }}
                                      className="text-primary hover:bg-primary/10 rounded p-0.5 border border-primary/40"
                                      title="Undo forfeit"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </span>
                          </>
                        )}
                      </DroppableSlotRow>
                    </td>
                  </tr>
                );
              })}

              {/* Totals rows */}
              {setupDone && (
                <>
                  {(() => {
                    const buttonRowSpan = displaySummary.opbEnabled ? 3 : 2;
                    return (
                      <>
                        <tr className="bg-muted/60 text-[10px] font-black border-t">
                          <td colSpan={2 + bestOf} />
                          <td className="text-center p-1 bg-primary text-primary-foreground">H</td>
                          <td className="text-center p-1 bg-accent text-accent-foreground">V</td>
                        </tr>
                        <tr className="bg-muted/40 font-semibold text-xs border-t">
                          <td
                            rowSpan={buttonRowSpan}
                            colSpan={2}
                            className="p-2 text-center align-middle"
                          >
                            {!isSubmitted && canEditLineup && (
                              <Button
                                size="lg"
                                disabled={fixtureStarted}
                                title={fixtureStarted ? "Players are locked once scoring has started — use the swap icon on an unplayed rubber" : undefined}
                                className="text-sm font-semibold bg-gradient-to-r from-primary via-primary to-accent text-primary-foreground shadow-lg hover:shadow-xl hover:opacity-95 transition-all h-12 px-5 mx-auto flex"
                                onClick={() => {
                                  // Go straight to the tap-to-pick wizard; only fall back to the
                                  // manual setup grid when no NSA roster is available.
                                  if (nsaLive) {
                                    setWizardStartEmpty(true);
                                    setSelectWizardOpen(true);
                                  }
                                  else { editingLineupRef.current = true; setSetupDone(false); }
                                }}
                              >
                                <Users className="w-4 h-4 mr-2" /> Edit / Select Players
                              </Button>
                            )}
                          </td>
                          <td colSpan={bestOf} className="p-1 text-right">SUB TOTALS (G)</td>
                          <td className="text-center p-1">{displaySummary.homeTotalGames}</td>
                          <td className="text-center p-1">{displaySummary.awayTotalGames}</td>
                        </tr>
                        <tr className="bg-muted/40 font-semibold text-xs">
                          <td colSpan={bestOf} className="p-1 text-right">BONUS (WIN)</td>
                          <td className="text-center p-1">{displaySummary.homeMatchBonus}</td>
                          <td className="text-center p-1">{displaySummary.awayMatchBonus}</td>
                        </tr>
                        {displaySummary.opbEnabled && (
                          <tr className="bg-muted/40 font-semibold text-xs">
                            <td colSpan={bestOf} className="p-1 text-right">
                              ORIGINAL PLAYERS (×{displaySummary.opbValue})
                              {canAdjustLeaguePoints && (originalCountAdj.home !== 0 || originalCountAdj.away !== 0) && (
                                <span className="ml-2 text-[10px] text-amber-700 dark:text-amber-300 font-normal">
                                  (admin adj H:{originalCountAdj.home >= 0 ? `+${originalCountAdj.home}` : originalCountAdj.home}, V:{originalCountAdj.away >= 0 ? `+${originalCountAdj.away}` : originalCountAdj.away})
                                </span>
                              )}
                            </td>
                            <td className="text-center p-1">
                              <div className="flex items-center justify-center gap-1">
                                {canAdjustLeaguePoints && (
                                  <button
                                    type="button"
                                    onClick={() => setOriginalCountAdj((p) => ({ ...p, home: p.home - 1 }))}
                                    className="w-5 h-5 rounded border border-border bg-background hover:bg-muted text-xs leading-none"
                                    title="Subtract 1 original player (home)"
                                  >−</button>
                                )}
                                <span>{displaySummary.homeOriginalCount} = {displaySummary.homeOriginalBonus}</span>
                                {canAdjustLeaguePoints && (
                                  <button
                                    type="button"
                                    onClick={() => setOriginalCountAdj((p) => ({ ...p, home: p.home + 1 }))}
                                    className="w-5 h-5 rounded border border-border bg-background hover:bg-muted text-xs leading-none"
                                    title="Add 1 original player (home)"
                                  >+</button>
                                )}
                              </div>
                            </td>
                            <td className="text-center p-1">
                              <div className="flex items-center justify-center gap-1">
                                {canAdjustLeaguePoints && (
                                  <button
                                    type="button"
                                    onClick={() => setOriginalCountAdj((p) => ({ ...p, away: p.away - 1 }))}
                                    className="w-5 h-5 rounded border border-border bg-background hover:bg-muted text-xs leading-none"
                                    title="Subtract 1 original player (away)"
                                  >−</button>
                                )}
                                <span>{displaySummary.awayOriginalCount} = {displaySummary.awayOriginalBonus}</span>
                                {canAdjustLeaguePoints && (
                                  <button
                                    type="button"
                                    onClick={() => setOriginalCountAdj((p) => ({ ...p, away: p.away + 1 }))}
                                    className="w-5 h-5 rounded border border-border bg-background hover:bg-muted text-xs leading-none"
                                    title="Add 1 original player (away)"
                                  >+</button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })()}
                  <tr className="bg-muted/40 font-semibold text-xs">
                    <td colSpan={2} className="p-1 text-right">BONUS POINTS</td>
                    <td colSpan={bestOf} />
                    <td className="text-center p-1">{displaySummary.homeBonusPoints}</td>
                    <td className="text-center p-1">{displaySummary.awayBonusPoints}</td>
                  </tr>
                  {(displaySummary.homePenaltyPoints > 0 || displaySummary.awayPenaltyPoints > 0) && (
                    <tr className="bg-destructive/10 font-semibold text-xs text-destructive">
                      <td colSpan={2} className="p-1 text-right">FORFEIT PENALTY</td>
                      <td colSpan={bestOf} />
                      <td className="text-center p-1">{displaySummary.homePenaltyPoints > 0 ? `-${displaySummary.homePenaltyPoints}` : ""}</td>
                      <td className="text-center p-1">{displaySummary.awayPenaltyPoints > 0 ? `-${displaySummary.awayPenaltyPoints}` : ""}</td>
                    </tr>
                  )}
                  <tr className="bg-muted/60 font-bold text-sm">
                    <td colSpan={2} className="p-1 text-right">TOTAL</td>
                    <td colSpan={bestOf} />
                    <td className="text-center p-1">{displaySummary.homeTotal}</td>
                    <td className="text-center p-1">{displaySummary.awayTotal}</td>
                  </tr>
                  <tr className="bg-primary/10 font-bold text-sm border-t-2 border-primary/30">
                    <td colSpan={2} className="p-1 text-right text-primary">TOTAL POINTS (P)</td>
                    <td colSpan={bestOf} />
                    <td className="text-center p-1 text-primary">{displaySummary.homeAllPoints}</td>
                    <td className="text-center p-1 text-primary">{displaySummary.awayAllPoints}</td>
                  </tr>

                </>
              )}
            </tbody>
          </table>
        </div>
        )}
        </DndContext>

        {/* Winner badge */}
        {setupDone && summary.winner !== "draw" && positions.some(p => p.completed) && (
          <div className="text-center">
            <Badge className="bg-green-500/15 text-green-700 text-xs">
              <Trophy className="w-3 h-3 mr-1" />
              {summary.winner === "home" ? homeCode : awayCode} wins
            </Badge>
          </div>
        )}

        {isMarkOnly && !setupDone && !isSubmitted && (
          <div className="rounded-md border p-3 text-xs text-muted-foreground text-center">
            This game hasn't been set up yet. A captain, admin or one of the lineup players must tap <b>Set up</b> first — then you can mark it here.
          </div>
        )}

        {/* Setup / scoring buttons */}
        {!setupDone && !isSubmitted && !nsaPreSetup && !isMarkOnly && (
          <div className="space-y-2">
            <Button
              size="sm"
              variant="ghost"
              className="w-full text-xs text-muted-foreground hover:text-foreground"
              onClick={handleResetToDefault}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Reset to default league players
            </Button>
            <Button className="w-full" size="sm" onClick={() => handleSaveSetup()} disabled={!setupValid || savingSetup}>
              {savingSetup ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
              Complete Setup
            </Button>
            <p className="text-[10px] text-muted-foreground text-center">Lineup remains editable until results are submitted.</p>
            {lineupSavedAt && (
              <p className="text-[10px] text-center text-emerald-700 dark:text-emerald-400 font-medium">
                <Check className="w-3 h-3 inline mr-1" />
                Lineup saved {format(new Date(lineupSavedAt), "HH:mm")} — reserves will still be here when the match starts.
              </p>
            )}

          </div>
        )}

        {/* Signatures */}
        {setupDone && !isSubmitted && (
          <div className="flex gap-2">
            <SignaturePad label={homeSigLabel} onSave={setHomeSig} />
            <SignaturePad label={awaySigLabel} onSave={setAwaySig} />
          </div>
        )}

        {/* Submit */}
        {setupDone && !isSubmitted && (
          <>
            {positions.some(p => (p.scores?.length ?? 0) > 0 || p.completed || p.isForfeit) && (
              <div className="rounded-md border-2 border-amber-500/60 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                <div className="font-bold mb-1 flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  Scores entered but NOT yet on the standings
                </div>
                <p className="leading-snug">
                  These results are saved as a <b>draft</b> only. They will not appear on the league standings until both captains sign and you press <b>Submit Results</b> below.
                </p>
              </div>
            )}
            <Button
              className="w-full font-semibold shadow-lg ring-2 ring-primary/30"
              size="sm"
              onClick={handleSubmit}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
              Submit Results to Standings
            </Button>
          </>
        )}

        {/* NSA Post — only for fixtures linked to NSA (team codes resolve in NSA roster) */}
        {setupDone && activeMember?.id && nsaLive && (
          <Button variant="outline" className="w-full border-amber-500/50 text-amber-700 hover:bg-amber-500/10" size="sm" onClick={() => setNsaDialogOpen(true)}>
            <Send className="w-4 h-4 mr-1" /> Post to NSA
          </Button>
        )}

        {isSubmittedLocked && !adminOverride && (
          <div className="text-center py-2 space-y-2">
            <Badge className="bg-green-500/15 text-green-700 text-sm px-4 py-1">
              <Check className="w-4 h-4 mr-1" /> Results Submitted
            </Badge>
            {canEditSubmittedScores && (
              <div>
                <Button size="sm" variant="outline" onClick={() => { setAdminOverride(true); toast.info("Edit mode — change scores then press Submit again."); }}>
                  <Edit3 className="w-4 h-4 mr-1" /> {isClubAdmin ? "Admin: Edit Submitted Scores" : "Edit Submitted Scores"}
                </Button>
              </div>
            )}
          </div>
        )}

        {isSubmittedLocked && adminOverride && (
          <div className="rounded-md border-2 border-destructive/60 bg-destructive/10 p-3 text-xs">
            <div className="font-bold mb-1">Admin override active</div>
            <p className="leading-snug">You're editing previously submitted results. Press <b>Submit Results</b> below to overwrite the standings.</p>
          </div>
        )}

        {!isSubmittedLocked && isFixturePast && canManageLeagueResults && (
          <div className="rounded-md border-2 border-amber-500/60 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="font-bold mb-1">Overdue fixture — admin entry</div>
            <p className="leading-snug">This match date has passed and no results were submitted. As an admin, you can enter scores below and submit on behalf of the captains.</p>
          </div>
        )}

        {(canAdjustLeaguePoints || isHomeCaptain || isAwayCaptain) && (
          <div className="rounded-md border border-dashed border-destructive/40 bg-destructive/5 p-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-destructive">
              {isClubAdmin ? "Admin tools" : canEditSubmittedScores ? "League organiser tools" : "Captain shortcut"}
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              Skip the rubber-by-rubber workflow and enter the final total points directly. Useful for catch-up fixtures or results imported from outside (e.g. NSA scrape).
            </p>
            <Button
              size="sm"
              variant="outline"
              className="w-full border-destructive/50 text-destructive hover:bg-destructive/10"
              onClick={() => setAdminManualOpen(true)}
            >
              <Edit3 className="w-4 h-4 mr-1" />
              {isSubmittedLocked ? "Adjust Final Score" : "Enter Final Score Manually"}
            </Button>

            {canManageLeagueResults && fixtureId && (
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() => setLadderPreviewOpen(true)}
              >
                <Trophy className="w-4 h-4 mr-1" />
                Preview ladder impact
              </Button>
            )}


            {/* Post-play correction: recalculated bonus / totals awaiting admin save */}
            {canAdjustLeaguePoints && existingResult && (() => {
              const savedHome = Number((existingResult as any).home_total_points ?? 0);
              const savedAway = Number((existingResult as any).away_total_points ?? 0);
              const savedHomeBonus = Number((existingResult as any).home_bonus_points ?? 0);
              const savedAwayBonus = Number((existingResult as any).away_bonus_points ?? 0);
              const drift =
                savedHome !== displaySummary.homeTotal ||
                savedAway !== displaySummary.awayTotal ||
                savedHomeBonus !== displaySummary.homeBonusPoints ||
                savedAwayBonus !== displaySummary.awayBonusPoints;
              if (!drift) return null;
              return (
                <div className="pt-2 border-t border-amber-500/30 space-y-2">
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Points recalculated from the current recorded players (scores unchanged).
                    <br />
                    Bonus: <b>{savedHomeBonus} → {displaySummary.homeBonusPoints}</b> home, <b>{savedAwayBonus} → {displaySummary.awayBonusPoints}</b> away.
                    <br />
                    Total: <b>{savedHome} → {displaySummary.homeTotal}</b> home, <b>{savedAway} → {displaySummary.awayTotal}</b> away.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full border-amber-500/60 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                    disabled={savingCorrectedTotals || !fixtureId || !user}
                    onClick={async () => {
                      if (!fixtureId || !user) return;
                      setSavingCorrectedTotals(true);
                      try {
                        const prevMf = (existingResult?.match_format as any) || {};
                        const { error } = await supabase.from("league_fixture_results" as any).upsert({
                          fixture_id: fixtureId,
                          home_total_games: displaySummary.homeTotalGames,
                          away_total_games: displaySummary.awayTotalGames,
                          home_bonus_points: displaySummary.homeBonusPoints,
                          away_bonus_points: displaySummary.awayBonusPoints,
                          home_penalty_points: displaySummary.homePenaltyPoints,
                          away_penalty_points: displaySummary.awayPenaltyPoints,
                          home_total_points: displaySummary.homeTotal,
                          away_total_points: displaySummary.awayTotal,
                          winner: displaySummary.winner,
                          match_format: { ...prevMf, originalCountAdjustment: originalCountAdj },
                        } as any, { onConflict: "fixture_id" });
                        if (error) throw error;
                        toast.success("Corrected bonus points and totals saved");
                        queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
                        queryClient.invalidateQueries({ queryKey: ["internal-standings"] });
                      } catch (err: any) {
                        toast.error(err.message || "Failed to save corrected points");
                      } finally {
                        setSavingCorrectedTotals(false);
                      }
                    }}
                  >
                    {savingCorrectedTotals ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                    Save corrected points &amp; standings
                  </Button>
                </div>
              );
            })()}

            {displaySummary.opbEnabled && (() => {
              const savedAdj = ((existingResult?.match_format as any)?.originalCountAdjustment) || { home: 0, away: 0 };
              const dirty = (savedAdj.home || 0) !== originalCountAdj.home || (savedAdj.away || 0) !== originalCountAdj.away;
              if (!dirty) return null;
              return (
                <div className="pt-2 border-t border-destructive/20 space-y-2">
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Original-player bonus adjustment pending — Home delta <b>{originalCountAdj.home >= 0 ? `+${originalCountAdj.home}` : originalCountAdj.home}</b>, Away delta <b>{originalCountAdj.away >= 0 ? `+${originalCountAdj.away}` : originalCountAdj.away}</b>. Apply this without re-entering the scorecard.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full border-amber-500/60 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                    disabled={savingOpbAdj || !fixtureId || !user}
                    onClick={async () => {
                      if (!fixtureId || !user) return;
                      setSavingOpbAdj(true);
                      try {
                        const prevMf = (existingResult?.match_format as any) || {};
                        const { error } = await supabase.from("league_fixture_results" as any).upsert({
                          fixture_id: fixtureId,
                          home_total_games: displaySummary.homeTotalGames,
                          away_total_games: displaySummary.awayTotalGames,
                          home_bonus_points: displaySummary.homeBonusPoints,
                          away_bonus_points: displaySummary.awayBonusPoints,
                          home_penalty_points: displaySummary.homePenaltyPoints,
                          away_penalty_points: displaySummary.awayPenaltyPoints,
                          home_total_points: displaySummary.homeTotal,
                          away_total_points: displaySummary.awayTotal,
                          winner: displaySummary.winner,
                          match_format: { ...prevMf, originalCountAdjustment: originalCountAdj },
                        } as any, { onConflict: "fixture_id" });
                        if (error) throw error;
                        toast.success("Original-player bonus adjustment saved");
                        queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
                        queryClient.invalidateQueries({ queryKey: ["internal-standings"] });
                      } catch (err: any) {
                        toast.error(err.message || "Failed to save adjustment");
                      } finally {
                        setSavingOpbAdj(false);
                      }
                    }}
                  >
                    {savingOpbAdj ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                    Save bonus adjustment
                  </Button>
                </div>
              );
            })()}
          </div>
        )}


        <p className="text-[10px] text-muted-foreground text-center">
          Bonus points follow league rules: {leagueRules?.bonus_points_mode === "per_game_won" ? `+${leagueRules?.bonus_points_value ?? 1} per game won (both teams)` : leagueRules?.bonus_points_mode === "fixed_winner" ? `+${leagueRules?.bonus_points_value ?? 1} flat to fixture winner` : `+${leagueRules?.bonus_points_value ?? 1} to winning team for each rubber they won`}{summary.opbEnabled ? `, plus +${summary.opbValue} per original (non-reserve) player who plays` : ""}. Forfeit: opponent gets a clean sweep and the absent side loses {FORFEIT_PENALTY_POINTS} points.
        </p>
      </div>

      <div className="px-4 py-4 mt-4">
        {!memberPage && <Button
          variant="outline"
          className="w-full h-10 text-sm"
          onClick={() => {
            // Prefer browser history so admin returns to the same league
            // (e.g. the 3rd league standings they were drilling into).
            if (window.history.length > 1) navigate(-1);
            else navigate(leagueGamesHome);
          }}
        >
          <ChevronLeft className="w-4 h-4 mr-1.5" />
          Back
        </Button>}
      </div>


      {swapTarget && (
        <LineupSwapDialog
          open={!!swapTarget}
          onOpenChange={(o) => { if (!o) setSwapTarget(null); }}
          teamCode={swapTarget.side === "home" ? homeCode : awayCode}
          side={swapTarget.side}
          position={swapTarget.idx + 1}
          currentName={swapTarget.side === "home" ? positions[swapTarget.idx].homeName : positions[swapTarget.idx].awayName}
          currentCode={swapTarget.side === "home" ? positions[swapTarget.idx].homeCode : positions[swapTarget.idx].awayCode}
          pairPlayers={doublesInfo?.isDoubles
            ? splitPairLabelDisplay(swapTarget.side === "home" ? positions[swapTarget.idx].homeName : positions[swapTarget.idx].awayName)
            : null}
          inUseCodes={buildInUseMap(swapTarget.side)}
          associationId={fixtureRulesAssociationId ?? null}
          fixtureDate={fixture?.fixture_date ?? null}
          allowMultiFixturePerNight={!!leagueRules?.allow_multi_fixture_per_night}
          subRules={leagueRules}
          onSelect={handleSwap}
          onClear={() => handleClearSlot(swapTarget.idx, swapTarget.side)}
        />
      )}

      <SelectLineupWizard
        open={selectWizardOpen}
        onOpenChange={(open) => {
          setSelectWizardOpen(open);
          if (!open) setWizardStartEmpty(false);
        }}
        homeCode={fixture?.home_team_code}
        awayCode={fixture?.away_team_code}
        homePlayers={nsaHomeTeam?.players || []}
        awayPlayers={nsaAwayTeam?.players || []}
        teamSize={positions.length}
        initialHome={wizardStartEmpty ? [] : positions.map((p) => ({ code: p.homeCode, name: p.homeName }))}
        initialAway={wizardStartEmpty ? [] : positions.map((p) => ({ code: p.awayCode, name: p.awayName }))}
        onApply={(home, away) => {
          handleWizardApply(home, away);
          // Compute the same lineup the wizard just applied and save it so the
          // user lands directly on the scoring screen after selecting players.
          const nextPositions = positions.map((p, i) => ({
            ...p,
            homeCode: home[i]?.code || "",
            homeName: home[i]?.name || "",
            awayCode: away[i]?.code || "",
            awayName: away[i]?.name || "",
          }));
          handleSaveSetup(nextPositions);
        }}
      />

      {activeMember?.id && nsaLive && (
        <NsaSubmitDialog
          open={nsaDialogOpen}
          onOpenChange={setNsaDialogOpen}
          clubMemberId={activeMember.id}
          fixtureRowId={fixture?.id}
          homeTeamCode={fixture?.home_team_code}
          awayTeamCode={fixture?.away_team_code}
          fixtureDate={fixture?.fixture_date}
          matches={positions.map((p) => ({
            home_nsf: (p.homeCode || "").toUpperCase(),
            away_nsf: (p.awayCode || "").toUpperCase(),
            home_player_name: p.homeName,
            away_player_name: p.awayName,
            games: (p.scores || []).slice(0, 5).map((s) => [s.home, s.away] as [number, number]),
          }))}
        />
      )}

      <AlertDialog open={nsaPromptOpen} onOpenChange={setNsaPromptOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post this scorecard to NSA?</AlertDialogTitle>
            <AlertDialogDescription>
              Results are submitted to the standings. This is an NSA-affiliated fixture —
              post the scorecard to NSA now. Once submitted the scorecard is locked, so if
              you skip this you'll need an admin to re-open it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setNsaPromptOpen(false);
                if (window.history.length > 1) navigate(-1);
                else navigate(leagueGamesHome);
              }}
            >
              Not now
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setNsaPromptOpen(false);
                setNsaDialogOpen(true);
              }}
            >
              <Send className="w-4 h-4 mr-1" /> Post to NSA
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>



      {(canAdjustLeaguePoints || isHomeCaptain || isAwayCaptain) && fixtureId && (
        <AdminManualScoreDialog
          open={adminManualOpen}
          onOpenChange={setAdminManualOpen}
          fixtureId={fixtureId}
          homeCode={homeCode}
          awayCode={awayCode}
          fixtureDate={(fixture as any)?.fixture_date ?? null}
          fixtureStartTime={(fixture as any)?.start_time ?? null}
          existing={existingResult as any}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ["league-fixture-result", fixtureId] });
            queryClient.invalidateQueries({ queryKey: ["internal-standings"] });
          }}
        />
      )}

      {canManageLeagueResults && fixtureId && (
        <LadderImpactPreview
          open={ladderPreviewOpen}
          onOpenChange={setLadderPreviewOpen}
          fixtureId={fixtureId}
        />
      )}
    </div>
  );
}
