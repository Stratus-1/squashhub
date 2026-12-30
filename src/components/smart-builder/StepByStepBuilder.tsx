import { canonicalJson, setupChangedElsewhere, STALE_SETUP_MESSAGE } from "@/lib/smart-builder/stale-setup";
import { refreshedStages, removeCourtBlockFromStages, mainRoundGroupKey, nextMainRoundName } from "@/lib/smart-builder/schedule-refresh";
import { PlayByCourtBlocks, type PlayByBlock } from "./PlayByCourtBlocks";
import { courtSlots } from "@/lib/bookings/court-slots";
import { bookableSlots, bookPlanSlots, loadPlanBookings, retirePlanReservations, slotsForPlayerBlock } from "@/lib/smart-builder/stage-bookings";
import type { SquadRow } from "@/lib/juniors/squads";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { loadPlayerNames } from "@/lib/smart-builder/player-names";
import { reconcileFixedStages, scheduleTimedRounds } from "@/lib/tournaments/formal-stage-schedule";
import { hasCourtId, uniqueCourtIds, uniqueCourtIdStrings } from "@/lib/tournaments/court-ids";
import { crossoverLabel, samePositionLabel } from "@/lib/smart-builder/playoff-chain";
import { swissConfirmIssues, swissProgression, knockoutRoundsFor, knockoutConfirmIssues, roundsBreakdown } from "@/lib/smart-builder/swiss-progression";
import { buildSlots, minutesToTime, timeToMinutes } from "@/lib/tournaments/self-schedule";
import { toast } from "sonner";
import { fromExt } from "@/lib/supabase-ext";
import { fetchClubVisitors, promoteVisitors, type ClubVisitor } from "@/lib/tournaments/visitor-promotion";
import { categoryDisplayName, categoryLabelOnlyChange } from "@/lib/smart-builder/category-labels";
import { syncSwissRoundsToSpec } from "@/lib/smart-builder/sync-live-rounds";
import { RIVERSIDE_CLUB_ID } from "@/lib/tournaments/swiss-riverside-aabb-charts";
import { dayPlanPilot, mirrorAnswerDays } from "@/lib/tournaments/day-plan-edit";
import { canonicalDays } from "@/lib/smart-builder/day-plan-store";
import { dateRangeValid, setupDaySteps, tournamentDateRange } from "@/lib/smart-builder/setup-day-steps";
import { roundCountCheck } from "@/lib/smart-builder/round-count-check";
import { assertTournamentPairingWritable, isFrozenUitsigTournament } from "@/lib/tournaments/swiss-sequencing-policy";

/** Copies saved Structure Swiss round counts into a running tournament (never below rounds that already have games). */
/**
 * Done & lock / Save structure is an explicit organiser action: keep the tournament's
 * saved setup answers in step, otherwise reopening loads the older server copy and
 * the structure picks (e.g. planned play-offs) appear lost. Games/bookings untouched.
 */
async function persistStructureAnswers(tid: string | null | undefined, answers: any, nameOnly = false, baseline?: { current: string | null }) {
  if (!tid || !answers) return true;
  try {
    assertTournamentPairingWritable(tid);
    const cur = await loadLifecycle(tid);
    if (!cur) return false;
    if (baseline && setupChangedElsewhere(cur.answers, baseline.current)) throw new Error(STALE_SETUP_MESSAGE);
    const plan = drawPlanOf(answers);
    await saveLifecycle(tid, { ...cur, answers, format_plan: nameOnly ? cur.format_plan : plan });
    if (baseline) baseline.current = canonicalJson(answers);
    if (nameOnly) return true;
    const added = await attachTimelinePlayoffs(tid, plan);
    const n = await createPlannedPlayoffFixtures(tid, plan);
    if (added || n) toast.success(`Planned play-offs added to the running tournament${n ? ` — ${n} play-off fixtures created (players to be decided)` : ""}.`);
    return true;
  } catch (e: any) {
    toast.error(`Structure kept on this device, but couldn't be saved to the tournament: ${e?.message ?? "unknown error"}`);
    return false;
  }
}

async function pushStructureRoundsLive(clubId: string, tid: string | null | undefined, answers: any) {
  if (!tid || !answers) return true;
  if (isFrozenUitsigTournament(tid)) return false;
  try {
    const { data: t } = await fromExt("tournaments").select("builder_spec, builder_architecture, swiss_rounds").eq("id", tid).eq("club_id", clubId).maybeSingle();
    if (!t?.builder_spec || t.builder_architecture !== "structured") return true;
    const { data: ms } = await fromExt("club_champs_matches").select("group_number, round_number").eq("champ_id", tid);
    const created: Record<number, number> = {};
    (ms ?? []).forEach((m: any) => { const g = Number(m.group_number); created[g] = Math.max(created[g] ?? 0, Number(m.round_number) || 0); });
    // Shared category resolution; no club-specific inherited/default handling.
    const source = answers;
    const r = syncSwissRoundsToSpec(t.builder_spec, source, created);
    r.blocked.forEach((msg) => toast.error(msg));
    if (r.blocked.length) return false;
    // Only round counts are applied here; RR-finish changes still need separate live-stage review.
    const roundCounts: Record<string, number> = {};
    for (const d of r.spec.divisions ?? []) {
      const stage = (d.stages ?? []).find((st: any) => st.kind === "swiss" && Number(st.order ?? 0) === 0);
      if (stage?.swissRounds) roundCounts[String(d.groupNumber)] = Number(stage.swissRounds);
    }
    const { error } = await (supabase as any).rpc("sync_structure_swiss_rounds", {
      p_tid: tid, p_expected_answers: answers, p_rounds: roundCounts,
    });
    if (error) throw error;
    if (r.spec.divisions.some((d: any, i: number) => JSON.stringify(d.stages?.map((s: any) => s.rrFinish)) !== JSON.stringify(t.builder_spec.divisions[i]?.stages?.map((s: any) => s.rrFinish)))) toast.warning("Round-robin finish changes remain a draft and require a reviewed live-stage update.");
    if (r.changes.length) toast.success("Swiss round counts saved. Progression & Log now follows Structure; existing games are unchanged.");
    return true;
  } catch (e: any) {
    toast.error(`Structure saved, but the running tournament wasn't updated: ${e?.message ?? "unknown error"}`);
    return false;
  }
}
import { milestoneFor, configuredPathText } from "@/lib/tournaments/paced-knockout";
/** Lenient WhatsApp group invite check: chat.whatsapp.com/<code> or /invite/<code>, with or without https/www, any query string. */
const normaliseGroupInviteUrl = (raw: string) => {
  let v = raw.trim().replace(/[.,;)\]]+$/, "");
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  v = v.replace(/^http:\/\//i, "https://").replace(/^https:\/\/www\./i, "https://");
  return /^https:\/\/chat\.whatsapp\.com\/(invite\/)?[A-Za-z0-9_-]{6,}\/?(\?\S*)?$/i.test(v) ? v : null;
};
import { TieBreakFields } from "./TieBreakFields";
import { normaliseTieBreaks, type TieBreakCriterion } from "@/lib/tournaments/tie-breaks";
import { saveTieBreakRules } from "@/lib/tournaments/progression";
import { atomically } from "@/lib/tournaments/structured-persist";
import { commitStructured, supabaseDb } from "@/lib/tournaments/structured-db";
import { poolPlanOf, poolQualificationOf, recommendPools, type PoolMode, type PoolPlan, type PoolQualification } from "@/lib/smart-builder/pool-plan";
import { SwissCategoryRoundsPanel, type SwissCategoryRow } from "./SwissCategoryRoundsPanel";
import { StagePlanPanel } from "./StagePlanPanel";
import { StructureOverview } from "./StructureOverview";
import { StructureRowsEditor } from "./StructureRowsEditor";
import { rowStructurePilot, structureRowIssues } from "@/lib/smart-builder/structure-rows";
import { visualStructurePilot } from "@/lib/smart-builder/structure-canvas";
import { retiredStructurePilotFlag } from "@/lib/smart-builder/pilot-status";
import { CardStructureEditor } from "./CardStructureEditor";
import { CardStructureReview } from "./CardStructureReview";
import { cardStructurePilot, cardStructureIssues, dropCardStructureSeedingStep, mergeCardStructureSteps, MERGED_STRUCTURE_STEPS } from "@/lib/smart-builder/card-structure";
const StructSection = ({ title }: { title: string; children?: null }) => <h3 className="border-t border-border pt-4 text-sm font-semibold">{title}</h3>;
import type { StagePlans } from "@/lib/smart-builder/stage-plan";
import { useClubBetaFeature } from "@/hooks/use-club-beta-feature";
import { placesOf, togglePlace, addPlace, pickCounts, blockedReason, entrantsFromPicks, picksEnteredOnSave } from "@/lib/smart-builder/pick-entries";
import { removePick, unmarkRemoved, shouldAutoAdd, shouldFillEntryPlaces, picksSignature, removalImpact, boardEntries, pruneCancelledPicks, type BoardReg } from "@/lib/smart-builder/pick-removals";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { isPlayerEligibleForCategory, validatePairComposition, COMPETITION_CATEGORIES, CATEGORY_LABELS, type CompetitionCategory } from "@/lib/leagues/category";
import { placeByLeague } from "@/lib/smart-builder/league-placement";
import { adminCanOverride, adminPlacementAllowed } from "@/lib/smart-builder/admin-allocation";
import { withoutLeagueChoice } from "@/lib/smart-builder/eligibility-choice";
import { Switch } from "@/components/ui/switch";
import { matchEntries, parseEntryCsv } from "@/lib/smart-builder/pick-import";
import { inferCategory } from "@/lib/leagues/category";
import { clearDraft, draftKey, migrateLegacy, tournamentKey } from "@/lib/smart-builder/step-storage";
import { ConflictPanel } from "./ConflictPanel";
import { resolveConflict, setupConflicts } from "@/lib/smart-builder/consistency";
import { SaveAsTemplateButton, TemplateReviewBanner } from "./StepTemplates";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { plannedPlayoffsByUnit, structurePlayoffSummary, playoffLaterLocked, syncPlayoffStages, samePlayoffStages, noPlayoffStep, skipStep } from "@/lib/smart-builder/structure-playoffs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fieldReviewMode } from "@/lib/smart-builder/field-review-mode";
import { Button } from "@/components/ui/button";
import { TournamentSetupNavigator } from "./TournamentSetupNavigator";
import "./tournament-setup.css";
import "./tournament-admin.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Check, ChevronLeft, ChevronRight, Lock, LockOpen, Pencil, Plus, Minus, RotateCcw, Trash2, Trophy, CalendarDays, Users, Tags, MapPin, UserPlus, ShieldCheck, Mail, Lightbulb, MessageSquare, Wallet, Maximize2, Minimize2, ArrowRight, Save } from "lucide-react";
import { createPortal } from "react-dom";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useOrgHierarchyLite } from "@/hooks/use-tournament-eligibility";
import { useAssociationTenant } from "@/hooks/use-association-tenant";
import { StageCourtBookings } from "./StageCourtBookings";
import { dayCourtStages } from "@/lib/smart-builder/day-court-bookings";
import { choosePlayoffPairing } from "@/lib/smart-builder/playoff-pairing-choice";
import { formatSource, setCategoryFormat, resetCategoryFormat, unsetCategories } from "@/lib/smart-builder/format-default";
import { StructureGuidePanel, RecommendationCard, guideRecommendations } from "./StructureGuidePanel";
import { guideEntryCounts, guideCountText } from "./guide-entry-counts";
import { categoryEstimate, estimateConflicts, resolveEstimate, setEstimate, structureEstimateTotal } from "@/lib/smart-builder/expected-entries";
import type { RegLite } from "@/lib/smart-builder/step-draw";
import { evaluateStructures, materiallyDifferent, type GuideAnswers, type StructureOption } from "@/lib/smart-builder/structure-guide";
import { tournamentMethodOptions, allowedMethods, type ClubPaymentConfig } from "@/lib/smart-builder/payment-options";
import { owningAssociation, federationRoot, parentZoneOf } from "@/lib/tournaments/eligibility";
import { drawPlanOf } from "@/lib/smart-builder/step-draw";
import { pickPoolPreview } from "@/lib/smart-builder/pick-pool-preview";
import { PickPoolPreview } from "./PickPoolPreview";
import { applyManualPools, moveInPools } from "@/lib/smart-builder/pick-pool-preview";
import { CourtsCapacitySummary } from "./CourtsCapacitySummary";
import { structureSlotTimes } from "@/lib/smart-builder/original-structure";
import { rowStages } from "@/lib/smart-builder/structure-rows";
import { attachTimelinePlayoffs, createPlannedPlayoffFixtures } from "@/lib/smart-builder/attach-timeline-playoffs";
import { DOUBLES_SERVING_METHODS, type DoublesServingMethod } from "@/lib/marker/doubles-serving";
import { FeeBasisQuestion, tiersFromFee } from "./FeeBasisQuestion";
import { tierSummary } from "@/lib/tournaments/entry-fee";
import { LIFECYCLE, clubAllowsTournamentLadder, isEnteredRegistration, loadHandover, loadLifecycle, persistStepTournament, saveHandover, saveLifecycle, type DeferredDecision, type EntrantMessage } from "@/lib/smart-builder/step-handover";
import { StageCardShell, StageScheduleOverview } from "./StageScheduleOverview";
import { courtOverlaps, stageStatus, type StageStatus } from "@/lib/smart-builder/schedule-view";
import { RoundSchedulingEditor } from "./RoundSchedulingEditor";
import { TournamentOrganiserField } from "./TournamentOrganiserField";
import { TournamentPlayerInfoEditor } from "@/components/tournaments/TournamentPlayerInfo";
import type { TournamentOrganiser } from "@/lib/smart-builder/tournament-organiser";
import { fetchClubSeedingRatings, seedingStrength } from "@/lib/ladder/seeding-strength";

/**
 * Step by Step (Version 1): guided capture of organiser constraints only.
 * Picked players, eligibility and invite choices are captured here but nothing is sent or created.
 * Match scoring and playoff choices are planning-only; no draws, pools or scheduling here — answers are kept locally
 * per club so a future "Help me choose the format" step can read them.
 */
type Kind = "once_off" | "period" | null;
type PlayType = "singles" | "doubles" | "both" | null;
type MatchScoring = { mode: "standard" | "time_capped_points" | "first_to_target"; pointsPerGame: number; bestOf: 1 | 3 | 5; playAllGames?: boolean; winCondition: "win_by_2" | "sudden_death"; timeCapMinutes: string; timeCapPlay: string; timeCapBreak: string; /** Play-off game length override; null/absent = playoffs keep this category's PAR. */ playoffPointsPerGame?: 7 | 11 | 15 | null; playoffMatchFormat?: "bo3" | "bo5" | "all3" | "all5" | null };
const DEFAULT_SCORING: MatchScoring = { mode: "standard", pointsPerGame: 11, bestOf: 5, playAllGames: false, winCondition: "win_by_2", timeCapMinutes: "", timeCapPlay: "", timeCapBreak: "" };
/** Slot time = playing time + break/changeover. Scheduling and capacity maths use the slot; playing time describes actual play. */
const slotMinutes = (s: MatchScoring) => {
  const play = Number(s.timeCapPlay);
  if (Number.isFinite(play) && play > 0) return play + (Number.isFinite(Number(s.timeCapBreak)) ? Math.max(0, Number(s.timeCapBreak) || 0) : 0);
  return Number.isFinite(Number(s.timeCapMinutes)) ? Number(s.timeCapMinutes) || 0 : 0; // legacy single field
};
const scoringText = (s: MatchScoring) => s.mode === "time_capped_points"
  ? `Time-capped / Bells${slotMinutes(s) > 0 ? ` · ${slotMinutes(s)} min slot per match` : " · time not set"}`
  : s.mode === "first_to_target" ? `First to ${s.pointsPerGame} · one game · ${s.winCondition === "win_by_2" ? "win by 2" : "sudden death"}`
  : `Standard play · PAR ${s.pointsPerGame} · ${s.playAllGames ? `play all ${s.bestOf} games` : `best of ${s.bestOf}`} · ${s.winCondition === "sudden_death" ? "sudden death" : "win by 2"}`;
type TimeWindow = { from: string; to: string };
type DayAvail = { date: string; venue: string; courts: string; courtIds?: string[]; windows: TimeWindow[] };
/** Planned competition format — provisional; revisited at "Confirm final format" once entries close. */
type CompKind = "pools" | "knockout" | "swiss" | "cross" | "later";
type FormatPlan = { kind: CompKind | null; pools: string; drawRounds: string; swissRounds: string; /** Confirmed Swiss count; decides when Swiss ends. Estimate (swissRounds) is planning only. */ swissRoundsConfirmed?: string; /** Knockout stage only: planning estimate and confirmed round count (checked against the bracket). */ koRounds?: string; koRoundsConfirmed?: string; crossA: string; crossB: string; crossUnits?: string[]; crossMode?: "all" | "chosen" | "parent"; crossPairs?: [string, string][]; /** Knockout only: pace eliminations across the scheduling rounds, or play the field down normally. */ koPace?: "paced" | "immediate"; /** Knockout only: closer-ranked (progressive) or traditional seeded pairings. Admin can still edit every pairing. */ koPairing?: "progressive" | "traditional" };
const DEFAULT_FORMAT: FormatPlan = { kind: null, pools: "", drawRounds: "", swissRounds: "", crossA: "", crossB: "", crossUnits: [] };
/** Cross-league participants: the multi-select list, falling back to legacy two-group picks. */
const crossList = (f: FormatPlan): string[] => f.crossUnits?.length ? f.crossUnits : [f.crossA, f.crossB].filter(Boolean);
/** Provisional knockout bracket inferred from the expected entrant count (planning only). */
function bracketHint(n: number): string {
  if (n < 2) return "bracket inferred once expected entries are known";
  let size = 2; while (size < n) size *= 2;
  const names: Record<number, string> = { 2: "Final", 4: "Semifinal", 8: "Quarterfinal", 16: "Round of 16", 32: "Round of 32", 64: "Round of 64" };
  const rounds = Math.log2(size); const byes = size - n;
  return `draw of ${size}, ${rounds} round${rounds === 1 ? "" : "s"} from ${names[size] ?? `Round of ${size}`}${byes ? `, ${byes} bye${byes === 1 ? "" : "s"}` : ""}`;
}
const COMP_LABEL: Record<CompKind, string> = { pools: "Round Robin / Pools", knockout: "Knockout", swiss: "Swiss Pairing", cross: "Cross-League Round Robin", later: "Decide later" };
const COMP_DESC: Record<CompKind, string> = {
  pools: "Players are placed in a group/pool and play everyone else in that pool. If there are several pools, qualifiers may progress to later stages.",
  knockout: "Players/pairs are placed in a draw; a loss normally eliminates them from the main draw and winners continue to the next round.",
  swiss: "Everyone keeps playing for a set number of rounds; each new round pairs players with similar results instead of eliminating them after one loss.",
  cross: "Everyone in one selected league/group plays everyone in another selected league/group — not a normal round robin within their own group.",
  later: "Keep setting up without fixing a competition structure yet.",
};
type PlayoffChoice = "none" | "playoffs" | "later";
type PlayoffPlan = { choice: PlayoffChoice; rounds: 1 | 2 | 3; qualification: "later" | "top_pools" | "seeded"; pairing: "later" | "cross_pools" | "seeded"; style?: "later" | "championship" | "placement"; row?: import("@/lib/smart-builder/playoff-qualifiers").RowPlayoffPlan };
const DEFAULT_PLAYOFF: PlayoffPlan = { choice: "later", rounds: 2, qualification: "later", pairing: "later", style: "later" };
const playoffText = (p: PlayoffPlan) => p.choice === "none" ? "No playoffs" : p.choice === "later" ? "Decide later" : p.rounds === 1 ? "Final only" : p.rounds === 2 ? "Semifinals + Final" : "Quarterfinals + Semifinals + Final";
const playoffDetail = (p: PlayoffPlan, k?: CompKind | null, koPath?: string) => {
  if (k === "knockout") return koPath && koPath.includes("→") ? koPath : "Knockout rounds (no separate playoffs)";
  if (p.choice !== "playoffs") return k === "swiss" && p.choice === "none" ? "Finish on Swiss standings" : k === "cross" && p.choice === "none" ? "Finish on standings" : playoffText(p);
  // Pairing and qualification live only on the play-off round cards (single source of truth).
  return `${playoffText(p)} · pairing set on the play-off rounds`;
};
export type StepAnswers = {
  /** Optional contact designation only; never grants tournament permissions. null = explicitly cleared. */
  organiser?: TournamentOrganiser | null;
  planId?: string;
  /** Local snapshot from the original alternate-builder screen; no live application. */
  originalStructure?: import("@/lib/smart-builder/original-structure").OriginalStructure;
  /** Admin-editable names; established unit keys remain unchanged after tournament creation. */
  categoryLabels?: Record<string, string>;
  /** Canvas layout only; semantic nodes/edges project the canonical categories and stage plans. */
  structureCanvas?: import("@/lib/smart-builder/structure-canvas").CanvasLayout;
  /** Per-category ordered stage plans (pilot stage planner); Stage 1 is mirrored to format/formatOverrides. */
  stagePlans?: StagePlans;
  /** Set once "Complete setup & continue" created the tournament; later saves update it. */
  createdTournamentId?: string;
  /** Organiser-supplied WhatsApp group invite link (content in messages, not a delivery channel). */
  waGroup?: { use: boolean | null; url: string; include: boolean };
  /** After-match messages: maps 1:1 to the existing tournaments.result_notify_* settings. */
  afterMatch?: { on: boolean | null; scope: "all" | "playoffs"; channels: string[] };
  /** Draw notifications (opponents, partner, phone numbers, play-by date) — default on. */
  drawNotify?: boolean | "auto";
  /** Per-tournament "Affect club ladder" opt-in → tournaments.ladder_affects. Undefined = not touched
   *  (new tournaments save false; existing ones keep their stored value). Club ladder settings still win. */
  ladderAffects?: boolean;
  /** Structure guidance answers (advisory, planning only). */
  guide?: GuideAnswers;
  kind: Kind;
  entries: string;
  playType: PlayType;
  /** Whole-tournament scoring, with optional category/subcategory overrides. Planning only. */
  scoring: MatchScoring | null;
  scoringOverrides: Record<string, MatchScoring>;
  categories: string[];
  /** Explicit main-category type; subcategories inherit. */
  categoryTypes?: Record<string, CompetitionCategory>;
  /** Optional subcategories per category name; missing/empty = no subcategories. */
  subcats: Record<string, string[]>;
  days: DayAvail[];
  /** Courts & Dates scheduling-slot estimates (minutes) — never scoring/time-cap rules. */
  scheduling?: { singles: string; doubles: string; rest: string; /** Exact GoBook/club block-booking name for this tournament, e.g. "Club Championships". */ blockName?: string; /** Never give a player two games in a row (default on). */ avoidBackToBack?: boolean; pace?: "fast" | "spread"; playoffStart?: { mode: "after" | "fixed"; gap?: string; date?: string; time?: string } };
  /** Courts & Dates court restrictions: unit key ("" = all), optional round/pool → allowed court ids. */
  courtRules?: Array<{ key: string; round: string; pool: string; courtIds: string[] }>;
  /** How players get in: organiser picks, self-entry, or both. */
  source: Source;
  /** Self-entry tournaments: true = selected players are entered at once; false = they stay invitations until they confirm. */
  autoEnterPicks?: boolean;
  /** Per category/subcategory ("Cat" or "Cat::Sub") eligibility + placement. */
  elig: Record<string, Elig>;
  /** Organiser-selected players → the events (category/subcategory keys) they enter. Legacy drafts hold one key string ("" = not placed). */
  picks: Record<string, string | string[]>;
  invite: Invite;
  /** Entry window (optional). Saved to tournaments.registration_opens_at/_closes_at; the close date fills {{closing_date}} in invites and blocks late entries. */
  entriesOpen?: string;
  entriesClose?: string;
  /** Discipline per unit key ("Cat" or "Cat::Sub"). Inherited from playType unless it is "both". */
  disc: Record<string, Disc>;
  /** Invitation message setup only — nothing is sent from this builder. */
  msg: MsgCfg;
  /** Doubles partner rule per doubles unit key. */
  partner: Record<string, Partner>;
  /** Whether one player may register their partner (where players choose partners). */
  doublesEntry: boolean | null;
  /** Admin-formed pairs per doubles unit key (only where the admin selects players and assigns partners). */
  pairs?: Record<string, [string, string][]>;
  fee: FeeCfg;
  /** Default and category/subcategory exceptions; guidance only, not a generated bracket. */
  playoff: PlayoffPlan;
  playoffOverrides: Record<string, PlayoffPlan>;
  /** Planned competition format (provisional) with category/subcategory overrides. */
  format: FormatPlan;
  formatOverrides: Record<string, FormatPlan>;
  /** Doubles serving method per doubles category/subcategory (unit key); saved to league_doubles_serving_methods. */
  serving?: Record<string, DoublesServingMethod>;
  /** Optional pools INSIDE each category/subcategory (unit key). A rule only — real pools are made from actual entrants at Generate draw. */
  poolPlan?: Record<string, PoolPlan>;
  /** Playoff qualification is independent of the pool-creation rule (legacy qualifiers in poolPlan remain readable). */
  playoffPoolQualifiers?: Record<string, PoolQualification>;
  /** Tie-break order after wins for every pool/round robin (absent = DEFAULT_TIE_BREAKS). Saved to the live spec. */
  tieBreaks?: TieBreakCriterion[];
  /** Provisional seeding with category/subcategory exceptions. */
  seeding: SeedMethod | null;
  seedingOverrides: Record<string, SeedMethod>;
  /** Admin seed order per event on the Pick players board (device-local plan). */
  seedOrder?: Record<string, string[]>;
  /** Players the organiser removed from Pick players; never auto-added back from an active entry. */
  removedPicks?: string[];
  /** Players locked in place on the board — Refresh by ladder skips them. */
  lockedIds?: string[];
  /** Organiser's manual pool arrangement per category (entry ids per pool, in seed order); used as-is by Generate draw. */
  poolPicks?: Record<string, string[][]>;
  /** Club Champs (over a period) only. */
  name: string;
  periodStart: string;
  periodEnd: string;
  unitEntries: Record<string, string>;
  stages: ClubStage[];
  split: Record<string, ChampsSplit>;
  /** Club Champs: common playoff dates across categories (true) or per category (false); null = not chosen. */
  playoffSync: boolean | "later" | null;
  /** Event level / owner context (planning only). */
  scope: Scope | null;
  /** Selected zone org id when scope = "zone". */
  zoneId?: string | null;
  /** Explicit opt-in: registered visitors (club sign-ins) may be picked and invited. Default off. */
  includeVisitors?: boolean;
  /** Players may enter (and pay for) a doubles partner from outside the invite list. */
  allowExternalEntries?: boolean;
  ownerName: string;
  syncCutoff: string;
};
type Partner = "players" | "admin" | "later";
const PARTNER_LABEL: Record<Partner, string> = { players: "Players choose their own partner", admin: "Administrator assigns partners", later: "Decide later" };
type FeeCfg = { has: boolean | null; amount: string; varies: boolean; perUnit: Record<string, string>; doublesBasis: "player" | "pair"; doublesCover: boolean | null; methods?: string[]; confirmNeedsPay?: boolean | null; basis?: "per_player" | "per_category" | "tiered" | null; mixedRule?: "highest" | "first" | null; /** Package prices (rand) for 2, 3 … categories; 1 category = amount. */ tiers?: string[] };
const DEFAULT_FEE: FeeCfg = { has: null, amount: "", varies: false, perUnit: {}, doublesBasis: "player", doublesCover: null };
const ruleAnswer = (value: boolean | null) => value === null ? "Decide later" : value ? "Yes" : "No";
type Channel = "in_app" | "email" | "whatsapp" | "sms";
type MsgCfg = { channels: Channel[]; body: string | null; later: boolean; notifyBody?: string | null };
const CHANNEL_LABEL: Record<Channel, string> = { in_app: "In-app", email: "Email", whatsapp: "WhatsApp", sms: "SMS" };
const DEFAULT_MSG: MsgCfg = { channels: ["in_app", "email"], body: null, later: false };
type Disc = "singles" | "doubles";
type Source = "select" | "self" | "both" | null;
/** alsoPick: with "leagues", the organiser may additionally hand-pick players outside those leagues.
 *  alsoEveryone: with "leagues"/"manual", everyone may also self-enter; league members are auto-categorised, the organiser may override. */
type Elig = { mode: "everyone" | "leagues" | "manual"; leagueIds: string[]; placement: "auto" | "choose"; alsoPick?: boolean; alsoEveryone?: boolean; adminOverride?: boolean };
type Invite = "all_eligible" | "leagues" | "selected" | "later" | null;
const DEFAULT_ELIG: Elig = { mode: "everyone", leagueIds: [], placement: "choose" };

/** Provisional seeding plan — nothing is generated or locked; revisited at the Final Format Review with actual entrants. */
type SeedMethod = "ranking" | "ladder" | "manual" | "random" | "none" | "later";
const SEED_LABEL: Record<SeedMethod, string> = { ranking: "Use rankings", ladder: "Use the club ladder", manual: "Manual seeds", random: "Random placement", none: "No seeding", later: "Decide later" };
const SEED_DESC: Record<SeedMethod, string> = {
  ranking: "Ranking matching the event level (club, regional or national) where available.",
  ladder: "Seed from your club ladder positions.",
  manual: "You set the seeds yourself.",
  random: "Players are placed by random draw.",
  none: "No seeds; placement without ranking.",
  later: "Keep going and decide seeding later.",
};
/** Club Champs stage scheduling (planning only): play by a deadline, or a scheduled session with its own courts. */
type StageMode = "play_by" | "scheduled" | "later";
type StagePhase = "main" | "playoff";
/** Who plays whom at a playoff stage — separate from the stage name and from scheduling. Planning only. */
type PlayoffPairing = "crossover" | "same_position" | "seeded" | "winners" | "later";
const PAIRING_LABEL: Record<PlayoffPairing, string> = {
  crossover: "Pool crossover: A1 vs B2, B1 vs A2",
  same_position: "Same position: A1 vs B1, A2 vs B2",
  seeded: "Seeded: 1 vs 4, 2 vs 3 (highest vs lowest; 1 vs 8, 2 vs 7… for 8)",
  winners: "Winners of the previous stage",
  later: "Pairing: decide later",
};
/** Pairing wording for a specific stage, so a Quarterfinal never shows Semifinal pairings. */
const stagePairingLabel = (p: PlayoffPairing, stageName: string) => p === "crossover" ? crossoverLabel(stageName) : p === "same_position" ? samePositionLabel(stageName) : PAIRING_LABEL[p];
type StageDay = { date: string; from: string; to: string; courtIds: string[] };
type ClubStage = { id: string; roundGroupId?: string; unit: string; name: string; mode: StageMode; deadline: string; date: string; from: string; to: string; courtIds: string[]; courtBlocks?: PlayByBlock[]; courtBlockMinutes?: number; /** Further playing days for this round; day 1 is date/from/to/courtIds. */ extraDays?: StageDay[]; phase?: StagePhase; pairing?: PlayoffPairing; /** Playoffs: start automatically when the previous stage is complete, or wait for organiser confirmation. */ start?: "auto" | "confirm" };
const newStage = (name: string, mode: StageMode, unit = "", phase: StagePhase = "main"): ClubStage => ({ id: Math.random().toString(36).slice(2), unit, name, mode, deadline: "", date: "", from: "", to: "", courtIds: [], phase, ...(phase === "playoff" ? { pairing: "later" as PlayoffPairing } : {}) });
/** Playoff stages are fixed standard rounds — organisers pick, never type arbitrary names. */
const PLAYOFF_STAGE_NAMES = ["Quarterfinal", "Semifinal", "Final"] as const;
/** Pairing choices that make sense for this stage: "winners" only after an earlier playoff stage; pool pairings only for pool-style formats. */
function pairingOptions(s: ClubStage, playoffs: ClubStage[], kind: string): PlayoffPairing[] {
  const idx = PLAYOFF_STAGE_NAMES.indexOf(s.name as typeof PLAYOFF_STAGE_NAMES[number]);
  const hasEarlier = idx > 0 && playoffs.some((x) => x.id !== s.id && (x.unit === s.unit || !x.unit || !s.unit) && PLAYOFF_STAGE_NAMES.indexOf(x.name as typeof PLAYOFF_STAGE_NAMES[number]) > -1 && PLAYOFF_STAGE_NAMES.indexOf(x.name as typeof PLAYOFF_STAGE_NAMES[number]) < idx);
  const poolish = kind === "pools" || kind === "cross" || kind === "later";
  const out: PlayoffPairing[] = [];
  // Knockout: the first play-off stage takes the qualification survivors ("winners" of the pre-play-off knockout).
  if (hasEarlier || kind === "knockout") out.push("winners");
  if (poolish) out.push("crossover", "same_position");
  out.push("seeded", "later");
  return out;
}
const stageOk = (s: ClubStage) => !!s.name.trim() && (s.mode === "later" || (s.mode === "play_by" ? !!s.deadline : !!s.date && !!s.from && !!s.to && s.from < s.to && s.courtIds.length > 0 && (s.extraDays ?? []).every((d) => !!d.date && !!d.from && !!d.to && d.from < d.to && d.courtIds.length > 0)));
/** Per category/subcategory: where main (qualifying) rounds end and the stage playoffs begin. Planning only. */
type PlayoffStart = "qf" | "sf" | "final" | "custom" | "none" | "later";
const START_LABEL: Record<PlayoffStart, string> = { qf: "Quarterfinals (8 remain)", sf: "Semifinals (4 remain)", final: "Final only (2 remain)", custom: "Custom stage", none: "No separate playoff phase (format decides the finish)", later: "Decide later" };
type Scope = "club" | "regional" | "zone" | "national";
const SCOPE_LABEL: Record<Scope, string> = { club: "Club", regional: "Regional / Association", zone: "Zone", national: "National / Federation" };
const SCOPE_DESC: Record<Scope, string> = { club: "Run by your club.", regional: "Run by an association or region for its clubs and members.", zone: "A whole zone — every district and club under the zone you pick.", national: "Every zone, district and club in the country — other zones' players may enter too." };
type ChampsSplit = { mainEnd: string; start: PlayoffStart; custom: string };
const DEFAULT_SPLIT: ChampsSplit = { mainEnd: "", start: "later", custom: "" };

const EMPTY: StepAnswers = { kind: null, entries: "", playType: null, scoring: null, scoringOverrides: {}, categories: [""], subcats: {}, days: [], source: null, elig: {}, picks: {}, invite: null, disc: {}, msg: DEFAULT_MSG, partner: {}, doublesEntry: null, fee: DEFAULT_FEE, playoff: DEFAULT_PLAYOFF, playoffOverrides: {}, format: DEFAULT_FORMAT, formatOverrides: {}, seeding: null, seedingOverrides: {}, name: "", periodStart: "", periodEnd: "", unitEntries: {}, stages: [], split: {}, playoffSync: null, syncCutoff: "", scope: null, ownerName: "" };
/** A blank setup, for code that builds a new draft outside this screen (copying a tournament). */
// eslint-disable-next-line react-refresh/only-export-components
export const EMPTY_STEP_ANSWERS: StepAnswers = EMPTY;
/** A blank setup must never overwrite what is saved on the tournament. */
const hasRealAnswers = (x: Partial<StepAnswers>) => !!(x.name?.trim() || (x.categories ?? []).some((c) => c?.trim()) || x.format?.kind || (x.stages ?? []).length);
type StepKey = "Type" | "Basics" | "Entries" | "ExpEntries" | "What" | "Match" | "Categories" | "Guide" | "Subcategories" | "Overrides" | "Format" | "Structure" | "StructureReview" | "Seeding" | "Partners" | "Players" | "Eligibility" | "Pick" | "Invites" | "Messaging" | "Fees" | "Dates" | "Courts" | "Split" | "Schedule" | "Playoffs" | "Summary";
const STEP_LABEL: Record<StepKey, string> = { Type: "Type", Basics: "Basics", Entries: "Entries", ExpEntries: "Expected entries", What: "What", Match: "Match format", Categories: "Categories", Guide: "Structure guide", Subcategories: "Subcategories", Overrides: "Format overrides", Format: "Planned format", Structure: "Tournament structure", StructureReview: "Structure review", Seeding: "Seeding", Partners: "Doubles partners", Players: "How players join", Eligibility: "Who may enter", Pick: "Pick / Allocate players", Invites: "Invitations", Messaging: "Messaging", Fees: "Fees & Payment", Dates: "Dates", Courts: "Courts and times", Split: "Main rounds & playoffs", Schedule: "Stages & scheduling", Playoffs: "Playoffs", Summary: "Summary" };
const SOURCE_LABEL: Record<Exclude<Source, null>, string> = { select: "I will select the players", self: "Players enter themselves", both: "Both — some picked, others enter" };
const INVITE_LABEL: Record<Exclude<Invite, null>, string> = { all_eligible: "All eligible members", leagues: "Players in the chosen leagues", selected: "Selected eligible members", later: "Decide / send later" };

const PLAY_LABEL: Record<Exclude<PlayType, null>, string> = { singles: "Singles", doubles: "Doubles", both: "Singles and Doubles" };

const fmtDay = (d: string) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "No date";

// Splits a date into a long weekday ("Friday") and "9 October" for the framed day header.
const dayParts = (d: string) => {
  if (!d) return { wd: "No date", rest: "" };
  const dt = new Date(d + "T00:00:00");
  return { wd: dt.toLocaleDateString(undefined, { weekday: "long" }), rest: dt.toLocaleDateString(undefined, { day: "numeric", month: "long" }) };
};

export function StepByStepBuilder({ clubId, clubName, onCompleted, initialStep, tournamentId }: { clubId: string; clubName?: string; onCompleted?: (tournamentId: string) => void; initialStep?: StepKey;
  /** Editing an existing tournament's setup. Absent = a NEW tournament (the club's unfinished draft only, never an existing tournament). */
  tournamentId?: string }) {
  const queryClient = useQueryClient();
  const saveStructure = async (next: StepAnswers) => {
    const tid = tournamentId ?? next.createdTournamentId;
    const nameOnly = categoryLabelOnlyChange(a, next);
    setA(next);
    if (!await persistStructureAnswers(tid, next, nameOnly, serverBaselineRef)) return;
    await pushStructureRoundsLive(clubId, tid, next);
    if (tid) await queryClient.invalidateQueries({ predicate: (q) => q.queryKey.includes(tid) });
  };
  const [key, setKey] = useState(() => { migrateLegacy(clubId); return tournamentId ? tournamentKey(tournamentId) : draftKey(clubId); });
  const normalise = (saved: Partial<StepAnswers> & { fee?: Partial<FeeCfg> & { doublesPay?: string } }): StepAnswers => {
      const legacy = saved.fee?.doublesPay;
      const doublesEntry = saved.doublesEntry !== undefined ? saved.doublesEntry : legacy === "later" || !legacy ? null : legacy !== "separate";
      const doublesCover = saved.fee?.doublesCover !== undefined ? saved.fee.doublesCover : legacy === "later" || !legacy ? null : legacy === "one_pays";
      const { doublesPay: _oldRule, ...savedFee } = saved.fee ?? {};
      return { ...EMPTY, ...saved, stages: refreshedStages(saved.stages ?? []), scoringOverrides: saved.scoringOverrides ?? {}, playoff: { ...DEFAULT_PLAYOFF, ...saved.playoff }, playoffOverrides: saved.playoffOverrides ?? {}, format: { ...DEFAULT_FORMAT, ...saved.format }, formatOverrides: saved.formatOverrides ?? {}, doublesEntry, fee: { ...DEFAULT_FEE, ...savedFee, doublesCover } } as StepAnswers;
  };
  /** True when this device already holds the plan for the tournament being edited. */
  const [hasLocalPlan] = useState(() => {
    if (!tournamentId) return true;
    // A blank local copy (nothing filled in) does not count — load the tournament's saved setup instead.
    try { const p = JSON.parse(localStorage.getItem(tournamentKey(tournamentId)) || "{}"); return p.createdTournamentId === tournamentId && hasRealAnswers(p); } catch { return false; }
  });
  const [a, setA] = useState<StepAnswers>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(tournamentId ? tournamentKey(tournamentId) : draftKey(clubId)) || "{}");
      // A new setup never carries a tournament identity; an edit only ever loads that exact tournament.
      return normalise((tournamentId ? (raw.createdTournamentId === tournamentId ? raw : { createdTournamentId: tournamentId }) : (raw.createdTournamentId ? {} : raw)) as any);
    } catch { return EMPTY; }
  });
  // Editing on a device without the plan: load the setup saved on the tournament (any device), never start blank.
  // When editing a created tournament the copy saved on the tournament is authoritative, so nothing is
  // pushed back to it until that copy has been read (a stale device-local copy must never overwrite it).
  const [serverReady, setServerReady] = useState(!tournamentId);
  /** The tournament's saved setup as this screen last read or wrote it; saves refuse when it changed elsewhere. */
  const serverBaselineRef = useRef<string | null>(null);
  /** Weeks between the previous main round and the next one added (copy-forward). */
  const [nextRoundGapWeeks, setNextRoundGapWeeks] = useState("1");
  const [newRoundScope, setNewRoundScope] = useState("previous");
  useEffect(() => {
    if (!tournamentId) return;
    let live = true;
    (async () => {
      const [life, row] = await Promise.all([
        loadLifecycle(tournamentId).catch(() => null),
        fromExt("club_champs").select("name, start_date").eq("id", tournamentId).eq("club_id", clubId).maybeSingle().then((r: any) => r.data).catch(() => null),
      ]);
      if (!live) return;
      if (life) serverBaselineRef.current = canonicalJson(life.answers ?? null);
      const saved = (life?.answers ?? null) as Partial<StepAnswers> | null;
      // Dates, courts & times: the saved record is the single source; the answers' own copy never wins over it.
      const savedDays = canonicalDays(life);
      const fromServer = saved && hasRealAnswers(saved) ? (savedDays ? { ...saved, days: mirrorAnswerDays((saved as any).days, savedDays) } : saved) : null;
      const fallback = { ...(life?.format_plan ?? {}), ...(row?.name ? { name: row.name } : {}), ...(row?.start_date ? { periodStart: row.start_date } : {}) } as Partial<StepAnswers>;
      if (fromServer) {
        // The tournament's saved setup wins over this device's copy (it may hold newer picks made elsewhere).
        setA((cur) => normalise({ ...fromServer, planId: (fromServer as any).planId ?? cur.planId, createdTournamentId: tournamentId } as any));
      } else if (!hasLocalPlan) {
        setA((cur) => normalise({ ...cur, ...fallback, createdTournamentId: tournamentId } as any));
      }
      setServerReady(true);
    })();
    return () => { live = false; };
  }, [hasLocalPlan, tournamentId, clubId]);
  // Club-wide permission (ladder_configs.ladder_from_tournaments) and, when editing, the stored per-tournament value.
  const [clubLadder, setClubLadder] = useState<{ allowed: boolean; stored: boolean | null | undefined }>({ allowed: true, stored: undefined });
  useEffect(() => {
    let live = true;
    (async () => {
      const [cfg, t] = await Promise.all([
        fromExt("ladder_configs").select("ladder_from_tournaments, is_active").eq("club_id", clubId).maybeSingle().then((r: any) => r.data).catch(() => null),
        tournamentId ? fromExt("tournaments").select("ladder_affects").eq("id", tournamentId).eq("club_id", clubId).maybeSingle().then((r: any) => r.data).catch(() => null) : Promise.resolve(null),
      ]);
      if (!live) return;
      setClubLadder({ allowed: clubAllowsTournamentLadder(cfg), stored: t ? (t as any).ladder_affects ?? null : undefined });
    })();
    return () => { live = false; };
  }, [clubId, tournamentId]);
  const [step, setStep] = useState(0);
  /** Stable id for this device-local plan, used to make court reservations idempotent. */
  useEffect(() => { if (!a.planId) setA((x) => ({ ...x, planId: x.planId ?? (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)) })); }, [a.planId]);
  useEffect(() => { localStorage.setItem(key, JSON.stringify(a)); }, [a, key]);
  const [clubCourts, setClubCourts] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from("courts").select("id, name").eq("club_id", clubId).eq("is_external", false).order("name")
      .then(({ data }) => setClubCourts((data ?? []).map((c) => ({ id: String(c.id), name: c.name }))));
  }, [clubId]);
  /** Court booking grid settings — time pickers offer exactly these slots. */
  /** Only clubs that book courts through GoBook need a block booking name. */
  const [usesGoBook, setUsesGoBook] = useState(false);
  useEffect(() => {
    (supabase as any).from("clubs").select("uses_gobook, external_booking_provider").eq("id", clubId).maybeSingle()
      .then(({ data }: any) => setUsesGoBook(data?.external_booking_provider === "gobook" || (!data?.external_booking_provider && !!data?.uses_gobook)));
  }, [clubId]);
  const [slotCfg, setSlotCfg] = useState<{ step: number; open: string | null; last: string | null }>({ step: 30, open: null, last: null });
  useEffect(() => {
    (supabase as any).from("clubs").select("booking_slot_minutes, booking_open_time, booking_last_slot_time").eq("id", clubId).maybeSingle()
      .then(({ data }: any) => setSlotCfg({ step: Number(data?.booking_slot_minutes) || 30, open: data?.booking_open_time ?? null, last: data?.booking_last_slot_time ?? null }));
  }, [clubId]);
  const slotStarts = useMemo(() => buildSlots(15, slotCfg.open ? `${slotCfg.open}`.slice(0, 3) + "00" : null, slotCfg.last), [slotCfg]);
  const normalCourtSlots = useMemo(() => courtSlots({ booking_slot_minutes: slotCfg.step, booking_open_time: slotCfg.open, booking_last_slot_time: slotCfg.last }), [slotCfg]);
  /** Tournament time windows use 15-minute steps from the opening hour; valid end times: every slot start after the first, plus one step past the last slot. */
  const slotEnds = useMemo(() => {
    const ends = slotStarts.slice(1);
    const lastMin = slotStarts.length ? timeToMinutes(slotStarts[slotStarts.length - 1]) + Math.max(slotCfg.step, 15) : 0;
    if (lastMin) ends.push(minutesToTime(lastMin));
    return ends;
  }, [slotStarts, slotCfg.step]);
  const slotSelect = (ariaLabel: string, value: string, onChange: (v: string) => void, opts: string[], className = "max-w-[130px]") => (
    <select aria-label={ariaLabel} className={cn("h-9 rounded-md border border-input bg-background px-2 text-sm", className)} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {value && !opts.includes(value) && <option value={value}>{value}</option>}
      {opts.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
  const [payCfg, setPayCfg] = useState<ClubPaymentConfig | null>(null);
  useEffect(() => {
    (async () => {
      const [c, sec] = await Promise.all([
        (supabase as any).from("clubs").select("accepted_payment_methods, payment_gateway").eq("id", clubId).maybeSingle(),
        (supabase as any).from("club_secrets").select("bank_name, bank_account_number").eq("club_id", clubId).maybeSingle(),
      ]);
      const gw = c.data?.payment_gateway ?? null;
      const GW: Record<string, string> = { payfast: "PayFast", yoco: "Yoco", peach: "Peach Payments", ozow: "Ozow", stitch: "Stitch", paystack: "Paystack", stripe: "Stripe", snapscan: "SnapScan" };
      setPayCfg({ accepted: c.data?.accepted_payment_methods ?? null, gateway: gw, gatewayLabel: gw ? GW[gw] ?? gw : null, eftConfigured: !!(sec.data?.bank_name || sec.data?.bank_account_number) });
    })().catch(() => setPayCfg({ accepted: null, gateway: null, eftConfigured: false }));
  }, [clubId]);
  const courtNames = (d: DayAvail) => clubCourts.filter((c) => hasCourtId(d.courtIds, c.id)).map((c) => c.name).join(", ");

  const [members, setMembers] = useState<{ id: string; name: string; ladder?: number | null; points?: number | null }[]>([]);
  const [leagues, setLeagues] = useState<{ id: string; name: string }[]>([]);
  const [leaguesByMember, setLeaguesByMember] = useState<Map<string, string[]>>(new Map());
  const [genderByMember, setGenderByMember] = useState<Map<string, string | null>>(new Map());
  /** Junior bodies have management, not members: their pick list is the junior squad of every club under them (null = normal club members). */
  const [juniorPool, setJuniorPool] = useState<{ id: string; name: string; ladder?: number | null; points?: number | null }[] | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [contacts, setContacts] = useState<Map<string, { email: string | null; phone: string | null }>>(new Map());
  const [importReport, setImportReport] = useState<{ added: number; problems: string[] } | null>(null);
  /** First player tapped while forming a pair, per doubles unit (UI-only). */
  const [pairDraft, setPairDraft] = useState<Record<string, string[]>>({});
  /** Stages & scheduling: which stage cards the organiser has expanded/collapsed (view-only). */
  const [stageOpen, setStageOpen] = useState<Record<string, boolean>>({});
  /** Stages & scheduling presentation only: phone tabs; both columns remain visible on wide screens. */
  const [scheduleSection, setScheduleSection] = useState<"settings" | "results">("settings");
  /** Category board shown across the whole screen (device-local view choice, not saved). */
  const [boardFull, setBoardFull] = useState(false);
  // Presentation state only: never included in answers or persisted tournament setup.
  const [boardZoom, setBoardZoom] = useState(100);
  useEffect(() => {
    if (!boardFull) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setBoardFull(false); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [boardFull]);
  useEffect(() => {
    // Fetch every page: the backend caps each request at 1000 rows, so a single .limit() silently truncates.
    let cancelled = false;
    (async () => {
      const seedRatings = await fetchClubSeedingRatings(clubId);
      const PAGE = 1000; const all: { id: string; name: string; ladder?: number | null; points?: number | null }[] = []; const genders = new Map<string, string | null>(); const contactMap = new Map<string, { email: string | null; phone: string | null }>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from("club_members").select("id, name, gender, email, phone, ladder_position, ranking_points").eq("club_id", clubId).eq("status", "active").neq("role", "visitor")
          .order("name").order("id").range(from, from + PAGE - 1);
        if (error || !data) break;
        all.push(...(data as any[]).map((m) => ({ id: String(m.id), name: m.name || "Member", ladder: m.ladder_position ?? null, points: seedingStrength(seedRatings, String(m.id), m.ranking_points) })));
        (data as any[]).forEach((m) => { genders.set(String(m.id), m.gender ?? null); contactMap.set(String(m.id), { email: m.email ?? null, phone: m.phone ?? null }); });
        if (data.length < PAGE) break;
      }
      if (!cancelled) { setMembers(all); setContacts(contactMap); }
      const ids = all.map((m) => m.id); const lm = new Map<string, string[]>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await (supabase as any).from("member_league_registrations").select("club_member_id, league_id").in("club_member_id", ids.slice(i, i + 200));
        ((data ?? []) as any[]).forEach((r) => { if (!r.league_id) return; const l = lm.get(r.club_member_id) ?? []; l.push(String(r.league_id)); lm.set(r.club_member_id, l); });
      }
      if (!cancelled) { setLeaguesByMember((p) => new Map([...p, ...lm])); setGenderByMember((p) => new Map([...p, ...genders])); }
    })();
    supabase.from("leagues").select("id, name").eq("club_id", clubId).is("archived_at", null).order("name")
      .then(({ data }) => setLeagues(((data ?? []) as any[]).map((l) => ({ id: String(l.id), name: l.name }))));
    return () => { cancelled = true; };
  }, [clubId]);

  // Visitors — only when the organiser opted in on "Who may enter". Covers both
  // visitor members added in Club Admin and visitors promoted from sign-ins;
  // idempotent; never billed.
  const [visitorMembers, setVisitorMembers] = useState<{ id: string; name: string; ladder?: number | null; points?: number | null }[]>([]);
  useEffect(() => {
    if (!a.includeVisitors) { setVisitorMembers([]); return; }
    let cancelled = false;
    (async () => {
      try {
        // Sign-in visitors are promoted to visitor member rows first (idempotent).
        try {
          const vs: ClubVisitor[] = await fetchClubVisitors(clubId);
          if (vs.length > 0) await promoteVisitors(clubId, vs);
        } catch { /* sign-in promotion is best-effort */ }
        // All active visitor-role member rows: manual visitors and promoted sign-ins.
        const { data, error } = await supabase.from("club_members")
          .select("id, name, gender, ladder_position, ranking_points")
          .eq("club_id", clubId).eq("role", "visitor").eq("status", "active").order("name");
        if (error) throw error;
        if (cancelled) return;
        const visitorRatings = await fetchClubSeedingRatings(clubId);
        if (cancelled) return;
        const rows = ((data ?? []) as any[]).map((m) => ({ id: String(m.id), name: m.name || "Visitor", ladder: m.ladder_position ?? null, points: seedingStrength(visitorRatings, String(m.id), m.ranking_points), gender: m.gender ?? null }));
        setVisitorMembers(rows.map(({ gender, ...r }) => r));
        setGenderByMember((m) => { const n = new Map(m); rows.forEach((r) => n.set(r.id, r.gender)); return n; });
      } catch { /* leave visitors out rather than block the step */ }
    })();
    return () => { cancelled = true; };
  }, [a.includeVisitors, clubId]);
  const visitorIdSet = useMemo(() => new Set(visitorMembers.map((v) => v.id)), [visitorMembers]);
  const memberPool = useMemo(
    () => juniorPool ?? (a.includeVisitors ? [...members, ...visitorMembers.filter((v) => !members.some((m) => m.id === v.id))] : members),
    [a.includeVisitors, members, visitorMembers, juniorPool],
  );

  const [phoneCh, setPhoneCh] = useState<{ whatsapp: boolean; sms: boolean }>({ whatsapp: false, sms: false });
  useEffect(() => {
    supabase.from("clubs").select("whatsapp_enabled, sms_enabled").eq("id", clubId).maybeSingle()
      .then(({ data }) => setPhoneCh({ whatsapp: !!(data as any)?.whatsapp_enabled, sms: !!(data as any)?.sms_enabled }));
  }, [clubId]);
  // Event owner is derived from the SquashHub federation tree — never typed.
  const { data: hierarchy, isLoading: hierLoading } = useOrgHierarchyLite();
  const assocTenant = useAssociationTenant(clubId);
  const ownerLoading = hierLoading;
  const ownOrgId = useMemo(() => {
    if (!hierarchy) return null;
    return assocTenant.isAssociation ? assocTenant.orgId : hierarchy.orgs.find((o) => o.kind === "club" && o.club_id === clubId)?.id ?? null;
  }, [hierarchy, assocTenant.isAssociation, assocTenant.orgId, clubId]);
  // The body's master zone: its own zone row when it is one, otherwise the zone above it in the junior groupings.
  const ownZone = useMemo(() => {
    if (!hierarchy || !ownOrgId) return null;
    const self = hierarchy.orgs.find((o) => o.id === ownOrgId);
    if (self?.kind === "zone") return self;
    return parentZoneOf(ownOrgId, hierarchy.orgs, hierarchy.groupings);
  }, [hierarchy, ownOrgId]);
  // Junior bodies (zones, provincials and the regional associations grouped under them) say Boys/Girls.
  const isJuniorBody = useMemo(() => {
    if (!hierarchy || !ownOrgId) return false;
    const self = hierarchy.orgs.find((o) => o.id === ownOrgId);
    return self?.kind === "zone" || self?.kind === "provincial" || !!ownZone;
  }, [hierarchy, ownOrgId, ownZone]);
  // Junior bodies pick from the junior squads (same list as the Junior squash board), never the body's management.
  useEffect(() => {
    if (!isJuniorBody || !ownOrgId) { setJuniorPool(null); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await (supabase as any).rpc("junior_squads_for", { _club_id: null, _org_id: ownOrgId });
      if (error || cancelled) return;
      const rows = ((data ?? []) as SquadRow[]).filter((r) => r.junior_player !== false);
      setJuniorPool(rows.map((r) => ({ id: String(r.member_id), name: `${r.name || "Player"}${r.club_name ? ` (${r.club_name})` : ""}`, ladder: null, points: null })));
      setGenderByMember((p) => { const n = new Map(p); rows.forEach((r) => n.set(String(r.member_id), r.gender_group === "boys" ? "male" : r.gender_group === "girls" ? "female" : null)); return n; });
      const ids = rows.map((r) => String(r.member_id)); const lm = new Map<string, string[]>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data: regs } = await (supabase as any).from("member_league_registrations").select("club_member_id, league_id").in("club_member_id", ids.slice(i, i + 200));
        ((regs ?? []) as any[]).forEach((r) => { if (!r.league_id) return; const l = lm.get(r.club_member_id) ?? []; l.push(String(r.league_id)); lm.set(r.club_member_id, l); });
      }
      if (!cancelled) setLeaguesByMember((p) => new Map([...p, ...lm]));
    })();
    return () => { cancelled = true; };
  }, [isJuniorBody, ownOrgId]);
  const derivedOwner: string | null = useMemo(() => {
    if (!a.scope) return null;
    if (a.scope === "club") return clubName || hierarchy?.clubNames.get(clubId) || null;
    if (!hierarchy) return null;
    const own = ownOrgId;
    // An association/junior body workspace owns its own regional events.
    if (a.scope === "zone") {
      const zid = a.zoneId ?? ownZone?.id ?? null;
      return hierarchy.orgs.find((o) => o.id === zid && o.kind === "zone")?.name ?? null;
    }
    if (a.scope === "regional" && assocTenant.isAssociation) return hierarchy.orgs.find((o) => o.id === own)?.name ?? assocTenant.name ?? null;
    if (a.scope === "regional") return owningAssociation(own, hierarchy.orgs, hierarchy.rels)?.name ?? null;
    return federationRoot(own, hierarchy.orgs, hierarchy.rels)?.name ?? null;
  }, [a.scope, a.zoneId, clubId, clubName, hierarchy, assocTenant.isAssociation, ownOrgId, ownZone]);
  useEffect(() => {
    if (a.scope && (a.ownerName ?? "") !== (derivedOwner ?? "")) setA((prev) => ({ ...prev, ownerName: derivedOwner ?? "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedOwner, a.scope]);
  // Association/junior-body workspaces run events for their clubs and beyond — "Club" level is meaningless there.
  useEffect(() => {
    if (!assocTenant.isResolved) return;
    if ((assocTenant.isAssociation && a.scope === "club") || (!assocTenant.isAssociation && a.scope === "zone")) setA((prev) => ({ ...prev, scope: null, ownerName: "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assocTenant.isResolved, assocTenant.isAssociation, a.scope]);
  const chAvail = (c: Channel) => c === "in_app" || c === "email" || phoneCh[c];
  const msg: MsgCfg = { ...DEFAULT_MSG, ...(a.msg ?? {}) };
  const setMsg = (p: Partial<MsgCfg>) => setA({ ...a, msg: { ...msg, ...p } });

  const cats = a.categories.map((c) => c.trim()).filter(Boolean);
  /** Planned match time already chosen per category on the Tournament structure page (longest wins). */
  const structureMinutes = (kind: "singles" | "doubles"): string => {
    const raw = a.originalStructure as Record<string, any> | undefined;
    const durs = raw?.group_durations ?? {}, types = raw?.league_match_types ?? {}, modes = raw?.league_scoring_modes ?? {};
    const vals = Object.keys(durs).filter((id) => (types[id] ?? "singles") === kind && modes[id] !== "time_capped_points").map((id) => Number(durs[id]) || 0).filter((n) => n > 0);
    return vals.length ? String(Math.max(...vals)) : "";
  };
  const avoidB2BControl = (
    <label className="flex items-start gap-2 text-sm cursor-pointer">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={a.scheduling?.avoidBackToBack ?? true}
        onChange={(e) => setA({ ...a, scheduling: { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}), avoidBackToBack: e.target.checked } })} />
      <span><span className="font-medium">Avoid back-to-back matches</span>
        <span className="block text-xs text-muted-foreground">A player or pair is never given two games in a row; a court may stand empty for a slot instead.</span></span>
    </label>
  );
  /** Every place a player can end up: a subcategory, or the category itself when it has none. */
  const units = cats.flatMap((c) => {
    const subs = (a.subcats[c] ?? []).map((x) => x.trim()).filter(Boolean);
    return subs.length ? subs.map((x) => ({ key: `${c}::${x}`, base: categoryDisplayName(a, `${c}::${x}`) })) : [{ key: c, base: categoryDisplayName(a, c) }];
  }).map((u) => {
    const d: Disc | null = a.playType === "singles" || a.playType === "doubles" ? a.playType : (a.disc[u.key] ?? null);
    const catName = u.key.split("::")[0].trim().toLowerCase();
    const rawType = a.categoryTypes?.[u.key.split("::")[0]]
      ?? Object.entries(a.categoryTypes ?? {}).find(([k]) => k.trim().toLowerCase() === catName)?.[1]
      ?? null;
    const categoryType = ((rawType as string) === "men" ? "mens" : rawType) as typeof rawType;
    return { ...u, categoryType, disc: d, label: `${u.base} · ${d ? PLAY_LABEL[d] : "Singles or Doubles?"}` };
  });
  const unitBase = (k: string) => units.find((u) => u.key === k)?.base ?? k;
  const poolRule = (k: string): PoolPlan => poolPlanOf(a, k) ?? { mode: "none" };
  const setPoolRule = (k: string, patch: Partial<PoolPlan>) => setA((prev) => ({ ...prev, poolPlan: { ...(prev.poolPlan ?? {}), [k]: { ...poolPlanOf(prev, k), ...patch } as PoolPlan } }));
  const poolQualification = (k: string) => poolQualificationOf(a, k);
  const setPoolQualification = (k: string, patch: Partial<PoolQualification>) => setA((prev) => ({ ...prev, playoffPoolQualifiers: { ...(prev.playoffPoolQualifiers ?? {}), [k]: { ...poolQualificationOf(prev, k), ...patch } } }));
  const poolControl = (u: (typeof units)[number]) => {
    const pp = poolRule(u.key);
    const exp = Number(a.unitEntries?.[u.key]) || 0;
    const rec = pp.mode === "auto" && exp ? recommendPools(exp, Number(pp.target) || 5) : [];
    return <div className="space-y-2 text-xs" aria-label={`Pool structure for ${u.base}`}>
      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">Create pools?</span>
        {(["auto", "none", "later"] as PoolMode[]).map((m) => <Button key={m} type="button" size="sm" variant={pp.mode === m ? "default" : "outline"} aria-pressed={pp.mode === m} onClick={() => setPoolRule(u.key, { mode: m })}>{m === "auto" ? "Yes" : m === "none" ? "No" : "Decide after entries close"}</Button>)}
      </div>
      {pp.mode === "auto" && <label className="flex flex-wrap items-center gap-2"><span>Preferred pool size</span><Input type="number" min={2} className="h-7 w-20" aria-label={`Preferred pool size for ${u.base}`} value={pp.target ?? "5"} onChange={(e) => setPoolRule(u.key, { target: e.target.value })} />
        <span className="text-muted-foreground">Balanced from actual entries{rec.length ? ` · with ${exp} expected: ${rec.length > 1 ? `${rec.length} pools (${rec.join(", ")})` : "one group"}` : ""}</span></label>}
      {pp.mode === "later" && <p className="text-muted-foreground">Review and accept the actual pools before generating fixtures.</p>}
      {pp.mode !== "none" && formatFor(u.key).kind === "knockout" && <p className="text-muted-foreground">Knockout inside each pool: losers are eliminated within their pool until it reaches its qualifiers, then the play-offs take over. No round robin is played.</p>}
      {pp.mode !== "none" && formatFor(u.key).kind === "swiss" && <p className="text-destructive">Swiss pairs the whole field by results, so it can't run inside pools. Turn pools off or change the planned format.</p>}
    </div>;
  };
  const setDisc = (k: string, d: Disc) => setA({ ...a, disc: { ...a.disc, [k]: d } });
  const setPlayType = (p: Exclude<PlayType, null>) => {
    if (p === "both") { setA({ ...a, playType: p }); return; }
    const disc: Record<string, Disc> = {};
    units.forEach((u) => { disc[u.key] = p; });
    setA({ ...a, playType: p, disc });
  };
  const dblUnits = units.filter((u) => u.disc === "doubles");
  const isBellsUnit = (k: string) => { const sc = a.scoringOverrides?.[k] ?? a.scoringOverrides?.[k.split("::")[0]] ?? a.scoring; return sc?.mode === "time_capped_points"; };
  const scoring = a.scoring ? { ...DEFAULT_SCORING, ...a.scoring } : null;
  const scoringFor = (key: string) => a.scoringOverrides?.[key] ?? a.scoringOverrides?.[key.split("::")[0]] ?? scoring;
  const scoringOk = (s: MatchScoring | null) => !!s && (s.mode === "standard" || slotMinutes(s) > 0);
  const setScoring = (patch: Partial<MatchScoring>) => setA({ ...a, scoring: { ...(scoring ?? DEFAULT_SCORING), ...patch } });
  const setScoringOverride = (key: string, patch: Partial<MatchScoring> | null) => {
    const next = { ...(a.scoringOverrides ?? {}) };
    if (patch === null) delete next[key]; else next[key] = { ...(next[key] ?? scoringFor(key) ?? DEFAULT_SCORING), ...patch };
    setA({ ...a, scoringOverrides: next });
  };
  const validOverrides = units.filter((u) => scoring && scoringFor(u.key) && scoringText(scoringFor(u.key) ?? scoring) !== scoringText(scoring));
  const playoff = { ...DEFAULT_PLAYOFF, ...a.playoff };
  const playoffFor = (key: string): PlayoffPlan => a.playoffOverrides?.[key] ?? a.playoffOverrides?.[key.split("::")[0]] ?? playoff;
  const setPlayoff = (patch: Partial<PlayoffPlan>) => setA({ ...a, playoff: { ...playoff, ...patch } });
  const setPlayoffOverride = (key: string, patch: Partial<PlayoffPlan> | null) => {
    const next = { ...(a.playoffOverrides ?? {}) };
    if (patch === null) delete next[key]; else next[key] = { ...playoffFor(key), ...patch };
    setA({ ...a, playoffOverrides: next, ...(patch?.pairing ? { stages: choosePlayoffPairing(a.stages, key, units.map((u) => u.key), patch.pairing) as ClubStage[] } : {}) });
  };
  const { data: swissPilot = false } = useClubBetaFeature(clubId, "tournament_swiss_category_rounds");
  const { data: savedStagePlannerFlag = false } = useClubBetaFeature(clubId, "tournament_stage_planner");
  const { data: savedStructureStep = false } = useClubBetaFeature(clubId, "tournament_structure_step");
  // Retire the old Riverside pilot without deleting compatible saved answers.
  const stagePlannerFlag = retiredStructurePilotFlag(clubId, savedStagePlannerFlag);
  const structureStep = retiredStructurePilotFlag(clubId, savedStructureStep);
  const rowStructure = rowStructurePilot(clubId, structureStep, window.location.hostname, tournamentId ?? a.createdTournamentId);
  const { data: cardStructureFlag = false } = useClubBetaFeature(clubId, "tournament_card_structure");
  const cardStructure = cardStructurePilot(clubId, window.location.hostname, tournamentId ?? a.createdTournamentId, cardStructureFlag);
  const [rowStructureDirty, setRowStructureDirty] = useState(false);
  const stagePlanner = stagePlannerFlag || structureStep;
  const [structEditing, setStructEditing] = useState<string | null>(null);
  const format: FormatPlan = { ...DEFAULT_FORMAT, ...a.format };
  const formatFor = (key: string): FormatPlan => a.formatOverrides?.[key] ?? a.formatOverrides?.[key.split("::")[0]] ?? format;
  const setFormat = (patch: Partial<FormatPlan>) => setA({ ...a, format: { ...format, ...patch } });
  const setFormatOverride = (key: string, patch: Partial<FormatPlan> | null) => {
    const next = { ...(a.formatOverrides ?? {}) };
    if (patch === null) delete next[key]; else next[key] = { ...formatFor(key), ...patch };
    setA({ ...a, formatOverrides: next });
  };
  const formatDetail = (f: FormatPlan) => {
    if (!f.kind) return "Not chosen";
    if (cardStructure && String(f.kind) === "monrad") return "Monrad (positional draw) · planned";
    if (cardStructure && f.kind === "pools") return `Round robin · ${f.pools || 1} pool${Number(f.pools || 1) === 1 ? "" : "s"} (planned)`;
    const extra = f.kind === "knockout" ? (units.some((u) => (poolPlanOf(a, u.key)?.mode ?? "none") !== "none") ? " · elimination inside pools where pools are set, down to each pool's qualifiers, then play-offs" : " · bracket from expected entries") : f.kind === "swiss" && (f.swissRoundsConfirmed || f.swissRounds) ? (f.swissRoundsConfirmed ? ` · ${f.swissRoundsConfirmed} rounds (confirmed)` : ` · about ${f.swissRounds} rounds`) : f.kind === "cross" ? ` · ${f.crossMode === "parent" ? "between subcategories of the same category only" : f.crossMode === "chosen" ? (f.crossPairs?.length ? `only ${f.crossPairs.map(([x, y]) => `${unitBase(x)} v ${unitBase(y)}`).join(", ")}` : "pairings not chosen") : crossList(f).length >= 2 ? `across ${crossList(f).map(unitBase).join(", ")} (all play each other)` : "participating groups not chosen"}` : f.kind === "pools" ? " · pools per category/subcategory decided later" : "";
    return `${COMP_LABEL[f.kind]}${extra} (planned)`;
  };
  const formatExceptions = units.filter((u) => formatDetail(formatFor(u.key)) !== formatDetail(format));
  const formatOk = (f: FormatPlan) => f.kind !== null;
  /** Playoffs only apply where the planned format is not already a knockout. */
  /** Actual configured knockout path, e.g. "Pool knockout → Semifinal → Final" (never assumes Quarterfinals). */
  const koPath = (key: string) => configuredPathText(a as any, key, (poolPlanOf(a, key)?.mode ?? "none") !== "none" ? "Pool knockout" : "Knockout rounds");
  const playoffActive = (key: string) => playoffFor(key).choice === "playoffs" && formatFor(key).kind !== "knockout";
  const playoffExceptions = units.filter((u) => playoffDetail(playoffFor(u.key), formatFor(u.key).kind, koPath(u.key)) !== playoffDetail(playoff, format.kind));
  const partnerOf = (k: string): Partner | null => a.partner?.[k] ?? null;
  const fee: FeeCfg = { ...DEFAULT_FEE, ...(a.fee ?? {}) };
  const setFee = (p: Partial<FeeCfg>) => setA({ ...a, fee: { ...fee, ...p } });
  const feeFor = (k: string) => (fee.varies ? fee.perUnit[k] ?? "" : fee.amount);
  const feeAmountsVary = fee.varies && new Set(units.map((u) => Number(feeFor(u.key)) || 0)).size > 1;
  // Keep the saved tournament's "A player may pay for both partners" answer in step with the builder, so the
  // partner-payment buttons the players see always match what the messages promise (not only after Complete Setup).
  const partnerPayAnswer: boolean | undefined = fee.has && dblUnits.length > 0 && fee.doublesCover !== null ? fee.doublesCover : undefined;
  // Serialization is local only. Hosted saves require an explicit organiser action.
  const answersJson = JSON.stringify(a);
  const drawPlanJson = JSON.stringify(drawPlanOf(a as any));
  const [savingDraft, setSavingDraft] = useState(false);
  /** Last answers written to the tournament by an explicit save; drives the unsaved-changes indicator. */
  const [savedAnswersJson, setSavedAnswersJson] = useState<string | null>(null);
  const setupUnsaved = !!a.createdTournamentId && savedAnswersJson !== null && savedAnswersJson !== answersJson;
  const [blockRevision, setBlockRevision] = useState(0);
  const bookOneBlock = async (stageId: string, index: number) => {
    if (!a.createdTournamentId || !a.planId || setupUnsaved) throw new Error("Save setup before booking this block.");
    const cur = await loadLifecycle(a.createdTournamentId);
    if (!cur || setupChangedElsewhere(cur.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE);
    const stage = stages.find((s) => s.id === stageId), block = stage?.courtBlocks?.[index];
    if (!block) throw new Error("This block is no longer available.");
    const all = bookableSlots(a.planId, stages);
    const result = await bookPlanSlots(clubId, a.planId, a.name?.trim() || "Club Championships", slotsForPlayerBlock(all, block), all);
    setBlockRevision((v) => v + 1);
    if (result.conflicts.length && !result.booked) return `Nothing was booked: ${result.conflicts.map((c) => c.reason).join("; ")}`;
    return `Booked ${result.booked} court slots for this block.${result.conflicts.length ? ` ${result.conflicts.length} slots could not be booked: ${result.conflicts.map((c) => c.reason).join("; ")}` : ""}`;
  };
  const removeOneBlock = async (stageId: string, index: number) => {
    const localStage = stages.find((s) => s.id === stageId);
    const block = localStage?.courtBlocks?.[index];
    if (!block) return;
    if (a.createdTournamentId) {
      const cur = await loadLifecycle(a.createdTournamentId);
      if (!cur || setupChangedElsewhere(cur.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE);
      const saved = cur.answers as any;
      // Index remains stable while editing this row; remove its saved window even
      // if its local time/courts have just been changed and not yet saved.
      const next = { ...saved, stages: removeCourtBlockFromStages(saved.stages ?? [], stageId, index) };
      await saveLifecycle(a.createdTournamentId, { ...cur, answers: next });
      serverBaselineRef.current = canonicalJson(next);
      // Release every unused reservation of this plan that the saved schedule no longer
      // holds, whatever interval or window it was booked with: nothing stale may remain.
      if (saved.planId) await retirePlanReservations(clubId, saved.planId, bookableSlots(saved.planId, refreshedStages(next.stages ?? [])));
    }
    // The removal is saved. Keep "unsaved" true only for edits that were already pending.
    const wasUnsaved = setupUnsaved;
    const nextLocal = { ...a, stages: removeCourtBlockFromStages(refreshedStages(a.stages ?? []), stageId, index) };
    setA(nextLocal);
    if (!wasUnsaved && a.createdTournamentId) setSavedAnswersJson(JSON.stringify(nextLocal));
    setBlockRevision((v) => v + 1);
  };
  useEffect(() => { if (savedAnswersJson === null && serverReady && a.createdTournamentId) setSavedAnswersJson(answersJson); }, [serverReady, a.createdTournamentId]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * The ONE explicit save pipeline used by every save button (Stages & Scheduling, footer, Summary):
   * attach planned play-off rounds to the running tournament and create/refresh their fixtures.
   * Idempotent; never touches played games, results, bookings or other categories.
   */
  const updateTournamentFixtures = async (tid: string, plan: any) => {
    assertTournamentPairingWritable(tid);
    const attached = await attachTimelinePlayoffs(tid, plan);
    const made = await createPlannedPlayoffFixtures(tid, plan);
    return { attached, made };
  };
  const saveSetupDraft = async () => {
    const tid = a.createdTournamentId;
    if (!tid || !serverReady || savingDraft) return;
    setSavingDraft(true);
    try {
      assertTournamentPairingWritable(tid);
      const cur = await loadLifecycle(tid);
      if (!cur) throw new Error("The saved tournament couldn't be read. Nothing was saved.");
      if (setupChangedElsewhere(cur.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE);
      const snapshot = answersJson;
      await saveLifecycle(tid, { ...cur, answers: JSON.parse(snapshot), format_plan: JSON.parse(drawPlanJson), ...(partnerPayAnswer === undefined ? {} : { partner_pay: partnerPayAnswer }) });
      serverBaselineRef.current = canonicalJson(JSON.parse(snapshot));
      if (!await pushStructureRoundsLive(clubId, tid, JSON.parse(snapshot))) return;
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey.includes(tid) });
      const { attached, made } = await updateTournamentFixtures(tid, JSON.parse(drawPlanJson));
      setSavedAnswersJson(snapshot);
      toast.success(attached || made ? `Setup saved and fixtures updated${made ? ` — ${made} play-off fixtures created` : ""}. Existing games, results and bookings unchanged.` : "Setup saved. Fixtures already up to date; existing games and court bookings unchanged.");
    } catch (e: any) { toast.error(e.message); }
    finally { setSavingDraft(false); }
  };
  const feeUnitText = (u: { key: string; disc: Disc | null }) => `R${feeFor(u.key) || "?"} ${u.disc === "doubles" && fee.doublesBasis === "pair" ? "per pair" : "per player"}`;
  const methodOpts = payCfg ? tournamentMethodOptions(payCfg) : [];
  const availMethods = methodOpts.filter((o) => o.available);
  /** One possible method = nothing to choose; it is simply the accepted method. */
  const chosenMethods = availMethods.length === 1 ? [availMethods[0].key] : allowedMethods(fee.methods, methodOpts);
  const bankingMissing = !!payCfg && !methodOpts.some((o) => o.available && o.key !== "account");
  const methodText = chosenMethods.map((m) => methodOpts.find((o) => o.key === m)?.label.split(" (")[0].split(" —")[0] ?? m).join(", ") || "none chosen";
  /** What a picked entrant owes, worded for the notification (pair-aware). */
  const dueText = (u?: { key: string; disc: Disc | null }) => {
    if (!fee.has || !u) return "";
    const amt = feeFor(u.key) || "?";
    if (u.disc === "doubles" && fee.doublesBasis === "pair") return `R${amt} for your pair${fee.doublesCover ? " (either partner can pay for both)" : ""}`;
    if (u.disc === "doubles" && fee.doublesCover) return `R${amt} each (you may pay R${Number(amt) * 2 || "?"} for both of you)`;
    return `R${amt}`;
  };
  const feeSummary = fee.has === null ? "Not chosen" : !fee.has ? "No entry fee" : fee.varies ? "Varies by category" : `R${fee.amount || "?"}`;
  const discOk = units.every((u) => u.disc !== null);
  const unitLabel = (k: string) => units.find((u) => u.key === k)?.label ?? "Not placed yet";
  /** A follow-up stage ("X · Stage 2") has the same players as its first stage, so it inherits that stage's entry rules. */
  const stageParentKey = (k: string): string | null => {
    const [cat, ...rest] = k.split("::");
    const m = cat.match(/^(.*?)\s*·\s*Stage\s*\d+$/i);
    if (!m || !cats.includes(m[1].trim())) return null;
    return [m[1].trim(), ...rest].join("::");
  };
  /** Places players can be picked into — follow-up stages are filled from their first stage's results. */
  const pickUnits = units.filter((u) => { const p = stageParentKey(u.key); return !(p && units.some((x) => x.key === p)); });
  const defaultElig: Elig = a.source === "both" ? { mode: "manual", leagueIds: [], placement: "choose", alsoEveryone: true } : DEFAULT_ELIG;
  const eligOf = (k: string): Elig => {
    const parent = stageParentKey(k);
    if (parent && units.some((u) => u.key === parent)) return eligOf(parent);
    return a.elig[k] ?? ((rowStructure || cardStructure) && k.includes("::") ? a.elig[k.split("::")[0]] : undefined) ?? defaultElig;
  };
  const setElig = (k: string, p: Partial<Elig>) => {
    const next = { ...eligOf(k), ...p };
    // Members of chosen leagues are always placed in this group automatically.
    if (next.mode === "leagues") next.placement = "auto";
    setA({ ...a, elig: { ...a.elig, [k]: next } });
  };
  const leagueName = (id: string) => leagues.find((l) => l.id === id)?.name ?? "League";
  // Eligibility = gender category +, when the event is scoped to leagues, actual
  // league registration. A 7th-league player can never tick the 6th-league event.
  const fits = (id: string, key: string) => {
    const cat = units.find((u) => u.key === key)?.categoryType;
    if (!isPlayerEligibleForCategory(genderByMember.get(id), cat)) return false;
    const e = eligOf(key);
    if (e.alsoEveryone) return true; // Everyone may enter; leagues only guide auto-categorisation.
    if (e.mode === "leagues" && e.leagueIds.length > 0) {
      const memberLeagues = leaguesByMember.get(id) ?? [];
      if (memberLeagues.some((l) => e.leagueIds.includes(l))) return true;
      // Open/mixed event scoped to one gender's leagues (e.g. Mens A = men's 1st–4th):
      // the league scope ranks that gender only; players of the other gender may still enter.
      if (cat === "open" || cat === "mixed") {
        const g = String(genderByMember.get(id) ?? "").toLowerCase();
        const pg = /^(f|female|ladies|lady|women|woman)$/.test(g) ? "ladies" : /^(m|male|men|man|mens)$/.test(g) ? "mens" : null;
        const scopeGenders = new Set(e.leagueIds.map((l) => inferCategory(leagueName(l))));
        if (pg && !scopeGenders.has(pg) && !scopeGenders.has("open") && !scopeGenders.has("mixed") && !scopeGenders.has(null)) return true;
      }
      return false;
    }
    return true;
  };
  const autoPlace = (id: string) => {
    const key = placeByLeague({ memberId: id, units, eligOf, leaguesByMember, genderByMember });
    // The legacy women's-in-men's-leagues fallback must never bypass explicit Men only in the row pilot.
    return (rowStructure || cardStructure) && key && !fits(id, key) ? "" : key;
  };
  const manualFits = (id: string, key: string) => fits(id, key) || adminPlacementAllowed(eligOf(key), leaguesByMember.get(id) ?? [], isPlayerEligibleForCategory(genderByMember.get(id), units.find((u) => u.key === key)?.categoryType));
  /** Names for picked/paired players who aren't in this club's list (other clubs, guests) — display only. */
  const { user: nameLookupUser } = useAuth();
  const nameTournamentId = tournamentId ?? a.createdTournamentId;
  const missingNameIds = useMemo(() => {
    const known = new Set(memberPool.map((m) => m.id));
    const ids = new Set<string>([...Object.keys(a.picks ?? {}), ...Object.values(a.pairs ?? {}).flat(2).map(String)]);
    return [...ids].filter((id) => id && !known.has(id)).sort();
  }, [memberPool, a.picks, a.pairs]);
  const { data: extraNames } = useQuery({
    queryKey: ["builder-player-names", clubId, nameTournamentId, nameLookupUser?.id, missingNameIds.join(",")],
    enabled: !!nameLookupUser && missingNameIds.length > 0,
    queryFn: () => loadPlayerNames(missingNameIds, nameTournamentId,
      tid => (supabase as any).rpc("tournament_member_names", { p_champ_id: tid }),
      ids => supabase.from("club_members").select("id, name").in("id", ids)),
    retry: 2,
    staleTime: 60_000,
  });
  const memberName = (id: string) => memberPool.find((m) => m.id === id)?.name ?? extraNames?.get(id) ?? "Member";
  const pickIds = Object.keys(a.picks);
  /** Import an entry-form CSV: tick matched members and place them per entered event; never creates people. */
  const importEntries = async (file: File) => {
    const rows = parseEntryCsv(await file.text());
    const matches = matchEntries(rows, members.map((m) => ({ ...m, ...contacts.get(m.id) })));
    let next = { ...a.picks }; let added = 0; const problems: string[] = [];
    for (const mt of matches) {
      if (!mt.memberId) { problems.push(`${mt.row.name || mt.row.email}: ${mt.reason}`); continue; }
      const id = mt.memberId;
      if (!(id in next)) { next[id] = []; added++; }
      for (const ev of mt.row.events) {
        const cands = units.filter((u) => (u.categoryType ?? inferCategory(u.base)) === ev || (!u.categoryType && !inferCategory(u.base) && units.length === 1));
        const ok = cands.filter((u) => manualFits(id, u.key));
        if (cands.length && !ok.length) { problems.push(`${memberName(id)}: not eligible for ${ev === "ladies" ? "Ladies" : ev === "mens" ? "Mens" : ev} (check gender/league)`); continue; }
        const auto = autoPlace(id);
        const key = ok.length === 1 ? ok[0].key : ok.find((u) => u.key === auto)?.key;
        if (key) next = addPlace(next, id, key);
        else if (ok.length > 1) problems.push(`${memberName(id)}: added — choose which ${ev === "ladies" ? "Ladies" : "Mens"} group`);
      }
    }
    setA({ ...a, picks: next });
    setImportReport({ added, problems });
  };
  const unitKeySet = new Set(units.map((u) => u.key));
  /** Only current events count; ticks for renamed/removed events are kept but ignored until cleared. */
  const placesFor = (id: string) => placesOf(a.picks, id).filter((k) => unitKeySet.has(k));
  const inUnit = (id: string, k: string) => placesFor(id).includes(k);
  const counts = pickCounts(Object.fromEntries(Object.keys(a.picks).map((id) => [id, placesOf(a.picks, id).filter((k) => unitKeySet.has(k))])));
  const [entrySnapshot, setEntrySnapshot] = useState<{ owner: string; rows: RegLite[]; state: "ready" | "loading" | "error" }>({ owner: "", rows: [], state: "loading" });
  const entryTournamentId = tournamentId ?? a.createdTournamentId;
  const entryOwner = `${clubId}:${entryTournamentId ?? "new"}`;
  useEffect(() => {
    let live = true;
    if (!entryTournamentId) { setEntrySnapshot({ owner: entryOwner, rows: [], state: "ready" }); return; }
    setEntrySnapshot({ owner: entryOwner, rows: [], state: "loading" });
    (async () => {
      const { data: owner, error: ownerError } = await fromExt("club_champs").select("id").eq("id", entryTournamentId).eq("club_id", clubId).maybeSingle();
      if (ownerError || !owner) throw new Error("Entry counts unavailable");
      const rows: RegLite[] = [];
      for (let start = 0; ; start += 1000) {
        const { data, error } = await fromExt("club_champs_registrations").select("club_member_id, partner_member_id, status, division_choices, division_partners, registration_status, registration_source, confirmed_at, fee_status, withdrawn_keep_position").eq("champ_id", entryTournamentId).order("id").range(start, start + 999);
        if (error) throw error;
        rows.push(...((data ?? []) as RegLite[]));
        if ((data ?? []).length < 1000) break;
      }
      if (live) setEntrySnapshot({ owner: entryOwner, rows, state: "ready" });
    })().catch(() => { if (live) setEntrySnapshot({ owner: entryOwner, rows: [], state: "error" }); });
    return () => { live = false; };
  }, [clubId, entryTournamentId, entryOwner, step]);
  const guideCounts = guideEntryCounts(cats, units.map((u) => u.key), a.picks, entrySnapshot.owner === entryOwner ? entrySnapshot.rows : []);
  /** Players who already entered (invite/self-entry) are listed in Pick players with their chosen events; picking only adds. */
  const enteredIds = new Set<string>();
  const enteredPlaces = new Map<string, string[]>();
  const cancelledEntryIds: string[] = [];
  if (entrySnapshot.owner === entryOwner && entrySnapshot.state === "ready") {
    // An invitation is not an entry; partners named by a real entry count as entered for that event.
    const board = boardEntries(entrySnapshot.rows as BoardReg[], isEnteredRegistration);
    board.entered.forEach((groups, id) => {
      const ks = (groups.length ? groups.map((n) => units[n - 1]?.key) : units.length === 1 ? [units[0].key] : []).filter(Boolean) as string[];
      enteredIds.add(id);
      enteredPlaces.set(id, ks);
    });
    cancelledEntryIds.push(...board.cancelled);
  }
  const enteredSig = [...enteredPlaces].map(([id, ks]) => `${id}:${ks.join(",")}`).sort().join("|");
  const cancelledSig = cancelledEntryIds.join("|");
  // A player who cancelled/declined leaves the board, so saving can never re-enter (and re-charge) them.
  useEffect(() => {
    if (!cancelledEntryIds.length) return;
    setA((prev: StepAnswers) => { const picks = pruneCancelledPicks(prev.picks, cancelledEntryIds); return picks ? { ...prev, picks } : prev; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelledSig]);
  useEffect(() => {
    if (!enteredPlaces.size) return;
    setA((prev: StepAnswers) => {
      let picks = prev.picks; let changed = false;
      enteredPlaces.forEach((ks, id) => {
        // Only add people not yet picked; an organiser's own placement is never overridden by older saved entries.
        if (shouldAutoAdd(picks, prev.removedPicks, id)) {
          picks = { ...picks, [id]: [] }; changed = true;
          ks.forEach((k) => { picks = addPlace(picks, id, k); });
          return;
        }
        // Picked but still "Not placed": use the categories from their entry (e.g. a partner named them).
        if (id in picks && shouldFillEntryPlaces(placesOf(picks, id).filter((k) => unitKeySet.has(k)), prev.removedPicks, id, ks)) {
          changed = true;
          ks.forEach((k) => { picks = addPlace(picks, id, k); });
        }
      });
      return changed ? { ...prev, picks } : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enteredSig]);
  const guideCountState = entrySnapshot.owner === entryOwner ? entrySnapshot.state : "loading";
  const anyManual = units.some((u) => eligOf(u.key).mode === "manual" || (eligOf(u.key).mode === "leagues" && !!eligOf(u.key).alsoPick));
  const selfEntry = a.source === "self" || a.source === "both";
  const showPick = a.source === "select" || a.source === "both" || anyManual;
  /** Self-entry-only tournaments still get the board, to allocate and seed players who entered. */
  const showPickStep = showPick || selfEntry;
  /** Admin selects AND assigns partners: pairing happens on the Pick step itself. */
  const adminPairUnits = showPick ? dblUnits.filter((u) => partnerOf(u.key) === "admin") : [];
  const adminPairKeys = new Set(adminPairUnits.map((u) => u.key));
  const pairMode = adminPairUnits.length > 0;
  /** Only pairs whose both players are still picked into that group count. */
  const pairsFor = (k: string): [string, string][] => (a.pairs?.[k] ?? []).filter(([x, y]) => inUnit(x, k) && inUnit(y, k));
  const unpairedIn = (k: string) => { const used = new Set(pairsFor(k).flat()); return pickIds.filter((id) => inUnit(id, k) && !used.has(id)); };
  const setPairs = (k: string, p: [string, string][]) => setA({ ...a, pairs: { ...(a.pairs ?? {}), [k]: p } });
  /** Competitive entries: a pair counts once in admin-paired doubles groups. */
  const entryCount = pickIds.reduce((n, id) => n + placesFor(id).filter((k) => !adminPairKeys.has(k)).length, 0) + adminPairUnits.reduce((n, u) => n + pairsFor(u.key).length + unpairedIn(u.key).length, 0);

  /** Admin picks everyone (no self-entry): players are notified, not invited. */
  const notifyOnly = !selfEntry && showPick;
  /** Selected players are entered on save; off = they stay invitations until they confirm (no fee before that). */
  const autoEnter = picksEnteredOnSave(selfEntry, a.autoEnterPicks, !!a.createdTournamentId);
  const defaultMsg = notifyOnly ? [
    "Hi {{first_name}},",
    "You have been entered into {{tournament_name}} at {{club_name}}.",
    "Category: {{category}}",
    ...(pairMode ? ["Your doubles partner: {{partner_name}}"] : []),
    ...(fee.has ? ["Status: Entered · Payment outstanding", "Amount due: {{amount_due}}", "Pay now: {{pay_link}}"] : ["Status: Entered"]),
    a.kind === "period" ? "Championship dates: {{dates}}" : "Tournament days: {{dates}}",
    "We'll be in touch with fixtures and updates.",
  ].join("\n\n") : [
    "Hi {{first_name}},",
    "You are invited to enter {{tournament_name}} at {{club_name}}.",
    "Categories in this tournament are: {{categories}}.",
    "Enter here: {{entry_link}}",
    "Entries close: {{closing_date}}",
    a.kind === "period" ? "Championship dates: {{dates}}" : "Tournament days: {{dates}}",
  ].join("\n\n");
  /** Notification wording is stored apart from invitation wording so switching modes never mixes them. */
  const storedBody = notifyOnly ? (msg.notifyBody ?? null) : msg.body;
  const msgBody = storedBody ?? defaultMsg;
  const msgLater = msg.later || (!notifyOnly && a.invite === "later");
  const firstPair = adminPairUnits.map((u) => ({ u, p: pairsFor(u.key)[0] })).find((x) => x.p);
  const previewVars: Record<string, string> = {
    first_name: firstPair ? (memberName(firstPair.p![0]).split(" ")[0] || "Jane") : "Jane",
    tournament_name: a.name?.trim() || "your tournament (name added when created)",
    club_name: clubName || "your club",
    categories: units.map((u) => u.label).join(", ") || "categories still to be set",
    category: firstPair ? firstPair.u.label : units[0]?.label || "[their category]",
    amount_due: dueText(firstPair ? firstPair.u : units[0]) || "[set in Fees & Payment]",
    pay_link: chosenMethods.length ? `tap the Pay button on this message, or open the tournament in SquashHub (${methodText})` : "[choose accepted payment methods in Fees & Payment]",
    partner_name: firstPair ? memberName(firstPair.p![1]) : "[assigned partner]",
    entry_link: "[entry link added when the tournament is created]",
    closing_date: a.entriesClose ? fmtDay(a.entriesClose) : "[set later]",
    dates: a.kind === "period" ? (a.periodStart ? `from ${fmtDay(a.periodStart)}, running until the last planned stage` : "[start date set in Basics]") : dayPlanPilot(clubId) ? (() => { const r = tournamentDateRange(a); return r.start ? `${fmtDay(r.start)}${r.end && r.end !== r.start ? ` – ${fmtDay(r.end)}` : ""}` : "[set in Basics]"; })() : a.days.filter((d) => d.date).map((d) => fmtDay(d.date)).join(", ") || "[set in the Dates step]",
  };
  const wa = a.waGroup ?? { use: null, url: "", include: true };
  const waUrl = wa.use ? normaliseGroupInviteUrl(wa.url) : null;
  const waOk = wa.use !== true || !!waUrl;
  const am = a.afterMatch ?? { on: null, scope: "all" as const, channels: ["in_app"] };
  const setAm = (p: Partial<typeof am>) => setA((prev) => ({ ...prev, afterMatch: { ...am, ...(prev.afterMatch ?? {}), ...p } }));
  const waLine = waUrl && wa.include ? `\n\nJoin the tournament WhatsApp group: ${waUrl}` : "";
  const setWa = (p: Partial<typeof wa>) => setA((prev) => ({ ...prev, waGroup: { ...wa, ...(prev.waGroup ?? {}), ...p } }));
  const previewBase = msgBody.replace(/{{\s*([a-z_]+)\s*}}/g, (m, k) => previewVars[k] ?? m);
  const preview = previewBase + waLine;
  const msgSummary = msgLater ? "Configure later" : `${msg.channels.filter(chAvail).map((c) => CHANNEL_LABEL[c]).join(", ") || "No channel"} · ${storedBody === null ? "suggested wording" : "custom wording"}`;
  const isChamps = a.kind === "period";
  const seedFor = (k: string): SeedMethod | null => a.seedingOverrides?.[k] ?? a.seedingOverrides?.[k.split("::")[0]] ?? a.seeding;
  const seedExceptions = units.filter((u) => seedFor(u.key) !== a.seeding);
  const stages = useMemo(() => refreshedStages(a.stages ?? []), [a.stages]);
  /** Live reservations of this plan, read from Court Bookings: a block is "booked" only when its rows exist. */
  const planSlots = useMemo(() => (a.planId ? bookableSlots(a.planId, stages) : []), [a.planId, stages]);
  const planSlotSig = planSlots.filter((x) => x.playerBlock).map((x) => x.externalId).join(",");
  const [bookingRevision, setBookingRevision] = useState(0);
  const [reservedKeys, setReservedKeys] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!a.planId || !a.createdTournamentId || !planSlotSig) { setReservedKeys(null); return; }
    let live = true;
    loadPlanBookings(clubId, a.planId).then((rows: any[]) => { if (live) setReservedKeys(new Set(rows.map((r) => `${r.external_id}|${r.date}|${r.start_time}|${r.end_time}`))); })
      .catch(() => { if (live) setReservedKeys(null); });
    return () => { live = false; };
  }, [clubId, a.planId, a.createdTournamentId, planSlotSig, blockRevision, bookingRevision]);
  const blockStatus = (block: PlayByBlock) => {
    if (!reservedKeys) return null;
    const mine = slotsForPlayerBlock(planSlots, block);
    return { total: mine.length, booked: mine.filter((x) => reservedKeys.has(`${x.externalId}|${x.date}|${x.start}|${x.end}`)).length };
  };
  const setStages = (s: ClubStage[]) => setA({ ...a, stages: refreshedStages(s) });
  /** Play-offs ticked per category on the structure page are the source of truth for play-off stages here. */
  const structurePlayoffs = useMemo(() => plannedPlayoffsByUnit(a.originalStructure as Record<string, any> | undefined), [a.originalStructure]);
  /** Play-offs ticked anywhere on the structure page: that category cannot be left on "Decide later". */
  const anyStructurePlayoffs = playoffLaterLocked(structurePlayoffs);
  /** The structure page decided on no play-off for any category: the Playoffs step is greyed out and skipped. */
  const noPlayoffsPlanned = noPlayoffStep(structurePlayoffs);
  useEffect(() => {
    if (!structurePlayoffs) return;
    const next = syncPlayoffStages(stages, structurePlayoffs, (n, u) => newStage(n, "scheduled", u, "playoff"));
    // Play-offs ticked on the structure page mean "Yes" here, so their stages show and ask for dates.
    const anyPlanned = Object.values(structurePlayoffs).some((r) => r.length > 0);
    const chosen = anyPlanned ? "playoffs" : "none";
    const needChoice = playoff.choice !== chosen;
    // A category whose play-offs are ticked on the structure page cannot sit on "Decide later" either:
    // the tick is already a decision, and a saved "later" would make the draw plan nothing.
    const ov = a.playoffOverrides ?? {};
    const fixedOverrides: Record<string, PlayoffPlan> = {};
    let overridesChanged = false;
    Object.keys(ov).forEach((k) => {
      if (playoffLaterLocked(structurePlayoffs, k) && ov[k].choice === "later") { fixedOverrides[k] = { ...ov[k], choice: "playoffs" }; overridesChanged = true; }
      else fixedOverrides[k] = ov[k];
    });
    Object.entries(structurePlayoffs).forEach(([key, rounds]) => {
      if (!rounds.length && ov[key]?.choice !== "none") {
        fixedOverrides[key] = { ...(ov[key] ?? playoff), choice: "none" };
        overridesChanged = true;
      }
    });
    const stagesChanged = !samePlayoffStages(stages, next);
    if (needChoice || stagesChanged || overridesChanged) setA({ ...a, stages: next, ...(needChoice ? { playoff: { ...playoff, choice: chosen } } : {}), ...(overridesChanged ? { playoffOverrides: fixedOverrides } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structurePlayoffs, stages, playoff.choice]);
  const bottomHalfUnits = useMemo(() => {
    const raw = a.originalStructure as Record<string, any> | undefined, keys: string[] = raw?._unit_keys ?? [];
    return keys.filter((_, i) => raw?.league_playoff_bottom_half?.[String(i + 1)]);
  }, [a.originalStructure]);
  /** New independent category rounds never share edits just because their names match. */
  const groupOf = (s: ClubStage) => stages.filter((x) => mainRoundGroupKey(x) === mainRoundGroupKey(s));
  const updStage = (id: string, p: Partial<ClubStage>) => {
    const s = stages.find((x) => x.id === id); if (!s) return;
    const ids = new Set(("unit" in p ? [s] : groupOf(s)).map((x) => x.id));
    setStages(stages.map((x) => (ids.has(x.id) ? { ...x, ...p } : x)));
  };
  const toggleStageUnit = (s: ClubStage, key: string) => {
    const g = groupOf(s); const hit = g.find((x) => x.unit === key);
    if (hit) { if (g.length > 1) setStages(stages.filter((x) => x.id !== hit.id)); return; }
    if (g.length === 1 && !s.unit) { setStages(stages.map((x) => (x.id === s.id ? { ...x, unit: key } : x))); return; }
    const last = g[g.length - 1]; const i = stages.findIndex((x) => x.id === last.id);
    const copy = { ...last, id: crypto.randomUUID(), unit: key, extraDays: (last.extraDays ?? []).map((d) => ({ ...d, courtIds: uniqueCourtIdStrings(d.courtIds) })), courtIds: uniqueCourtIdStrings(last.courtIds) };
    const next = [...stages]; next.splice(i + 1, 0, copy); setStages(next);
  };
  const setAllCategories = (s: ClubStage) => { const drop = new Set(groupOf(s).filter((x) => x.id !== s.id).map((x) => x.id)); setStages(stages.filter((x) => !drop.has(x.id)).map((x) => (x.id === s.id ? { ...x, unit: "" } : x))); };
  const stageUnit = (k: string) => (k ? unitBase(k) : "All categories");
  const courtChips = (ids: string[], set: (ids: string[]) => void) => clubCourts.length === 0 ? <p className="text-xs text-muted-foreground">No club courts found.</p> : <div className="flex flex-wrap gap-1.5">{clubCourts.map((c) => {
    const on = hasCourtId(ids, c.id);
    return <button key={c.id} type="button" aria-pressed={on} onClick={() => set(on ? uniqueCourtIdStrings(ids).filter((x) => x !== c.id) : uniqueCourtIdStrings([...ids, c.id]))} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>{c.name}</button>;
  })}</div>;
  const stageWhen = (s: ClubStage) => s.mode === "later" ? "Decide later" : s.mode === "play_by" ? `Play by ${s.deadline ? fmtDay(s.deadline) : "(deadline not set)"}` : `Scheduled ${s.date ? fmtDay(s.date) : "(date not set)"} ${s.from || "?"}–${s.to || "?"} · ${clubCourts.filter((c) => hasCourtId(s.courtIds, c.id)).map((c) => c.name).join(", ") || "no courts"}${(s.extraDays ?? []).map((d) => ` · ${d.date ? fmtDay(d.date) : "(date not set)"} ${d.from || "?"}–${d.to || "?"}`).join("")}`;
  const splitOf = (k: string): ChampsSplit => ({ ...DEFAULT_SPLIT, ...(a.split?.[k] ?? {}) });
  const champsEnd = (() => { const ds = (a.stages ?? []).map((x) => x.mode === "scheduled" ? x.date : x.mode === "play_by" ? x.deadline : "").filter(Boolean).sort(); return ds.length ? ds[ds.length - 1] : ""; })();
  const periodText = `${fmtDay(a.periodStart)} – ${champsEnd ? fmtDay(champsEnd) : "ends with the final"}`;
  const mainStages = stages.filter((s) => (s.phase ?? "main") === "main");
  const playoffStages = stages.filter((s) => s.phase === "playoff");
  const mainRounds: ClubStage[][] = (() => { const out: ClubStage[][] = []; const by = new Map<string, ClubStage[]>();
    for (const s of mainStages) { const k = mainRoundGroupKey(s); const g = by.get(k); if (g) g.push(s); else { const ng = [s]; by.set(k, ng); out.push(ng); } } return out; })();
  const suggestStages = () => {
    const main = [newStage("Round 1", "play_by", "", "main"), newStage("Round 2", "play_by", "", "main")];
    const startOf = (k: string): PlayoffStart => { const n = Number(a.unitEntries?.[k]) || 0; return n >= 8 ? "qf" : n >= 4 ? "sf" : n >= 2 ? "final" : "later"; };
    const starts = units.map((u) => startOf(u.key));
    const names = [...(starts.includes("qf") ? ["Quarterfinals"] : []), ...(starts.some((s) => s === "qf" || s === "sf") ? ["Semifinals"] : []), ...(starts.some((s) => s !== "none") ? ["Final"] : [])];
    const po = a.playoffSync === true
      ? names.map((n) => newStage(n, "later", "", "playoff"))
      : units.flatMap((u) => { const s = startOf(u.key); const own = s === "qf" ? ["Quarterfinals", "Semifinals", "Final"] : s === "sf" ? ["Semifinals", "Final"] : s === "final" ? ["Final"] : s === "custom" || s === "later" ? ["Playoffs"] : []; return own.map((n) => newStage(n, "later", u.key, "playoff")); });
    setStages([...main, ...po]);
  };
  /** Removing a stage never deletes games: a live tournament with played games in that stage blocks the removal. */
  const removeStage = async (s: ClubStage) => {
    if (s.phase === "playoff") {
      toast.info(`Play-off stages follow the category's structure page. To change ${s.name}, open the structure page → the category → Planned playoffs, tick or untick the stages, then press Done & lock.`, { duration: 9000 });
      return;
    }
    const drop = new Set(groupOf(s).map((x) => x.id));
    setStages(stages.filter((x) => !drop.has(x.id)));
  };
  const renderMainRounds = () => (
              <div className="space-y-3">
                <div className="text-sm font-semibold">Main rounds</div>
                <p className="text-xs text-muted-foreground">Choose the category before adding a round. Categories can have different round numbers and deadlines; matching names do not link separate rounds. Court blocks are still shared.</p>
                {roundCounts.length > 0 && (
                  <table className="text-xs" data-testid="round-count-check">
                    <thead><tr className="text-left text-muted-foreground"><th className="pr-3">Category</th><th className="pr-3">Structure needs</th><th className="pr-3">Rounds created</th><th className="pr-3">With a date</th><th /></tr></thead>
                    <tbody>{roundCounts.map((r) => (
                      <tr key={r.key} className="border-t border-border">
                        <td className="pr-3">{r.label}{r.rrFinish ? " (round robin R3–5)" : ""}</td><td className="pr-3">{r.required}</td><td className="pr-3">{r.created}</td><td className="pr-3">{r.dated}</td>
                        <td className={r.problem ? "text-destructive" : "text-muted-foreground"}>{r.problem ? (r.created < r.required ? "Missing rounds" : "Too many rounds") : "OK"}</td>
                      </tr>))}</tbody>
                  </table>
                )}
                {mainStages.length === 0 && <p className="text-xs text-muted-foreground">No main rounds yet.</p>}
                {mainRounds.map((g, i) => renderStage(g[0], i))}
                {(() => {
                  const lastGroup = mainRounds[mainRounds.length - 1] ?? [];
                  const scope = newRoundScope === "previous" ? lastGroup.map(s => s.unit) : [newRoundScope === "all" ? "" : newRoundScope];
                  const selectedUnits = scope.length ? scope : [""];
                  const prevGroup = [...mainRounds].reverse().find(g => /^Round\s+\d+$/i.test(g[0].name) && g.length === selectedUnits.length && g.every(s => selectedUnits.includes(s.unit))) ?? [];
                  const prev = prevGroup[0];
                  const canCopy = !!prev && (!!prev.date || !!prev.deadline || prev.mode === "later");
                  const shift = (d: string, w: number) => { if (!d) return d; const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + w * 7); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
                  const add = () => {
                    const name = nextMainRoundName(mainStages, selectedUnits);
                    const roundGroupId = crypto.randomUUID();
                    if (!canCopy || !prev) { const ns = { ...newStage(name, "play_by", selectedUnits[0], "main"), roundGroupId }; setStageOpen((o) => ({ ...o, [ns.id]: true })); setStages([...stages, ns]); return; }
                    const w = Math.max(0, Math.min(52, Number(nextRoundGapWeeks) || 1));
                    const copies: ClubStage[] = prevGroup.map((p) => ({ ...p, id: Math.random().toString(36).slice(2), roundGroupId, name, deadline: shift(p.deadline, w), date: shift(p.date, w), courtIds: uniqueCourtIdStrings(p.courtIds),
                      extraDays: p.extraDays?.map((d) => ({ ...d, date: shift(d.date, w), courtIds: uniqueCourtIdStrings(d.courtIds) })),
                      courtBlocks: p.courtBlocks?.map((d) => ({ ...d, date: shift(d.date, w), courtIds: uniqueCourtIdStrings(d.courtIds) })) }));
                    setStageOpen((o) => ({ ...o, [copies[0].id]: true }));
                    setStages([...stages, ...copies]);
                  };
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-2 text-xs">New round for
                        <select aria-label="New round for" className="h-9 max-w-[240px] rounded-md border border-input bg-background px-2 text-sm" value={newRoundScope} onChange={e => setNewRoundScope(e.target.value)}>
                          <option value="previous">{lastGroup.length ? `Same categories as ${lastGroup[0].name}` : "All categories"}</option>
                          <option value="all">All categories</option>
                          {units.map(u => <option key={u.key} value={u.key}>{u.base}</option>)}
                        </select>
                      </label>
                      <Button variant="outline" size="sm" onClick={add}><Plus className="mr-1 h-4 w-4" />Add main round</Button>
                      {canCopy && prev && (
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Copies {prev.name || "the last round"} exactly, starting
                          <Input type="number" min={0} max={52} className="h-8 w-16" aria-label="Weeks after previous round" value={nextRoundGapWeeks} onChange={(e) => setNextRoundGapWeeks(e.target.value)} />
                          week(s) later
                        </label>
                      )}
                    </div>
                  );
                })()}
              </div>
  );
  /** Advisory capacity of one scheduled main round (same maths as "Will this round fit?"). */
  const capacityOf = (s: ClubStage) => {
    if (s.phase === "playoff" || s.mode !== "scheduled") return null;
    const toMin = (t: string) => { const [h, m] = (t || "").split(":").map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : NaN; };
    const scope = units.filter((u) => !s.unit || u.key === s.unit || u.key.startsWith(`${s.unit}::`));
    let matches = 0; let courtMin = 0; let guessed = false; let timeGuessed = false;
    for (const u of scope) {
      let n = pickIds.filter((id) => placesFor(id).includes(u.key)).length;
      if (!n) { n = Number(a.unitEntries?.[u.key]) || 0; if (n) guessed = true; }
      const entrants = u.disc === "doubles" ? Math.floor(n / 2) : n;
      const m = Math.floor(entrants / 2);
      const sc = scoringFor(u.key) ?? scoring;
      const saved = structureSlotTimes(a, u.key).slotMinutes;
      const per = sc?.mode === "time_capped_points" ? slotMinutes(sc) : saved > 0 ? saved : (timeGuessed = true, sc?.bestOf === 5 ? 55 : 35);
      matches += m; courtMin += m * per;
    }
    if (!matches) return null;
    const perMatch = Math.round(courtMin / matches);
    const dayList = [{ date: s.date, from: s.from, to: s.to, courtIds: s.courtIds }, ...(s.extraDays ?? [])].filter((d) => d.date);
    const slotsOf = (d: { from: string; to: string; courtIds: string[] }) => { const w = toMin(d.to) - toMin(d.from); return w > 0 ? Math.floor(w / perMatch) * uniqueCourtIds(d.courtIds).length : 0; };
    const perDay = dayList.map(slotsOf); const slots = perDay.reduce((t, x) => t + x, 0);
    let need = 0, acc = 0; for (const x of perDay) { if (acc >= matches) break; acc += x; need++; }
    return { matches, perMatch, courtMin, guessed, timeGuessed, days: dayList.length, perDay, slots, need, fits: slots >= matches };
  };
  const visibleStages = () => [...mainStages, ...(playoff.choice === "playoffs" ? playoffStages : [])];
  const stageStatusOf = (id: string): StageStatus => {
    const s = stages.find((x) => x.id === id); if (!s) return "later";
    const { clash } = courtOverlaps(visibleStages());
    return stageStatus(s, capacityOf(s), clash.has(id));
  };
  const stageSummary = (s: ClubStage) => {
    const st = stageStatusOf(s.id); const c = capacityOf(s); const { clash, shared } = courtOverlaps(visibleStages());
    const base = s.mode === "scheduled"
      ? [s.date ? fmtDay(s.date) : "date not set", ...(s.extraDays ?? []).map((d) => d.date ? fmtDay(d.date) : "date not set")].join(" + ") + ` · ${s.from || "?"}–${s.to || "?"} · ${s.courtIds.length ? clubCourts.filter((x) => hasCourtId(s.courtIds, x.id)).map((x) => x.name).join(", ") : "no courts"}`
      : stageWhen(s);
    const extra = [c ? `~${c.matches} matches / ${c.slots} slots` : "", s.phase === "playoff" && s.pairing ? stagePairingLabel(s.pairing, s.name) : "",
      st === "conflict" ? `clashes with ${clash.get(s.id)!.join(", ")}` : "", shared.has(s.id) ? `shares courts with ${shared.get(s.id)!.join(", ")}` : ""].filter(Boolean);
    return [base, ...extra].join(" · ");
  };
  const isStageOpen = (s: ClubStage) => stageOpen[s.id] ?? ["incomplete", "conflict", "short"].includes(stageStatusOf(s.id));
  const jumpToStage = (id: string) => { setStageOpen((o) => ({ ...o, [id]: true })); requestAnimationFrame(() => document.getElementById(`stage-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const renderStage = (s: ClubStage, index: number) => {
    const idx = s.phase === "playoff" ? playoffStages.indexOf(s) : index;
    return <StageCardShell key={s.id} stage={s} index={idx} title={s.name} unitLabel={groupOf(s).map((x) => stageUnit(x.unit)).join(", ")} summary={stageSummary(s)} status={stageStatusOf(s.id)} open={isStageOpen(s)} onToggle={() => setStageOpen((o) => ({ ...o, [s.id]: !isStageOpen(s) }))}>
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", s.phase === "playoff" ? "bg-primary text-primary-foreground" : "bg-muted")}>{s.phase === "playoff" ? "Playoff" : "Main round"}</span>
        {s.phase === "playoff" ? <select aria-label="Stage applies to" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={s.unit} onChange={(e) => updStage(s.id, { unit: e.target.value })}>
          <option value="">{a.playoffSync === true ? "All categories (common date)" : "All categories"}</option>
          {units.map((u) => <option key={u.key} value={u.key}>{u.base}</option>)}
        </select> : <Popover>
          <PopoverTrigger asChild><Button type="button" variant="outline" size="sm" aria-label="Stage applies to" className="h-9">{groupOf(s).map((x) => stageUnit(x.unit)).join(", ")} ▾</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-64 space-y-1 p-2">
            <p className="px-1 pb-1 text-xs text-muted-foreground">Tick every category that plays this round.</p>
            <label className="flex items-center gap-2 rounded px-1 py-1 text-sm"><Checkbox checked={groupOf(s).some((x) => !x.unit)} onCheckedChange={() => setAllCategories(s)} />All categories</label>
            {units.map((u) => {
              const g = groupOf(s); const on = g.some((x) => x.unit === u.key);
              return <label key={u.key} className="flex items-center gap-2 rounded px-1 py-1 text-sm"><Checkbox checked={on} disabled={on && g.length === 1} aria-label={`Apply to ${u.base}`} onCheckedChange={() => toggleStageUnit(s, u.key)} />{u.base}</label>;
            })}
          </PopoverContent>
        </Popover>}
        {s.phase === "playoff" ? (
          <select aria-label="Playoff stage" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={s.name} onChange={(e) => updStage(s.id, { name: e.target.value })}>
            {s.name && !(PLAYOFF_STAGE_NAMES as readonly string[]).includes(s.name) && <option value={s.name}>{s.name}</option>}
            {PLAYOFF_STAGE_NAMES.map((n) => {
              const taken = playoffStages.some((x) => x.id !== s.id && x.unit === s.unit && x.name === n);
              return <option key={n} value={n} disabled={taken}>{n}{taken ? " (already planned)" : ""}</option>;
            })}
          </select>
        ) : (
          <Input aria-label="Stage name" className="max-w-[200px]" value={s.name} onChange={(e) => updStage(s.id, { name: e.target.value })} placeholder="e.g. Round 1" />
        )}
        {s.phase === "playoff" && (() => {
          const opts = pairingOptions(s, playoffStages, s.unit ? formatFor(s.unit).kind : format.kind);
          const cur = s.pairing ?? "later";
          return <select aria-label="Pairing / format" title="Who plays whom at this stage" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={cur} onChange={(e) => updStage(s.id, { pairing: e.target.value as PlayoffPairing })}>
            {!opts.includes(cur) && <option value={cur}>{stagePairingLabel(cur, s.name)}</option>}
            {opts.map((p) => <option key={p} value={p}>{stagePairingLabel(p, s.name)}</option>)}
          </select>;
        })()}
        <Button variant="ghost" size="icon" aria-label="Remove stage" onClick={() => void removeStage(s)}><Trash2 className="h-4 w-4" /></Button>
      </div>
      {s.phase === "playoff" && <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Start this stage">
        <span className="text-xs font-medium">Start this stage</span>
        {(["auto", "confirm"] as const).map((v) => <Button key={v} type="button" size="sm" role="radio" aria-checked={(s.start ?? "confirm") === v} variant={(s.start ?? "confirm") === v ? "default" : "outline"} onClick={() => updStage(s.id, { start: v })}>{v === "auto" ? "Automatically when previous stage is complete" : "Wait for organiser confirmation"}</Button>)}
      </div>}
      <div className="flex flex-wrap gap-2">
        {(["play_by", "scheduled", "later"] as const).map((m) => <Button key={m} type="button" size="sm" variant={s.mode === m ? "default" : "outline"} aria-pressed={s.mode === m} onClick={() => updStage(s.id, { mode: m })}>{m === "play_by" ? "Play by a date" : m === "scheduled" ? "Play on scheduled date/time" : "Decide later"}</Button>)}
      </div>
      {s.mode === "play_by" && <div className="max-w-[220px] space-y-1"><Label>Deadline</Label><Input type="date" aria-label="Play-by deadline" value={s.deadline} onChange={(e) => updStage(s.id, { deadline: e.target.value })} /></div>}
      {s.mode === "play_by" && !usesGoBook && <PlayByCourtBlocks blocks={s.courtBlocks} deadline={s.deadline} courts={clubCourts} minutes={s.courtBlockMinutes ?? slotCfg.step} normalMinutes={slotCfg.step} normalSlots={normalCourtSlots}
        onBook={(i) => bookOneBlock(s.id, i)} onRemove={(i) => removeOneBlock(s.id, i)} bookingDisabled={!a.createdTournamentId || setupUnsaved || savingDraft || !serverReady}
        bookingDisabledReason={!a.createdTournamentId ? "Complete the setup first; then these courts can be booked." : setupUnsaved ? "You have unsaved changes. Press Save & update fixtures, then Book now." : savingDraft ? "Saving…" : !serverReady ? "Loading the saved setup…" : undefined}
        status={(s.courtBlocks ?? []).map(blockStatus)}
        onMinutesChange={(courtBlockMinutes) => updStage(s.id, { courtBlockMinutes })}
        onChange={(courtBlocks) => updStage(s.id, { courtBlocks, courtBlockMinutes: s.courtBlockMinutes ?? slotCfg.step })} />}
      {s.mode === "scheduled" && <div className="space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><Label>Date</Label><Input type="date" aria-label="Scheduled date" value={s.date} onChange={(e) => updStage(s.id, { date: e.target.value })} /></div>
          <div className="space-y-1"><Label>From</Label>{slotSelect("Session from", s.from, (v) => updStage(s.id, { from: v }), slotStarts)}</div>
          <div className="space-y-1"><Label>To</Label>{slotSelect("Session to", s.to, (v) => updStage(s.id, { to: v }), s.from ? slotEnds.filter((t) => t > s.from) : slotEnds)}</div>
        </div>
        <Label>{s.phase === "playoff" && a.playoffSync === true && !s.unit ? "Courts reserved centrally for this date" : "Courts for this stage"}</Label>
        {courtChips(s.courtIds, (ids) => updStage(s.id, { courtIds: ids }))}
        {(s.extraDays ?? []).map((d, i) => {
          const setDay = (patch: Partial<StageDay>) => updStage(s.id, { extraDays: (s.extraDays ?? []).map((x, j) => j === i ? { ...x, ...patch } : x) });
          return <div key={i} className="space-y-1.5 rounded-md border border-border p-2">
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1"><Label>Day {i + 2}</Label><Input type="date" aria-label={`Day ${i + 2} date`} value={d.date} onChange={(e) => setDay({ date: e.target.value })} /></div>
              <div className="space-y-1"><Label>From</Label>{slotSelect(`Day ${i + 2} from`, d.from, (v) => setDay({ from: v }), slotStarts)}</div>
              <div className="space-y-1"><Label>To</Label>{slotSelect(`Day ${i + 2} to`, d.to, (v) => setDay({ to: v }), d.from ? slotEnds.filter((t) => t > d.from) : slotEnds)}</div>
              <Button variant="ghost" size="icon" aria-label={`Remove day ${i + 2}`} onClick={() => { if (window.confirm(`Remove ${d.date ? fmtDay(d.date) : `day ${i + 2}`}? Other days are not affected.`)) updStage(s.id, { extraDays: (s.extraDays ?? []).filter((_, j) => j !== i) }); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {courtChips(d.courtIds, (ids) => setDay({ courtIds: ids }))}
          </div>;
        })}
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><Label>Add another day for this round</Label><Input type="date" aria-label="Add another day" value="" disabled={!s.date} onChange={(e) => { const v = e.target.value; if (!v || v === s.date || (s.extraDays ?? []).some((x) => x.date === v)) return; const days = [...(s.extraDays ?? []), { date: v, from: s.from, to: s.to, courtIds: uniqueCourtIdStrings(s.courtIds) }].sort((x, y) => x.date.localeCompare(y.date)); updStage(s.id, { extraDays: days }); }} /></div>
          <p className="pb-2 text-xs text-muted-foreground">{s.date ? "New days copy the first day's times and courts — change them per day if needed." : "Choose the first date before adding more days."}</p>
        </div>
        {s.phase !== "playoff" && (() => {
          const c = capacityOf(s);
          if (!c) return null;
          const { matches, perMatch, courtMin, guessed, timeGuessed, days, perDay, slots, need, fits } = c;
          return <div className={cn("rounded-md border p-2 text-xs", fits ? "border-border bg-muted/40" : "border-destructive/50 bg-destructive/5")} data-testid="round-capacity">
            <div className="font-medium">Will this round fit?</div>
            <div>About <b>{matches}</b> matches in one round{guessed ? " (some groups use expected entries — no players picked yet)" : ""} · ~{perMatch} min each{timeGuessed ? " (guessed — set your match time under Match time per slot above)" : ""} ≈ {Math.round(courtMin / 60)} court-hours.</div>
            <div>Available: <b>{slots}</b> match slots across {days} day{days === 1 ? "" : "s"} ({perDay.join(" + ")}).</div>
            <div className={fits ? "text-foreground" : "font-medium text-destructive"}>{fits
              ? (need < days ? `Fits with ${slots - matches} spare slots — ${need} day${need === 1 ? "" : "s"} would be enough. Consider removing a day, fewer courts or a shorter session.` : `Fits, with ${slots - matches} spare slots for delays.`)
              : `Short by ${matches - slots} slots — add a day, another court or a longer session.`}</div>
            <div className="text-muted-foreground">Estimate only: also allow for minimum rest between a player's matches. Change match time under Match time per slot above.</div>
          </div>;
        })()}
      </div>}
      {(a.periodStart && ((s.mode === "play_by" && s.deadline && s.deadline < a.periodStart) || (s.mode === "scheduled" && s.date && s.date < a.periodStart))) && <p className="text-xs text-muted-foreground">Note: this date is before the championship start.</p>}
    </div>
    </StageCardShell>;
  };
  const unitEntriesOk = units.length > 0 && units.every((u) => Number(a.unitEntries?.[u.key]) > 0);
  /** Invitations only when players self-enter; admin-entered players still get an entry notification. */
  const commsSteps: StepKey[] = selfEntry ? ["Invites", "Messaging"] : notifyOnly ? ["Messaging"] : [];
  const managedCourts = dayPlanPilot(clubId);
  const steps: StepKey[] = isChamps
    ? ["Type", "Basics", "What", "Match", "Categories", "Guide", "Subcategories", ...(units.length > 1 ? ["Overrides" as const] : []), "Format", "Seeding", ...(dblUnits.length ? ["Partners" as const] : []), "Players", "Eligibility",
      ...(showPickStep ? ["Pick" as const] : []), ...commsSteps, "Fees", "Schedule", "Summary"]
    : ["Type", "Basics", "Entries", "What", "Match", "Categories", "Guide", "Subcategories", ...(units.length > 1 ? ["Overrides" as const] : []), "Format", "Seeding", ...(dblUnits.length ? ["Partners" as const] : []), "Players", "Eligibility",
      ...(showPickStep ? ["Pick" as const] : []), ...commsSteps, "Fees", ...setupDaySteps(managedCourts), "Playoffs", "Summary"];
  if (structureStep) {
    const merged = steps.filter((k) => !["Guide", "Subcategories", "Overrides", "Format"].includes(k));
    merged.splice(merged.indexOf("Categories") + 1, 0, "Structure");
    steps.splice(0, steps.length, ...merged);
  }
  if (rowStructure) {
    const compact = steps.filter((k) => !["What", "Structure", "Categories", "Match"].includes(k));
    compact.splice(compact.indexOf("Basics") + 1, 0, "Categories", "Match");
    steps.splice(0, steps.length, ...compact);
  }
  if (cardStructure) {
    const compact = mergeCardStructureSteps(steps, "Structure");
    // Structure review step removed: it only re-displayed the saved structure.
    // Seeding is chosen per category on the structure page, so the separate
    // Seeding step is no longer part of this pilot's flow.
    steps.splice(0, steps.length, ...dropCardStructureSeedingStep(compact).filter((k) => k !== "Entries"));
    // Structure selects rounds; qualification and pairing still need their own reachable controls.
  }
  const cur = steps[Math.min(step, steps.length - 1)];
  const isStruct = cur === "Structure" && !cardStructure;
  // "ExpEntries" was merged into the Structure guide; old links/resume points land there.
  const go = (k: StepKey) => { const t: StepKey = ["Courts", "Dates"].includes(k) && managedCourts ? "Basics" : k === "ExpEntries" ? "Guide" : k; const i = steps.indexOf(cardStructure && (MERGED_STRUCTURE_STEPS.includes(t) || t === "Seeding") ? "Structure" : cardStructure && t === "Entries" ? "Eligibility" : rowStructure && ["Guide", "Subcategories", "Format", "Structure", "What"].includes(t) ? "Categories" : structureStep && ["Guide", "Subcategories", "Format"].includes(t) ? "Structure" : structureStep && t === "Overrides" ? "Match" : t); if (i >= 0 && !rowStructureDirty) setStep(i); };

  const expectedTotal = cardStructure ? structureEstimateTotal(a, cats) : Number(a.entries);
  const entriesOk = expectedTotal > 0 && Number.isFinite(expectedTotal);
  const playOk = a.playType !== null;
  const daysOk = a.days.length > 0 && a.days.every((d) => d.date);
  const courtsOk = a.days.every((d) => d.venue.trim() && Number(d.courts) > 0 && d.windows.length > 0 && d.windows.every((w) => w.from && w.to && w.from < w.to));
  const eligOk = units.every((u) => { const e = eligOf(u.key); return e.mode !== "leagues" || e.leagueIds.length > 0; });
  // Organiser overrides (events outside a player's scope) are allowed; only real blockers are listed.
  // Ticks for events that were renamed/removed are ignored (never auto-deleted: typing a name must not wipe picks).
  const stalePickCount = Object.keys(a.picks).filter((id) => placesOf(a.picks, id).some((k) => !unitKeySet.has(k))).length;
  const clearStalePicks = () => setA((prev: StepAnswers) => {
    const next: typeof prev.picks = {};
    for (const id of Object.keys(prev.picks)) next[id] = placesOf(prev.picks, id).filter((k) => unitKeySet.has(k)) as any;
    return { ...prev, picks: next };
  });
  const pickProblems: string[] = (() => {
    const out: string[] = [];
    if (a.source === "select" && pickIds.length === 0) out.push("Pick at least one player.");
    for (const id of pickIds) {
      if (pairMode && placesFor(id).length === 0) out.push(`${memberName(id)}: not in any event yet.`);
    }
    for (const u of adminPairUnits) {
      const un = unpairedIn(u.key);
      if (un.length) out.push(`${u.label}: ${un.map(memberName).join(", ")} still need${un.length === 1 ? "s" : ""} a partner.`);
      pairsFor(u.key).forEach(([x, y]) => { if (!validatePairComposition([genderByMember.get(x), genderByMember.get(y)], u.categoryType, { requireMixedPair: u.categoryType === "mixed" }).valid) out.push(`${u.label}: pair ${memberName(x)} + ${memberName(y)} doesn't fit the category.`); });
    }
    return out;
  })();
  const pickOk = pickProblems.length === 0;
  const periodOk = !!a.periodStart;
  const eventRange = tournamentDateRange(a);
  const basicsOk = !!a.name?.trim() && !!a.scope && !!derivedOwner && (!isChamps || periodOk) && (!managedCourts || ((isChamps || (!!eventRange.start && !!eventRange.end)) && dateRangeValid(eventRange.start, eventRange.end) && dateRangeValid(a.entriesOpen, a.entriesClose)));
  const ownerText = a.scope ? `${SCOPE_LABEL[a.scope]} · ${derivedOwner ?? (ownerLoading ? "looking up…" : "owner not found")}` : "Level not chosen";
  /** Riverside pilot: each category must have exactly the Structure's round count (manual rounds; check only). */
  const roundCounts = clubId === RIVERSIDE_CLUB_ID ? roundCountCheck(a as any, units, stages) : [];
  const roundCountProblems = roundCounts.map((r) => r.problem).filter((x): x is string => !!x);
  const okFor: Record<StepKey, boolean> = { StructureReview: false, Structure: false, Type: a.kind !== null, Basics: basicsOk, Entries: entriesOk, ExpEntries: unitEntriesOk, What: playOk, Match: scoringOk(scoring), Categories: cats.length > 0 && cats.every((c) => COMPETITION_CATEGORIES.includes(a.categoryTypes?.[c] ?? Object.entries(a.categoryTypes ?? {}).find(([k]) => k.trim() === c)?.[1])), Guide: estimateConflicts(a, cats).length === 0, Subcategories: discOk, Overrides: units.every((u) => scoringOk(scoringFor(u.key))), Format: units.length ? units.every((u) => formatOk(formatFor(u.key))) : formatOk(format), Seeding: units.every((u) => seedFor(u.key) !== null), Partners: dblUnits.every((u) => partnerOf(u.key) !== null),
    Players: a.source !== null, Eligibility: eligOk, Pick: pickOk, Invites: a.invite !== null, Messaging: waOk && (msgLater || (msg.channels.some(chAvail) && !!msgBody.trim())), Fees: fee.has === false || (fee.has === true && units.every((u) => Number(feeFor(u.key)) >= 0 && feeFor(u.key) !== "") && chosenMethods.length > 0 && fee.confirmNeedsPay != null && !!fee.basis && !(fee.basis === "per_player" && feeAmountsVary && !fee.mixedRule) && !(fee.basis === "tiered" && (feeAmountsVary || !tiersFromFee(fee.amount, fee.tiers)))), Dates: daysOk, Courts: courtsOk, Split: true, Schedule: stages.length > 0 && stages.every(stageOk) && a.playoffSync !== null && a.playoffSync !== undefined && roundCountProblems.length === 0, Playoffs: true, Summary: false };
  okFor.Structure = okFor.Guide && okFor.Subcategories && okFor.Format;
  if (structureStep) okFor.Match = okFor.Match && okFor.Overrides;
  if (rowStructure) okFor.Categories = !rowStructureDirty && structureRowIssues(a).length === 0 && okFor.Format;
  if (cardStructure) { okFor.Structure = !rowStructureDirty && cardStructureIssues(a).length === 0; okFor.StructureReview = okFor.Structure; }
  const canNext = okFor[cur];
  /** Structure guidance (advisory): estimates, actual field and applying a recommendation on request only. */
  const guide: GuideAnswers = a.guide ?? {};
  const catUnits = (c: string) => units.filter((u) => u.key === c || u.key.startsWith(`${c}::`));
  const catIsDoubles = (c: string) => { const us = catUnits(c); return us.length > 0 && us.every((u) => u.disc === "doubles"); };
  const catUnitWord = (c: string) => catIsDoubles(c) ? "pairs" : "players";
  /** Canonical provisional estimate (Structure guide → unitEntries); see expected-entries.ts. */
  const catEstimate = (c: string) => categoryEstimate(a, c);
  const unitPicked = (k: string) => pickIds.filter((id) => placesFor(id).includes(k)).length;
  const catActual = (c: string) => Math.max(catPicked(c), catIsDoubles(c) ? Math.ceil((guideCounts[c]?.total ?? 0) / 2) : (guideCounts[c]?.total ?? 0));
  const catPicked = (c: string) => { const ids = new Set<string>(); catUnits(c).forEach((u) => pickIds.forEach((id) => { if (placesFor(id).includes(u.key)) ids.add(id); })); return catIsDoubles(c) ? Math.ceil(ids.size / 2) : ids.size; };
  const catCurrent = (c: string) => { const f = formatFor(c); return f.kind ? formatDetail(f) : undefined; };
  const setGuide = (g: GuideAnswers) => setA({ ...a, guide: { ...g, expected: a.guide?.expected ?? g.expected } });
  const setUnitEstimate = (c: string, key: string, v: string) => {
    const next = setEstimate(a, c, key, v);
    const total = cats.reduce((t, x) => t + categoryEstimate(next, x), 0);
    setA({ ...next, entries: a.entries || (total ? String(total) : "") });
  };
  const applyStructure = (c: string, o: StructureOption, extra?: Partial<GuideAnswers>) => {
    const f: FormatPlan = o.kind === "knockout" ? { ...DEFAULT_FORMAT, kind: "knockout", koPace: "paced", koPairing: "progressive" }
      : o.kind === "swiss" ? { ...DEFAULT_FORMAT, kind: "swiss", swissRounds: String(o.rounds) }
      : { ...DEFAULT_FORMAT, kind: "pools", pools: String(o.pools?.length ?? 1) };
    const single = cats.length === 1;
    const next: StepAnswers = { ...a, guide: { ...guide, ...extra, applied: { ...(guide.applied ?? {}), [c]: o.kind } } };
    if (single) next.format = f; else next.formatOverrides = setCategoryFormat(next, c, f).formatOverrides;
    if (o.kind === "pools" || o.kind === "round_robin") {
      const sizes = o.pools ?? [];
      next.poolPlan = { ...(a.poolPlan ?? {}), [c]: o.kind === "pools" ? { mode: "auto", target: String(Math.round(sizes.reduce((t, x) => t + x, 0) / Math.max(1, sizes.length))) } : { mode: "none" } };
    }
    if (o.kind === "pools") {
      const po: PlayoffPlan = { ...DEFAULT_PLAYOFF, choice: "playoffs", rounds: o.playoff === "semis" ? 2 : 1, qualification: "top_pools", pairing: o.playoff === "semis" ? "cross_pools" : "later", style: o.playoff === "placement" ? "placement" : "championship" };
      if (single) next.playoff = po; else next.playoffOverrides = { ...(a.playoffOverrides ?? {}), [c]: po };
    }
    setA(next);
    toast.success(`${c}: ${o.title} planned — you can still change it in Planned format.`);
  };
  /** True once ANY saved fixture exists for this tournament (first draw generated) — read from saved games, never from dates. */
  const [drawSaved, setDrawSaved] = useState(false);
  useEffect(() => {
    if (!tournamentId) { setDrawSaved(false); return; }
    let live = true;
    void fromExt("club_champs_matches").select("id", { count: "exact", head: true }).eq("champ_id", tournamentId)
      .then(({ count }: any) => { if (live) setDrawSaved((count ?? 0) > 0); });
    return () => { live = false; };
  }, [tournamentId]);
  /** Categories whose picked field materially differs from the estimate and hasn't been reviewed yet. */
  const fieldReview = cats.map((c) => ({ c, est: catEstimate(c), act: catActual(c) }))
    .filter((r) => materiallyDifferent(r.est, r.act) && guide.reviewedActual?.[r.c] !== r.act);
  const fieldRecs = guideRecommendations(cats, guide, isChamps, (c) => catActual(c) >= 2 ? catActual(c) : catEstimate(c));
  const reviewMode = fieldReviewMode(drawSaved, fieldReview.length);
  const renderFieldReview = () => reviewMode === "none" ? null : reviewMode === "collapsed" ? (
    <details className="rounded-md border border-border px-3 py-2 text-xs" data-testid="field-review-collapsed">
      <summary className="cursor-pointer select-none text-primary">Review original format recommendations</summary>
      <p className="mt-2 text-muted-foreground">The draw has been generated, so these planning suggestions are for reference only. Nothing here changes the running tournament unless you click "Use recommendation" — and changes that don't fit the running draw must be made from Manage Tournament.</p>
      <div className="mt-2">{fieldReviewBody()}</div>
    </details>
  ) : (
    <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3" data-testid="field-review">{fieldReviewBody()}</div>
  );
  const fieldReviewBody = () => (
    <div className="space-y-2">
      <div className="text-sm font-semibold">Your actual field differs from the estimate. Review the recommended tournament structure.</div>
      <p className="text-xs text-muted-foreground">Your chosen structure is not changed unless you click "Use recommendation".</p>
      <div className="rounded-md border border-border bg-background/40 p-2 text-xs" data-testid="field-breakdown">
        <div className="mb-1 font-medium">Every group — expected vs picked</div>
        {units.map((u) => <div key={u.key} className="grid gap-1"><span>{u.base}</span><span className="text-muted-foreground">expected {Number(a.unitEntries?.[u.key]) || "?"} · picked {unitPicked(u.key)} · planned {formatDetail(formatFor(u.key))}</span></div>)}
      </div>
      {fieldReview.map(({ c, est, act }) => (
        <div key={c} className="space-y-1">
          {catUnits(c).length > 1 && <p className="text-xs text-muted-foreground">{c} is split into {catUnits(c).map((u) => `${u.base} (${unitPicked(u.key)})`).join(", ")} — the suggestion below is for the whole category; each subgroup keeps its own draw.</p>}
          <RecommendationCard cat={c} n={act} unit={catUnitWord(c)} note={`estimated ${est}, actual`} share={fieldRecs.byCat[c]?.share} options={fieldRecs.byCat[c]?.options ?? evaluateStructures({ n: act, outcome: guide.outcome, strength: guide.strength, time: guide.time, isChamps })}
            applied={false} current={catCurrent(c)} onUse={(o) => applyStructure(c, o, { reviewedActual: { ...(guide.reviewedActual ?? {}), [c]: act } })} onOther={() => go("Format")} />
          <Button type="button" size="sm" variant="ghost" onClick={() => setA({ ...a, guide: { ...guide, reviewedActual: { ...(guide.reviewedActual ?? {}), [c]: act } } })}>Keep my current structure for {c}</Button>
        </div>
      ))}
    </div>
  );
  /** Exact reasons the Stages & scheduling step is not complete. */
  const scheduleProblems: string[] = (() => {
    const out: string[] = [];
    if (stages.length === 0) out.push("Add at least one stage (e.g. the Swiss rounds).");
    stages.forEach((s, i) => {
      const n = s.name.trim() || `Stage ${i + 1}`;
      if (!s.name.trim()) out.push(`Stage ${i + 1}: give it a name.`);
      if (s.mode === "play_by" && !s.deadline) out.push(`${n}: choose the play-by date.`);
      if (s.mode === "scheduled") {
        if (!s.date) out.push(`${n}: choose the date.`);
        if (!s.from || !s.to) out.push(`${n}: choose the From and To times.`);
        else if (s.from >= s.to) out.push(`${n}: the To time must be after the From time.`);
        if (s.courtIds.length === 0) out.push(`${n}: tick at least one court.`);
      }
    });
    if (a.playoffSync === null || a.playoffSync === undefined) out.push("Answer whether playoff dates are shared across categories (Decide later is fine).");
    out.push(...roundCountProblems);
    return out;
  })();
  const reached = useMemo(() => {
    let i = 0; while (i < steps.length - 1 && okFor[steps[i]]) i++; return i;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(okFor), steps.join()]);

  /** Exact field when the organiser picked everyone; otherwise the estimate (provisional). */
  const knownField = a.source === "select" && pickIds.length > 0;
  const champsEstimate = units.reduce((n, u) => n + (Number(a.unitEntries?.[u.key]) || 0), 0);
  /** Actual = saved entries + organiser picks, counted once per player (same source as the structure guide). */
  const champsActual = units.reduce((n, u) => n + (guideCounts[u.key]?.total ?? 0), 0);
  const fieldCount = knownField ? entryCount : isChamps ? champsEstimate : Number(a.entries) || 0;
  const courtHours = a.days.reduce((t, d) => t + (Number(d.courts) || 0) * d.windows.reduce((h, w) => {
    if (!w.from || !w.to || w.from >= w.to) return h;
    const [fh, fm] = w.from.split(":").map(Number); const [th, tm] = w.to.split(":").map(Number);
    return h + (th * 60 + tm - fh * 60 - fm) / 60;
  }, 0), 0);
  const tipReady = fieldCount > 0 && cats.length > 0 && daysOk && courtsOk;
  // Court-hour check is deliberately optimistic: pool matches, breaks, turnaround and parallel divisions are not planned here.
  const plannedPlayoffMatches = units.reduce((n, u) => n + (playoffActive(u.key) ? 2 ** playoffFor(u.key).rounds - 1 : 0), 0);
  const playoffMinutes = units.reduce((n, u) => {
    const p = playoffFor(u.key); const s = scoringFor(u.key) ?? scoring;
    if (!playoffActive(u.key) || !s) return n;
    return n + (2 ** p.rounds - 1) * (s.mode === "time_capped_points" ? slotMinutes(s) : s.bestOf === 3 ? 35 : 55);
  }, 0);
  const capacityEstimateValid = units.filter((u) => playoffActive(u.key)).every((u) => scoringOk(scoringFor(u.key) ?? scoring));
  const provisional = !knownField || pickIds.some((id) => !placesFor(id).some((k) => units.some((u) => u.key === k))) || selfEntry;
  const groupCount = (key: string) => pickIds.filter((id) => inUnit(id, key)).length;

  const discText = (k: string) => { const d = units.find((u) => u.key === k)?.disc; return d ? PLAY_LABEL[d] : "?"; };
  const eligText = (k: string) => {
    const e = eligOf(k);
    const who = e.mode === "everyone" ? "Everyone" : e.mode === "leagues" ? ((e.leagueIds.map(leagueName).join(" + ") || "Leagues not chosen") + (e.alsoEveryone ? " + everyone" : "") + (e.alsoPick ? " + players I pick" : "")) : "Players I pick" + (e.alsoEveryone ? " + everyone" : "");
    return e.mode !== "manual" && selfEntry ? `${who} · ${e.placement === "auto" ? "placed automatically" : "choose when entering"}` : who;
  };

  const setSubcats = (cat: string, names: string[] | null) => {
    const next = { ...a.subcats };
    if (names === null) delete next[cat]; else next[cat] = names;
    setA({ ...a, subcats: next });
  };

  const setDays = (days: DayAvail[]) => setA({ ...a, days });
  const updDay = (i: number, p: Partial<DayAvail>) => setDays(a.days.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const addDay = () => {
    const prev = a.days[a.days.length - 1];
    let date = "";
    if (prev?.date) { const n = new Date(prev.date + "T00:00:00"); n.setDate(n.getDate() + 1); date = n.toISOString().slice(0, 10); }
    setDays([...a.days, { date, venue: prev?.venue ?? clubName ?? "", courts: prev?.courts ?? "", windows: [{ from: "", to: "" }] }]);
  };

  const [jumped, setJumped] = useState(false);
  useEffect(() => { if (initialStep && !jumped) { setJumped(true); go(initialStep); } });
  /* ── Handover: Summary → Tournament Management ── */
  const deferred: DeferredDecision[] = (() => {
    const out: DeferredDecision[] = [];
    const ul = (keys: string[]) => keys.map(unitBase).join(", ");
    const fLater = units.filter((u) => formatFor(u.key).kind === "later").map((u) => u.key);
    if (fLater.length || (!units.length && format.kind === "later")) out.push({ id: "format", label: `Competition format${fLater.length ? ` (${ul(fLater)})` : ""}`, neededAt: "finalise", why: "Chosen at Finalise entries, once real entries are known." });
    const sLater = units.filter((u) => seedFor(u.key) === "later").map((u) => u.key);
    if (sLater.length) out.push({ id: "seeding", label: `Seeding (${ul(sLater)})`, neededAt: "finalise", why: "Depends on who actually entered." });
    if (!isChamps) { const pl = units.filter((u) => playoffFor(u.key).choice === "later" && formatFor(u.key).kind !== "knockout").map((u) => u.key); if (pl.length) out.push({ id: "playoffs", label: `Playoffs (${ul(pl)})`, neededAt: "finalise", why: "Depends on the final field size." }); }
    if (isChamps && a.playoffSync === "later") out.push({ id: "playoff_sync", label: "Playoff dates shared across categories?", neededAt: "generate", why: "Needed before fixtures are made." });
    const stLater = stages.filter((s) => s.mode === "later");
    if (stLater.length) out.push({ id: "stage_dates", label: `Stage dates (${stLater.map((s) => s.name).join(", ")})`, neededAt: "generate", why: "Needed before fixtures are made." });
    const pLater = dblUnits.filter((u) => partnerOf(u.key) === "later").map((u) => u.key);
    if (pLater.length) out.push({ id: "partners", label: `Who picks doubles partners (${ul(pLater)})`, neededAt: selfEntry ? "invite" : "finalise", why: selfEntry ? "Players need to know this before they enter." : "Pairs are needed before the draw." });
    if (selfEntry && dblUnits.some((u) => partnerOf(u.key) === "players") && (a.doublesEntry ?? null) === null) out.push({ id: "doubles_entry", label: "May a player register both partners?", neededAt: "invite", why: "Affects how players enter." });
    if (fee.has && dblUnits.length && fee.doublesCover === null) out.push({ id: "doubles_cover", label: "May one player pay for both partners?", neededAt: "invite", why: "Changes the amount shown in the message." });
    if (selfEntry && a.invite === "later") out.push({ id: "invite_audience", label: "Who to invite", neededAt: "invite", why: "Needed before invitations go out." });
    if (msgLater) out.push({ id: "message", label: notifyOnly ? "Participation notification wording/channels" : "Invitation wording/channels", neededAt: "invite", why: "Needed before players are contacted." });
    return out;
  })();
  const renderMsg = (vars: Record<string, string>) => msgBody.replace(/{{\s*([a-z_]+)\s*}}/g, (m, k) => vars[k] ?? previewVars[k] ?? m) + waLine;
  const pairPartner = (id: string, k: string) => adminPairKeys.has(k) ? pairsFor(k).find((p) => p.includes(id))?.find((x) => x !== id) ?? null : null;
  const entrantMessages: EntrantMessage[] = pickIds.filter((id) => placesFor(id).length > 0).map((id) => {
    const ks = placesFor(id); const us = ks.map((k) => units.find((x) => x.key === k)).filter(Boolean) as typeof units;
    const partners = ks.filter((k) => adminPairKeys.has(k)).map((k) => { const p = pairPartner(id, k); return p ? (ks.length > 1 ? `${memberName(p)} (${unitLabel(k)})` : memberName(p)) : null; }).filter(Boolean);
    const text = renderMsg({ first_name: memberName(id).split(" ")[0] || "there", category: us.map((u) => u.label).join(", "), partner_name: partners.length ? partners.join(", ") : "[partner to be confirmed]", amount_due: dueText(us[0]) || "" });
    return { memberId: id, name: memberName(id), text, status: fee.has ? "Entered · Payment outstanding" : "Entered" };
  });
  const [completing, setCompleting] = useState(false);
  const [completeErr, setCompleteErr] = useState<string | null>(null);
  const conflicts = setupConflicts(a);
  const setupComplete = !rowStructure && !rowStructureDirty && steps.slice(0, -1).every((k) => okFor[k]) && conflicts.length === 0;
  // ---- Pick players: explicit save state + safe removal ----
  const curPickSig = picksSignature(a.picks, a.removedPicks, autoEnter);
  const [savedPickSig, setSavedPickSig] = useState<string | null>(null);
  useEffect(() => { if (serverReady && savedPickSig === null) setSavedPickSig(curPickSig); }, [serverReady, savedPickSig, curPickSig]);
  const playersUnsaved = !!a.createdTournamentId && savedPickSig !== null && savedPickSig !== curPickSig;
  useEffect(() => {
    if (!playersUnsaved) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [playersUnsaved]);
  const [savingPlayers, setSavingPlayers] = useState(false);
  const [removeAsk, setRemoveAsk] = useState<{ id: string; unplayed: number } | null>(null);
  const doRemove = (id: string) => setA((prev) => ({ ...prev, ...removePick(prev.picks, prev.removedPicks, id) }));
  const requestRemove = async (id: string) => {
    const tid = a.createdTournamentId;
    if (!tid) { doRemove(id); return; }
    const or = ["player_a_member_id", "player_b_member_id", "partner_a_member_id", "partner_b_member_id"].map((c) => `${c}.eq.${id}`).join(",");
    const { data, error } = await (supabase as any).from("club_champs_matches").select("status, winner_member_id, score, is_bye").eq("champ_id", tid).or(or);
    if (error) { toast.error("Couldn't check this player's games — nothing was removed."); return; }
    const imp = removalImpact(data ?? []);
    if (imp.kind === "played") { toast.error(`${memberName(id)} already has ${imp.played} game${imp.played === 1 ? "" : "s"} with results, so they can't be removed. Use Pull out in Registrations instead.`); return; }
    if (imp.kind === "unplayed") { setRemoveAsk({ id, unplayed: imp.unplayed }); return; }
    doRemove(id);
  };
  const savePlayers = async () => {
    const tid = a.createdTournamentId; if (!tid) return;
    setSavingPlayers(true);
    try {
      if (setupComplete) { await completeSetup(true); }
      else {
        const life = await loadLifecycle(tid).catch(() => null);
        if (setupChangedElsewhere(life?.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE);
        await saveLifecycle(tid, { ...(life ?? {}), answers: JSON.parse(JSON.stringify(a)) });
        serverBaselineRef.current = canonicalJson(a);
        toast.message("Player list saved. Entries update when you finish the remaining setup steps.");
      }
      setSavedPickSig(curPickSig);
      if (setupComplete) toast.success("Players saved.");
    } catch (e: any) { toast.error(e?.message || "Save failed — nothing was changed."); }
    finally { setSavingPlayers(false); }
  };
  const completeSetup = async (stay = false) => {
    if (rowStructure) { toast.message("This structure preview saves drafts only. Tournament creation requires separate review."); return; }
    if (cardStructure && rowStructureDirty) { toast.message("Save the structure first."); return; }
    setCompleting(true); setCompleteErr(null);
    try {
      // Refuse before anything is written when this screen holds an older copy of the saved setup.
      if (a.createdTournamentId) { const before = await loadLifecycle(a.createdTournamentId); if (setupChangedElsewhere(before?.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE); }
      const dates = a.days.map((d) => d.date).filter(Boolean).sort();
      const amounts = units.map((u) => Number(feeFor(u.key)) || 0);
      const feeCents = fee.has ? Math.round(Math.max(0, ...amounts) * 100) : 0;
      const pms = dblUnits.map((u) => partnerOf(u.key)).filter((p): p is "admin" | "players" => p === "admin" || p === "players");
      // One entry per person per event; the person (registration) is never duplicated.
      const entrants = notifyOnly || showPickStep ? entrantsFromPicks(a.picks, units.map((u) => u.key), pairPartner) : [];
      const tid = await persistStepTournament({
        clubId, name: a.name || "Tournament", existingId: a.createdTournamentId ?? null,
        startDate: isChamps ? a.periodStart || null : managedCourts ? eventRange.start || null : dates[0] ?? null, endDate: isChamps ? null : managedCourts ? eventRange.end || null : dates[dates.length - 1] ?? null,
        entriesOpen: a.entriesOpen || null, entriesClose: a.entriesClose || null,
        feeBasis: fee.has ? { basis: fee.basis ?? null, mixedRule: fee.basis === "per_player" && feeAmountsVary ? fee.mixedRule ?? null : null, tiers: fee.basis === "tiered" ? tiersFromFee(fee.amount, fee.tiers) : null } : undefined,
        feeCents, confirmNeedsPay: fee.has ? fee.confirmNeedsPay !== false : undefined, partnerPay: fee.has && dblUnits.length ? fee.doublesCover : undefined, paymentMethods: fee.has ? chosenMethods : [], partnerMode: pms.length && pms.every((p) => p === pms[0]) ? pms[0] : null, entrants, confirmEntrants: autoEnter,
        waGroup: wa.use === null ? undefined : waUrl ? { url: waUrl, include: wa.include, name: a.name || "Tournament" } : null,
        drawChannels: msg.channels.filter(chAvail),
        drawNotify: a.drawNotify === "auto" ? "auto" : a.drawNotify === true,
        ladderAffects: a.ladderAffects, avoidBackToBack: a.scheduling?.avoidBackToBack ?? true, eventLevel: (a.scope === "zone" ? "regional" : a.scope) ?? undefined, allowExternalEntries: a.allowExternalEntries,
        // A Zone event is owned by the zone the organiser picked, so its invitations and
        // entry rules cover every district under it — not just the body that created it.
        ownerOrgId: a.scope === "zone" ? (a.zoneId ?? ownZone?.id ?? null) : ownOrgId ?? null,
        resultNotify: am.on && am.channels.length ? { scope: am.scope, channels: am.channels.filter((c) => chAvail(c as Channel)) } : { scope: "never", channels: [] },
        categoryTypes: units.map((u) => { const t = String(u.categoryType ?? "open").toLowerCase(); return t === "men" ? "mens" : (["mens", "ladies", "mixed", "open"].includes(t) ? t : "open"); }),
        divisions: units.map((u) => { const sc = scoringFor(u.key); return { leagueIds: eligOf(u.key).mode === "leagues" ? eligOf(u.key).leagueIds : [], gender: u.categoryType, label: `${u.key.split("::").join(" › ")} · ${u.disc ? PLAY_LABEL[u.disc] : "Singles or Doubles?"}` /* unit identity — downstream matches on it; display names resolve via categoryLabels */, matchType: u.disc === "doubles" ? "doubles" as const : "singles" as const, serving: a.serving === undefined ? undefined : u.disc === "doubles" ? a.serving[u.key] ?? null : null, feeCents: fee.has ? Math.round((Number(feeFor(u.key)) || 0) * 100) : null, scoring: sc ? { mode: sc.mode, pointsPerGame: sc.pointsPerGame, bestOf: sc.bestOf, playAllGames: sc.playAllGames ?? false, winCondition: sc.winCondition, playoffPointsPerGame: sc.playoffPointsPerGame ?? null, playoffMatchFormat: sc.playoffMatchFormat ?? null, slotMinutes: sc.mode === "time_capped_points" ? slotMinutes(sc) || null : null, breakMinutes: sc.mode === "time_capped_points" && Number(sc.timeCapPlay) > 0 ? Math.max(0, Number(sc.timeCapBreak) || 0) : null } : null }; }),
      });
      const prev = loadHandover(clubId, tid);
      saveHandover({
        tournamentId: tid, clubId, name: a.name || "Tournament", kind: isChamps ? "period" : "once_off",
        mode: notifyOnly ? "inform" : "invite", feeDue: !!fee.has, channels: msg.channels.filter(chAvail), messageTemplate: msgBody,
        entrantMessages, invitePreview: preview, deferred, waGroup: waUrl ? { url: waUrl, include: wa.include } : null,
        expected: units.map((u) => ({ label: u.label, expected: isChamps ? Number(a.unitEntries?.[u.key]) || null : null, doubles: u.disc === "doubles" })),
        stage: prev?.stage ?? "invite", completed: prev?.completed ?? ["planning"], informedAt: prev?.informedAt ?? null,
        createdAt: prev?.createdAt ?? new Date().toISOString(),
      });
      // Persist synchronously: the builder unmounts on handover, so the save effect may never run.
      const nextA = { ...a, createdTournamentId: tid, ...(selfEntry ? { autoEnterPicks: autoEnter } : {}) };
      localStorage.setItem(tournamentKey(tid), JSON.stringify(nextA));
      if (!tournamentId) { clearDraft(clubId); setKey(tournamentKey(tid)); }
      setA(nextA);
      const currentLifecycle = await loadLifecycle(tid);
      if (a.createdTournamentId && setupChangedElsewhere(currentLifecycle?.answers, serverBaselineRef.current)) throw new Error(STALE_SETUP_MESSAGE);
      await saveLifecycle(tid, { ...(currentLifecycle ?? { stage: "invite", completed: ["planning"] }), answers: JSON.parse(JSON.stringify(nextA)), format_plan: drawPlanOf(nextA as any), ...(partnerPayAnswer === undefined ? {} : { partner_pay: partnerPayAnswer }) });
      serverBaselineRef.current = canonicalJson(nextA);
      if (a.createdTournamentId) { await updateTournamentFixtures(tid, drawPlanOf(nextA as any)); setSavedAnswersJson(JSON.stringify(nextA)); }
      if (!stay) onCompleted?.(tid);
    } catch (e: any) {
      setCompleteErr(e?.message || "Something went wrong — nothing was changed.");
    } finally { setCompleting(false); }
  };
  const deferredByStage = LIFECYCLE.map((l) => ({ l, items: deferred.filter((d) => d.neededAt === l.key) })).filter((x) => x.items.length);
  const mustNow = deferred.filter((d) => d.neededAt === "invite");
  const canWait = deferred.filter((d) => d.neededAt !== "invite");
  const handoverPanel = (where: "top" | "bottom") => (
    <div className={cn("rounded-lg border p-3 text-sm", setupComplete ? "border-primary/50 bg-primary/10" : "border-destructive/50 bg-destructive/10")} data-testid={`handover-${where}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold">{!setupComplete ? "Setup not finished yet" : mustNow.length ? "Almost ready" : "Tournament setup complete"}</div>
          <div className="text-xs text-muted-foreground">{setupComplete
            ? `${a.createdTournamentId ? "Already created — saving updates the same tournament." : "Next: "}${notifyOnly ? "inform your selected players" : "invite players"}.${deferred.length ? ` ${deferred.length} "Decide later" item${deferred.length === 1 ? "" : "s"} will be asked for when needed.` : ""}`
            : `Finish: ${steps.slice(0, -1).filter((k) => !okFor[k]).map((k) => STEP_LABEL[k]).join(", ")}`}</div>
        </div>
        {conflicts.length > 0 && <div className="w-full"><ConflictPanel conflicts={conflicts} onResolve={(c, pick) => setA(resolveConflict(a, c, pick) as StepAnswers)} /></div>}
        <div className="flex gap-2">{where === "top" && <SaveAsTemplateButton clubId={clubId} answers={a} />}<Button size="sm" disabled={!setupComplete || completing} onClick={() => completeSetup()}>{completing ? "Saving…" : a.createdTournamentId ? "Save setup & return to management" : "Complete setup & continue"}<ChevronRight className="ml-1 h-4 w-4" /></Button></div>
      </div>
      {where === "top" && deferred.length > 0 && (
        <div className="mt-2 grid gap-2 text-xs md:grid-cols-2">
          <div className={cn("rounded border p-2", mustNow.length ? "border-destructive/50" : "border-border")}>
            <div className="font-medium">Must be decided before players are contacted ({mustNow.length})</div>
            {mustNow.length ? <ul className="list-disc pl-4">{mustNow.map((d) => <li key={d.id}>{d.label}</li>)}</ul> : <div className="text-muted-foreground">Nothing — ready for the first step.</div>}
            {mustNow.length > 0 && <div className="text-muted-foreground">You can still complete setup; Tournament Management will ask for these first.</div>}
          </div>
          <div className="rounded border border-border p-2">
            <div className="font-medium">Can stay "Decide later" for now ({canWait.length})</div>
            {deferredByStage.filter((x) => x.l.key !== "invite").map(({ l, items }) => <div key={l.key}><span className="text-muted-foreground">Needed at {l.label}:</span> {items.map((d) => d.label).join(" · ")}</div>)}
            {!canWait.length && <div className="text-muted-foreground">Nothing deferred.</div>}
          </div>
        </div>
      )}
      {completeErr && <p className="mt-2 text-xs text-destructive">{completeErr}</p>}
    </div>
  );

  const pickedLockedCount = pickIds.filter((id) => (a.lockedIds ?? []).includes(id)).length;
  const playerLockStatus = <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground" role="status">{pickedLockedCount} of {pickIds.length} players locked</span>;
  const playerLockButtons = <span className="flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={pickedLockedCount === pickIds.length} title="Lock all picked players in their current ladder-refresh positions" onClick={() => { setA({ ...a, lockedIds: [...new Set([...(a.lockedIds ?? []), ...pickIds])] }); toast.success("All picked players locked."); }}><Lock className="h-3.5 w-3.5" />Lock all</Button>
    <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={pickedLockedCount === 0} title="Unlock all players" onClick={() => { setA({ ...a, lockedIds: [] }); toast.success("All players unlocked."); }}><LockOpen className="h-3.5 w-3.5" />Unlock all</Button>
  </span>;
  const playerLockControls = <div className="flex flex-wrap items-center gap-2">{playerLockStatus}{playerLockButtons}</div>;

  const dayPlanNotice = managedCourts
    ? <div className="space-y-2 rounded border border-primary/50 bg-primary/5 p-2 text-xs"><p>Tournament dates are saved here for invitations. Courts and playing times are set in <b>Manage Tournament → Dates, courts &amp; times</b>.</p>{a.createdTournamentId && onCompleted && <Button size="sm" variant="outline" onClick={() => { const tid = a.createdTournamentId; if (!tid) return; if (JSON.stringify(a) !== savedAnswersJson && !window.confirm("Open management? Unsaved setup changes have not been applied to the tournament. Save setup first if you want to apply them.")) return; onCompleted(tid); }}>Manage Tournament</Button>}</div>
    : null;

  return (
    <div className={`tournament-admin tournament-setup grid items-start gap-5 ${rowStructure || cardStructure ? "tournament-setup-row-pilot" : "xl:grid-cols-[minmax(0,1fr)_300px]"}`}>
      <div className="min-w-0 space-y-5">
        {!tournamentId && <TemplateReviewBanner clubId={clubId} />}
        {/* progress */}
        <TournamentSetupNavigator current={step} reached={reached} onSelect={(i) => { if (!rowStructureDirty) setStep(i); }} steps={steps.map((s) => ({
          key: s,
          label: s === "Playoffs" && noPlayoffsPlanned ? "No play-off" : rowStructure && s === "Categories" ? "Tournament structure" : s === "Pick" && pairMode ? "Select & pair players" : s === "Messaging" && notifyOnly ? "Entry notification" : STEP_LABEL[s],
          disabled: s === "Playoffs" && noPlayoffsPlanned,
          validated: okFor[s] && !["Guide", "Playoffs", "Split", "Summary"].includes(s),
        }))} />

        <Card className="tournament-setup-panel"><CardContent className="tournament-setup-content min-w-0 space-y-5 p-4 sm:p-6">
          {cur === "Type" && (
            <>
              <Q t="What type of tournament is this?" h="Pick the one that sounds most like your event." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice active={a.kind === "once_off"} onClick={() => setA({ ...a, kind: "once_off" })} title="Once-off / weekend tournament" desc="Played over one day or a few days in a row." />
                <Choice active={a.kind === "period"} onClick={() => setA({ ...a, kind: "period" })} title="Over a period / Club Champs" desc="Games spread over weeks, e.g. club championships." />
              </div>
              {a.kind === "period" && (
                <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
                  Club Championships: categories progress on their own, rounds can be "play by a date" or scheduled sessions. Everything stays a plan until the Final Format Review after registrations close.
                </div>
              )}
            </>
          )}

          {cur === "Entries" && (
            <>
              <Q t="How many entries do you expect?" h="A rough guess is fine — you can change it later." />
              <div className="max-w-[200px] space-y-1">
                <Label htmlFor="sbs-entries">About how many players or pairs?</Label>
                <Input id="sbs-entries" type="number" min={1} inputMode="numeric" value={a.entries} onChange={(e) => setA({ ...a, entries: e.target.value })} placeholder="e.g. 32" />
              </div>
            </>
          )}

          {cur === "What" && (
            <>
              <Q t="What will be played?" h="Just the basic fact for now — we won't ask how it fits together yet." />
              <div className="grid gap-3 sm:grid-cols-3">
                {(["singles", "doubles", "both"] as const).map((p) => (
                  <Choice key={p} active={a.playType === p} onClick={() => setPlayType(p)} title={PLAY_LABEL[p]} desc={p === "both" ? "Singles and doubles at the same event." : p === "singles" ? "One player per side." : "Two players per side."} />
                ))}
              </div>
            </>
          )}

          {cur === "Match" && (
            <>
              <Q t="How will matches be played?" h="This applies to every category unless you choose an exception after setting up your categories." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice active={scoring?.mode === "standard"} onClick={() => setScoring({ mode: "standard" })} title="Standard play" desc="Games to a set score, with a best-of match." />
                <Choice active={scoring?.mode === "time_capped_points"} onClick={() => setScoring({ mode: "time_capped_points" })} title="Time-capped / Bells format" desc="Matches run for a set number of minutes." />
              </div>
              {scoring && <ScoringFields value={scoring} onChange={setScoring} />}
            </>
          )}

          {cur === "Categories" && rowStructure && <StructureRowsEditor answers={a} onSave={setA} onDirtyChange={setRowStructureDirty} visualEnabled={visualStructurePilot(clubId, true, window.location.hostname)} junior={isJuniorBody} />}
          {cur === "Categories" && !rowStructure && (
            <>
              <Q t="What categories will you have? (subcategories will be next)" h="Give each category any name you like, for example Men's, Ladies, Open or Men's A." />
              <div className="space-y-2">
                {a.categories.map((c, i) => (
                  <div key={i} className="flex flex-wrap gap-2">
                    <Input aria-label={`Category ${i + 1}`} value={c} placeholder={`Category ${i + 1}`} onChange={(e) => {
                      const oldKey = c.trim(), newKey = e.target.value.trim();
                      const types = { ...(a.categoryTypes ?? {}) };
                      const t = types[oldKey] ?? types[c];
                      if (t && newKey && !types[newKey]) types[newKey] = t;
                      setA({ ...a, categories: a.categories.map((x, j) => (j === i ? e.target.value : x)), categoryTypes: types });
                    }} />
                    <select aria-label={`Category ${i + 1} type`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={a.categoryTypes?.[c.trim()] ?? a.categoryTypes?.[c] ?? ""} onChange={(e) => setA({ ...a, categoryTypes: { ...a.categoryTypes, [c.trim()]: e.target.value as CompetitionCategory } })}><option value="">Category type required</option>{COMPETITION_CATEGORIES.map((type) => <option key={type} value={type}>{CATEGORY_LABELS[type]}</option>)}</select>
                    <Button variant="ghost" size="icon" aria-label="Remove category" disabled={a.categories.length === 1} onClick={() => setA({ ...a, categories: a.categories.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setA({ ...a, categories: [...a.categories, ""] })}><Plus className="mr-1 h-4 w-4" />Add category</Button>
              </div>
            </>
          )}

          {cardStructure && cur === "Structure" && !serverReady && <p className="text-xs text-muted-foreground" role="status">Loading the saved tournament structure…</p>}
          {cardStructure && cur === "Structure" && serverReady && <CardStructureEditor key={`structure-${tournamentId ?? "new"}`} clubId={clubId} answers={a} junior={isJuniorBody} onSave={(next) => { void saveStructure(next); }} onDirtyChange={setRowStructureDirty} />}
          {cardStructure && cur === "StructureReview" && <CardStructureReview answers={a} onSave={setA} onDirtyChange={setRowStructureDirty} dirty={rowStructureDirty} onEdit={() => go("Structure")} />}
          {isStruct && <>
            <Q t="Tournament structure" h="One place for categories, subcategories/pools and every stage each category will play. Match scoring lives in Match format." />
            <StructureOverview answers={a} units={units.map((u) => ({ key: u.key, label: u.label }))} editing={structEditing}
              entrants={Object.fromEntries(units.map((u) => { let n = pickIds.filter((id) => placesFor(id).includes(u.key)).length; if (!n) n = Number(a.unitEntries?.[u.key]) || 0; return [u.key, u.disc === "doubles" ? Math.floor(n / 2) : n]; }))}
              onEdit={(k) => { setStructEditing(k); document.getElementById("structure-stage-planner")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />
            <StructSection title="Entries & recommendations">{null}</StructSection>
          </>}
          {(cur === "Guide" || isStruct) && (<>
            <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3" data-testid="tournament-default-format">
              <div className="text-sm font-semibold">Tournament format (applies to every category)</div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tournament default format">
                {(["swiss", "pools", "knockout"] as CompKind[]).map((k) => <Button key={k} type="button" size="sm" role="radio" aria-checked={format.kind === k} variant={format.kind === k ? "default" : "outline"} onClick={() => setFormat({ kind: k })}>{COMP_LABEL[k]}</Button>)}
              </div>
              {format.kind === "swiss" && <label className="flex items-center gap-2 text-xs">Rounds <Input type="number" min={1} className="h-8 w-20" aria-label="Default Swiss rounds" value={format.swissRounds ?? ""} onChange={(e) => setFormat({ swissRounds: e.target.value })} /></label>}
              <p className="text-xs text-muted-foreground">Every category uses this unless you choose a different format for it below. The recommendations are advice only — nothing changes unless you click "Use recommendation".</p>
              {cats.length > 1 && unsetCategories(a, cats).length > 0 && <p className="text-xs font-medium text-destructive">No format chosen yet for: {unsetCategories(a, cats).join(", ")}. Pick a tournament format above.</p>}
            </div>
            <StructureGuidePanel cats={cats} guide={guide} onChange={setGuide} isChamps={isChamps} unitOf={catUnitWord} currentOf={catCurrent}
              sourceOf={(c) => cats.length > 1 ? formatSource(a, c) : undefined} onReset={(c) => { const ap = { ...(guide.applied ?? {}) }; delete ap[c]; setA({ ...resetCategoryFormat(a, c), guide: { ...guide, applied: ap } }); }} onUse={(c, o) => applyStructure(c, o)} onOther={() => go("Format")} entryCounts={guideCounts} subcats={a.subcats}
              estimateOf={(k) => a.unitEntries?.[k] ?? (k.includes("::") ? "" : guide.expected?.[k] ?? "")} onEstimate={setUnitEstimate} categoryEstimateOf={catEstimate}
              conflicts={estimateConflicts(a, cats)} onResolve={(c, pick) => { const cf = estimateConflicts(a, cats).find((x) => x.cat === c); if (cf) setA(resolveEstimate(a, cf, pick)); }} countState={guideCountState} actualOf={catActual}
              review={initialStep === "Guide" && tournamentId ? { onDone: () => go("Summary") } : undefined} />
          </>)}

          {isStruct && <StructSection title="Subcategories & pools">{null}</StructSection>}
          {(cur === "Subcategories" || isStruct) && (
            <>
              <Q t="Do any categories need subcategories?" h="Optional — e.g. Men's could be split into Group A, Group B, Group C. Ladies can stay as one group." />
              {cats.some((c) => guide.applied?.[c] === "pools") && <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">From the structure guide: {cats.filter((c) => guide.applied?.[c] === "pools").join(", ")} will use round-robin pools. Pools are made automatically inside a category from real entries — add subcategories only if you want separate strength groups (e.g. A/B), each with its own winner.</p>}
              {a.playType === "both" && <p className="text-xs text-muted-foreground">You chose Singles and Doubles — pick one for each category, or for each subcategory if it's split. Singles and doubles entries are always kept apart.</p>}
              <div className="space-y-3">
                {cats.map((cat) => {
                  const subs = a.subcats[cat];
                  const has = subs !== undefined;
                  return (
                    <div key={cat} className="space-y-2 rounded-lg border border-border p-3">
                      <div className="text-sm font-semibold">{cat}</div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" aria-pressed={!has} onClick={() => setSubcats(cat, null)}
                          className={cn("rounded-full border px-3 py-1 text-xs", !has ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>
                          No subcategories
                        </button>
                        <button type="button" aria-pressed={has} onClick={() => setSubcats(cat, has ? subs : ["A", "B"])}
                          className={cn("rounded-full border px-3 py-1 text-xs", has ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>
                          Add subcategories
                        </button>
                      </div>
                      {a.playType === "both" && !has && <DiscPick value={a.disc[cat]} onChange={(d) => setDisc(cat, d)} />}
                      {a.playType !== "both" && a.playType && <div className="text-xs text-muted-foreground">{has ? "All groups play" : "Plays"} {PLAY_LABEL[a.playType]} (from "What will be played")</div>}
                      {has && (
                        <div className="space-y-2">
                          {subs.map((s, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-2">
                              <Input aria-label={`${cat} subcategory ${i + 1}`} value={s} placeholder={`e.g. Group ${String.fromCharCode(65 + i)}`}
                                className="max-w-[220px]" onChange={(e) => setSubcats(cat, subs.map((x, j) => (j === i ? e.target.value : x)))} />
                              {a.playType === "both" && s.trim() && <DiscPick value={a.disc[`${cat}::${s.trim()}`]} onChange={(d) => setDisc(`${cat}::${s.trim()}`, d)} />}
                              <Button variant="ghost" size="icon" aria-label="Remove subcategory" disabled={subs.length === 1}
                                onClick={() => setSubcats(cat, subs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                            </div>
                          ))}
                          <Button variant="outline" size="sm" onClick={() => setSubcats(cat, [...subs, ""])}><Plus className="mr-1 h-4 w-4" />Add another</Button>
                        </div>
                      )}
                      {!has && units.filter((u) => u.key === cat).map((u) => <div key={u.key} className="border-t border-border pt-2">{poolControl(u)}</div>)}
                      {has && units.filter((u) => u.key.startsWith(`${cat}::`)).map((u) => <div key={u.key} className="border-t border-border pt-2"><div className="mb-1 text-xs font-medium">{u.base}</div>{poolControl(u)}</div>)}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {(cur === "Overrides" || (structureStep && cur === "Match" && units.length > 1)) && (
            <>
              <Q t="Does any group need a different match format?" h="The tournament match format already applies to every group. Only change the groups that need an exception." />
              <p className="text-sm">For all groups: <span className="font-medium">{scoring ? scoringText(scoring) : "Not chosen"}</span></p>
              <div className="space-y-3">
                {cats.flatMap((cat) => [cat, ...((a.subcats[cat] ?? []).map((s) => s.trim()).filter(Boolean).map((s) => `${cat}::${s}`))]).map((key) => {
                  const override = a.scoringOverrides?.[key];
                  return <div key={key} className="space-y-3 border-t pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-medium">{key.replace("::", " › ")}</div>
                      <Button type="button" size="sm" variant="outline" onClick={() => setScoringOverride(key, override ? null : {})}>
                        {override ? "Use tournament format" : "Change this group's format"}
                      </Button>
                    </div>
                    {override ? <ScoringFields value={override} onChange={(patch) => setScoringOverride(key, patch)} showMode /> : <p className="text-xs text-muted-foreground">Uses {scoringFor(key) ? scoringText(scoringFor(key) as MatchScoring) : "tournament format"}</p>}
                  </div>;
                })}
              </div>
            </>
          )}

          {cur === "Players" && (
            <>
              <Q t="How will players be added?" h="This decides what we ask next." />
              <div className="grid gap-3 sm:grid-cols-3">
                <Choice active={a.source === "select"} onClick={() => setA({ ...a, source: "select" })} title={SOURCE_LABEL.select} desc="You already know who is playing. You'll pick them from your members." />
                <Choice active={a.source === "self"} onClick={() => setA({ ...a, source: "self" })} title={SOURCE_LABEL.self} desc="Eligible members enter on their own. The field is only known once entries close." />
                <Choice active={a.source === "both"} onClick={() => setA({ ...a, source: "both" })} title="Both" desc="Pick some players now and let other eligible members enter too." />
              </div>
            </>
          )}

          {cur === "Eligibility" && (
            <>
              <Q t="Who may enter each category?" h="Keep it simple — you can change this later." />
              <div className="space-y-3">
                {pickUnits.map((u) => {
                  const e = eligOf(u.key);
                  return (
                    <div key={u.key} className="space-y-2 rounded-lg border border-border p-3">
                      <div className="text-sm font-semibold">{u.label}</div>
                      <div className="flex flex-wrap gap-2">
                        {(["everyone", "leagues", "manual"] as const).map((m) => {
                          // All three options can be combined: Everyone (alsoEveryone), leagues + Players I pick (alsoPick).
                          const on = e.mode === m || (m === "manual" && e.mode === "leagues" && !!e.alsoPick) || (m === "everyone" && e.mode !== "everyone" && !!e.alsoEveryone);
                           const click = () => {
                            if (m === "leagues" && e.mode === "leagues") setElig(u.key, withoutLeagueChoice(e));
                            else if (m === "everyone" && e.mode !== "everyone") setElig(u.key, { alsoEveryone: !e.alsoEveryone });
                            else if (m === "manual" && e.mode === "leagues") setElig(u.key, { alsoPick: !e.alsoPick });
                            else if (m === "leagues" && e.mode === "manual") setElig(u.key, { mode: "leagues", alsoPick: true });
                            else if (e.mode === "everyone" && m !== "everyone") setElig(u.key, { mode: m, alsoEveryone: true, alsoPick: m === "leagues" ? e.alsoPick : false });
                            else setElig(u.key, { mode: m, alsoPick: false, alsoEveryone: false });
                          };
                          return <Button key={m} type="button" variant="outline" aria-pressed={on} onClick={click} className={cn("h-auto rounded-full px-2.5 py-1 text-xs", on ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground" : "border-border text-muted-foreground")}>
                            {m === "everyone" ? "Everyone" : m === "leagues" ? "Specific league(s)" : "Players I pick"}
                          </Button>;
                        })}
                      </div>
                       {e.mode !== "everyone" && e.alsoEveryone && <p className="text-xs text-muted-foreground">Everyone may enter. Members of the chosen leagues are placed in their group automatically, and you can add or move any player yourself on Pick players.</p>}
                       {e.mode === "leagues" && e.alsoPick && !e.alsoEveryone && <p className="text-xs text-muted-foreground">Members of the chosen leagues may enter, and you can also add any other player yourself on Pick players.</p>}
                      {e.mode === "leagues" && (leagues.length === 0
                        ? <p className="text-xs text-muted-foreground">Your club has no leagues set up yet. Choose another option.</p>
                        : <div className="flex flex-wrap gap-1.5">{leagues.map((l) => {
                            const on = e.leagueIds.includes(l.id);
                            return <button key={l.id} type="button" aria-pressed={on} onClick={() => setElig(u.key, { leagueIds: on ? e.leagueIds.filter((x) => x !== l.id) : [...e.leagueIds, l.id] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>{l.name}</button>;
                          })}</div>)}
                      {e.mode === "leagues" && (
                        <div className="flex items-center gap-2 border-t border-border pt-2">
                          <Switch id={`admin-override-${u.key}`} aria-label={`Admin can override for ${u.label}`} checked={adminCanOverride(e)} onCheckedChange={(adminOverride) => setElig(u.key, { adminOverride })} />
                          <Label htmlFor={`admin-override-${u.key}`} className="text-xs">Admin can override</Label>
                        </div>
                      )}
                      {e.mode === "everyone" && selfEntry && (
                        <div className="space-y-1">
                          <div className="text-xs text-muted-foreground">Players who may enter:</div>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" aria-pressed={e.placement === "auto"} onClick={() => setElig(u.key, { placement: "auto" })} className={cn("rounded-full border px-2.5 py-1 text-xs", e.placement === "auto" ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>Are put in here automatically</button>
                            <button type="button" aria-pressed={e.placement === "choose"} onClick={() => setElig(u.key, { placement: "choose" })} className={cn("rounded-full border px-2.5 py-1 text-xs", e.placement === "choose" ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>Choose this when they enter</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="sbs-include-visitors" className="text-sm font-medium">Include visitors</Label>
                  <p className="text-xs text-muted-foreground">
                    Visitors on the club's visitor list — visitor members added in Club Admin and visitors who signed in — may be picked and invited, just like members. Off = members only.
                  </p>
                </div>
                <Switch id="sbs-include-visitors" checked={!!a.includeVisitors} onCheckedChange={(v) => setA({ ...a, includeVisitors: v })} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="sbs-allow-external" className="text-sm font-medium">Allow players to enter a partner from outside</Label>
                  <p className="text-xs text-muted-foreground">
                    A player may enter and pay for a doubles partner who isn't on the invite list (from an eligible club, or a guest). You can remove such pairs. Off = invited players only.
                  </p>
                </div>
                <Switch id="sbs-allow-external" checked={!!a.allowExternalEntries} onCheckedChange={(v) => setA({ ...a, allowExternalEntries: v })} />
              </div>
            </>
          )}

          {cur === "Pick" && (
            <>
              <AlertDialog open={!!removeAsk} onOpenChange={(o) => { if (!o) setRemoveAsk(null); }}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove {removeAsk ? memberName(removeAsk.id) : ""}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This player already has {removeAsk?.unplayed} unplayed game{removeAsk?.unplayed === 1 ? "" : "s"} in the current draw. Removing them from the list does not change those games — you will need to cancel the draw and redraw before the draw matches the player list.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep player</AlertDialogCancel>
                    <AlertDialogAction onClick={() => { if (removeAsk) doRemove(removeAsk.id); setRemoveAsk(null); }}>Remove (redraw needed)</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              {a.createdTournamentId && (
                <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs", playersUnsaved ? "border-destructive/50 bg-destructive/10" : "border-border")} data-testid="players-save-bar">
                  <span className="font-medium">{playersUnsaved ? "Unsaved changes to the player list" : "Player list saved"}</span>
                  <Button size="sm" disabled={!playersUnsaved || savingPlayers} onClick={() => void savePlayers()}>{savingPlayers ? "Saving…" : "Save players"}</Button>
                </div>
              )}
              <Q t={pairMode ? "Select & pair your players" : !showPick ? "Allocate your players" : "Pick / allocate your players"} h={isJuniorBody ? "Tap a junior player to add them, then choose where each one plays." : pairMode ? "Tap a member to add them and choose where they play. In doubles groups where you assign partners, pair them up right here." : "Tap a member to add them, then choose where each one plays."} />
              {knownField && <div className="rounded-lg border border-primary/40 bg-primary/10 p-2 text-xs">You've picked {pickIds.length} player{pickIds.length === 1 ? "" : "s"}{pairMode ? ` (${entryCount} entr${entryCount === 1 ? "y" : "ies"} — each pair counts as one)` : ""}. Because the field is known, SquashHub will plan with this exact number instead of your estimate.</div>}
              {!showPick && <div className="text-xs text-muted-foreground">Players enter themselves. Everyone who has entered appears here, so you can allocate them to categories and set the seeding.</div>}
              {a.source === "both" && <div className="text-xs text-muted-foreground">Other eligible {isJuniorBody ? "junior players" : "members"} can still enter themselves, so the total stays provisional until entries close.</div>}
              {units.some((u) => u.disc === "doubles" && !adminPairKeys.has(u.key)) && <div className="text-xs text-muted-foreground">{pairMode ? "In doubles groups where players choose their own partner, picked players are paired by the players themselves." : "Doubles groups take players who will be paired up — partners are matched later."} A player placed in a Singles group is not counted as a doubles entry.</div>}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2.5 py-1.5 font-medium hover:bg-muted">
                  <UserPlus className="h-3.5 w-3.5" /> Import players from file (CSV)
                  <input type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importEntries(f); e.target.value = ""; }} />
                </label>
                <span className="text-muted-foreground">Matches {isJuniorBody ? "junior players" : "club members"} by name, email and cell. Nothing is sent.</span>
              </div>
              {importReport && <div className="rounded-lg border border-border p-2 text-xs" aria-label="Import result">
                <div className="font-medium">Imported {importReport.added} new player{importReport.added === 1 ? "" : "s"}{importReport.problems.length ? ` · ${importReport.problems.length} need attention` : ""}</div>
                {importReport.problems.length > 0 && <ul className="mt-1 list-disc pl-4 text-muted-foreground">{importReport.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
              </div>}
              <Input placeholder={isJuniorBody ? "Search junior players" : "Search members"} value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} />
              {(() => {
                // Organiser may add ANY member; those outside every event's scope are listed after, flagged.
                const q = memberSearch.trim().toLowerCase();
                const rows = memberPool.filter((m) => !(m.id in a.picks) && m.name.toLowerCase().includes(q)).map((m) => ({ m, ok: units.some((u) => fits(m.id, u.key)) }));
                rows.sort((x, y) => Number(y.ok) - Number(x.ok));
                const nOk = rows.filter((r) => r.ok).length;
                return <>
                  <div className="text-xs text-muted-foreground">{nOk} eligible · {rows.length - nOk} outside the chosen leagues (you can still add them){q ? " — matching your search" : ""}</div>
                  <div className="max-h-72 space-y-1 overflow-auto rounded-lg border border-border p-2">
                    {rows.map(({ m, ok }) => (
                      <button key={m.id} type="button" className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs hover:bg-muted"
                        onClick={() => { const k = ok ? autoPlace(m.id) : null; setA({ ...a, picks: { ...a.picks, [m.id]: k ? [k] : [] }, removedPicks: unmarkRemoved(a.removedPicks, m.id) }); }}>
                        <span>{m.name}{visitorIdSet.has(m.id) && <span className="ml-1 text-muted-foreground">· Visitor</span>}{!ok && <span className="ml-1 text-muted-foreground">· outside chosen leagues</span>}</span><Plus className="h-3 w-3" />
                      </button>
                    ))}
                    {memberPool.length === 0 && <div className="text-xs text-muted-foreground">No active members found.</div>}
                  </div>
                </>; })()}
              {pickIds.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2"><Label>Picked: {counts.uniquePlayers} unique player{counts.uniquePlayers === 1 ? "" : "s"} · {counts.totalEntries} total entr{counts.totalEntries === 1 ? "y" : "ies"}</Label>{playerLockStatus}</div>
                    {(units.some((u) => eligOf(u.key).mode === "leagues") && pickIds.length > 0 || Object.keys(a.seedOrder ?? {}).length > 0) && <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[11px] font-medium text-muted-foreground">Placement</span>
                      {units.some((u) => eligOf(u.key).mode === "leagues") && pickIds.some((id) => placesFor(id).length === 0) && (
                        <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => { const n = { ...a.picks }; pickIds.forEach((id) => { if (placesFor(id).length === 0) { const k = autoPlace(id); n[id] = k ? [k] : []; } }); setA({ ...a, picks: n }); }}>Place by league</Button>)}
                      {units.some((u) => eligOf(u.key).mode === "leagues") && pickIds.length > 0 && (
                      <Button size="sm" variant="outline" className="whitespace-nowrap" title="Use after changing which leagues feed each category" onClick={() => {
                        if (!window.confirm("Re-place every picked player by their current league? Only placements explained by the player's own league are updated; manually added categories (e.g. a lady also entering a men's category) stay ticked.")) return;
                        const leagueKeys = new Set(units.filter((u) => eligOf(u.key).mode === "leagues").map((u) => u.key));
                        const n = { ...a.picks }; let moved = 0;
                        pickIds.forEach((id) => {
                          const cur = placesFor(id); const k = autoPlace(id);
                          const mine = new Set(leaguesByMember.get(id) ?? []);
                          // A tick is only re-placed when the player's own league actually feeds that
                          // category; manually added cross-category entries (e.g. a lady in a men's
                          // category while registered in a ladies league) are never league-explained
                          // and always stay.
                          const explained = (x: string) => (eligOf(x).leagueIds ?? []).some((lid) => mine.has(lid));
                          const kept = cur.filter((x) => !leagueKeys.has(x) || !explained(x));
                          const next = k ? [...kept, k] : [...kept, ...cur.filter((x) => leagueKeys.has(x) && explained(x))];
                          const dedup = [...new Set(next)];
                          if (dedup.join("|") !== cur.join("|")) moved++;
                          n[id] = dedup;
                        });
                        setA({ ...a, picks: n }); toast.success(`${moved} player${moved === 1 ? "" : "s"} re-placed by league.`);
                      }}>Re-place all by league</Button>)}
                     {Object.keys(a.seedOrder ?? {}).length > 0 && <Button size="sm" variant="outline" className="whitespace-nowrap" title="Re-sort every column by the current club ladder. Locked players keep their exact spot." onClick={() => {
                      const locked = new Set(a.lockedIds ?? []);
                      if (!window.confirm(locked.size > 0 ? `Refresh seeding by the current ladder? ${locked.size} locked player${locked.size === 1 ? "" : "s"} keep their exact spot; everyone else is re-sorted. Players stay in their categories.` : "Refresh seeding by the current ladder? Your manual order in every column is cleared. Players stay in their categories.")) return;
                      if (locked.size === 0) { setA({ ...a, seedOrder: {} }); toast.success("Seeding refreshed by the current ladder."); return; }
                      const ladderOf2 = (id: string) => members.find((m) => m.id === id)?.ladder ?? 1e9;
                      const next: Record<string, string[]> = {};
                      units.forEach((u) => {
                        const saved = a.seedOrder?.[u.key] ?? []; const r = (id: string) => { const i = saved.indexOf(id); return i < 0 ? 1e9 : i; };
                        const bySeed = seedFor(u.key) === "ladder" || seedFor(u.key) === "ranking";
                        const list = pickIds.filter((id) => placesFor(id).includes(u.key)).sort((x, y) => (r(x) - r(y)) || (bySeed ? ladderOf2(x) - ladderOf2(y) : 0) || memberName(x).localeCompare(memberName(y)));
                        const free = list.filter((id) => !locked.has(id)).sort((x, y) => (bySeed ? ladderOf2(x) - ladderOf2(y) : 0) || memberName(x).localeCompare(memberName(y)));
                        let f = 0; next[u.key] = list.map((id) => (locked.has(id) ? id : free[f++]));
                      });
                      setA({ ...a, seedOrder: next }); toast.success("Seeding refreshed by the current ladder — locked players kept their spots.");
                    }}>Refresh by ladder</Button>}
                      </span>}
                    <span className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">Locks</span>
                      {playerLockButtons}
                    </span>
                    <span className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">View</span>
                      <Button size="sm" variant="outline" className="whitespace-nowrap" title="Use the whole screen for the category columns" onClick={() => setBoardFull(true)}><Maximize2 className="mr-1 h-3.5 w-3.5" />Expand</Button>
                    </span>
                  {stalePickCount > 0 && <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs"><span>{stalePickCount} player{stalePickCount === 1 ? " has" : "s have"} ticks for events that were renamed or removed (ignored).</span><Button size="sm" variant="ghost" onClick={clearStalePicks}>Clear old ticks</Button></div>}
                  <div className="text-xs text-muted-foreground">{"Drag names between columns, or use → to move and + to add on each name. Order within a column is the seeding — drag or use ▲▼ to change it. Names in italic are picked by you and have not entered yet."}</div>
                  {(() => {
                    const q = memberSearch.trim().toLowerCase();
                    const ladderOf = (id: string) => members.find((m) => m.id === id)?.ladder ?? 1e9;
                    const orderFor = (k: string) => {
                      const saved = a.seedOrder?.[k] ?? []; const r = (id: string) => { const i = saved.indexOf(id); return i < 0 ? 1e9 : i; };
                      const method = seedFor(k);
                      const seedRank = (id: string) => method === "ranking" ? -(members.find((m) => m.id === id)?.points ?? 0) : method === "ladder" ? ladderOf(id) : 0;
                      return pickIds.filter((id) => placesFor(id).includes(k)).sort((x, y) => (r(x) - r(y)) || seedRank(x) - seedRank(y) || memberName(x).localeCompare(memberName(y)));
                    };
                    const withOrder = (picks: typeof a.picks, k: string, list: string[]) => setA({ ...a, picks, seedOrder: { ...(a.seedOrder ?? {}), [k]: list } });
                    const lockedSet = new Set(a.lockedIds ?? []);
                    const toggleLock = (id: string) => { const n = new Set(lockedSet); if (n.has(id)) n.delete(id); else n.add(id); setA({ ...a, lockedIds: [...n] }); };
                    const move = (id: string, from: string, to: string, beforeId?: string) => {
                      if (from === to) { const l = orderFor(to).filter((x) => x !== id); const i = beforeId ? l.indexOf(beforeId) : -1; l.splice(i < 0 ? l.length : i, 0, id); withOrder(a.picks, to, l); return; }
                      if (to && !manualFits(id, to)) { toast.error(`Check category eligibility or enable Admin can override for ${unitLabel(to)} to place players outside its leagues.`); return; }
                      let p = from && placesFor(id).includes(from) ? togglePlace(a.picks, id, from, false) : a.picks;
                      if (!to) { setA({ ...a, picks: p }); return; }
                      if (!placesOf(p, id).includes(to)) p = addPlace(p, id, to);
                      const l = orderFor(to).filter((x) => x !== id); const i = beforeId ? l.indexOf(beforeId) : -1; l.splice(i < 0 ? l.length : i, 0, id);
                      withOrder(p, to, l);
                    };
                    const addTo = (id: string, to: string) => {
                      if (!manualFits(id, to)) { toast.error(`Check category eligibility or enable Admin can override for ${unitLabel(to)} to place players outside its leagues.`); return; }
                      withOrder(addPlace(a.picks, id, to), to, [...orderFor(to).filter((x) => x !== id), id]);
                    };
                    const nudge = (k: string, id: string, d: number) => { const l = orderFor(k); const i = l.indexOf(id); const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; withOrder(a.picks, k, l); };
                    const onDrop = (e: React.DragEvent, to: string, beforeId?: string) => { e.preventDefault(); e.stopPropagation(); const [id, from] = e.dataTransfer.getData("text/plain").split("|"); if (id) move(id, from ?? "", to, beforeId); };
                    const unplaced = pickIds.filter((id) => placesFor(id).length === 0).sort((x, y) => memberName(x).localeCompare(memberName(y)));
                    const pooledKeys = new Set<string>();
                    const poolPreviews = pickUnits.flatMap((u) => {
                      const stage = rowStages(a, u.key)[0];
                      const pools = Number(stage?.pools ?? formatFor(u.key).pools) || 1;
                      if ((pools <= 1 && u.disc !== "doubles") || !["round_robin", "pools", "knockout"].includes(stage?.kind ?? "")) return [];
                      const group = units.findIndex((x) => x.key === u.key) + 1;
                      const mode = stage?.poolAllocation ?? a.originalStructure?.league_pool_placement?.[String(group)] ?? "snake";
                      const preview = pickPoolPreview({ ids: pickIds.filter((id) => inUnit(id, u.key)), pairs: pairsFor(u.key), registrations: entrySnapshot.owner === entryOwner ? entrySnapshot.rows : [], group, groups: units.length, doubles: u.disc === "doubles", pools, seeding: seedFor(u.key), scope: a.scope, points: new Map(members.map((m) => [m.id, m.points ?? null])), ladder: new Map(members.map((m) => [m.id, m.ladder ?? null])), order: a.seedOrder?.[u.key], mode });
                      const method = `${seedFor(u.key) === "ranking" ? "Rankings" : seedFor(u.key) === "ladder" ? "Club ladder" : "Entry order"} · ${mode === "banded" ? "Strength band" : "Snake"}`;
                      if (preview.issue) return [<PickPoolPreview key={u.key} label={u.label} names={stage?.poolNames} preview={preview} memberName={memberName} method={method} />];
                      pooledKeys.add(u.key);
                      const uid = (x: { member: string; partner?: string | null }) => (x.partner ? `${x.member}+${x.partner}` : x.member);
                      const byId = new Map(preview.pools.flat().map((x) => [uid(x), x]));
                      const saved = a.poolPicks?.[u.key];
                      const shown = applyManualPools(preview.pools.map((p) => p.map(uid)), saved);
                      const savePools = (next: string[][]) => setA({ ...a, poolPicks: { ...(a.poolPicks ?? {}), [u.key]: next } });
                      const resetPools = () => { const n = { ...(a.poolPicks ?? {}) }; delete n[u.key]; setA({ ...a, poolPicks: n }); };
                      const dropOn = (e: React.DragEvent, to: number, beforeId?: string) => {
                        e.preventDefault(); e.stopPropagation();
                        const [id, from] = e.dataTransfer.getData("text/plain").split("|");
                        if (!id) return;
                        if (from === `pool:${u.key}`) { savePools(moveInPools(shown, id, to, beforeId)); return; }
                        if (!id.includes("+")) move(id, from ?? "", u.key); // joins this category; lands in the smallest pool

                      };
                      const nameOf = (id: string) => { const x = byId.get(id); return x ? `${memberName(x.member)}${x.partner ? ` + ${memberName(x.partner)}` : ""}` : memberName(id); };
                      const removeEntry = (id: string) => { const n = { ...(a.poolPicks ?? {}), [u.key]: shown.map((p) => p.filter((x) => x !== id)) }; let p = a.picks; for (const m of id.split("+")) if (placesOf(p, m).includes(u.key)) p = togglePlace(p, m, u.key, false); setA({ ...a, picks: p, poolPicks: n }); };
                      return [<section key={u.key} className="space-y-2" aria-label={`${u.label} pools`} data-testid={`pool-board-${u.key}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold">{u.label} · {shown.length} {shown.length === 1 ? "pool" : "pools"} · {saved ? "Arranged by you" : method}</h3>
                          {saved && <Button size="sm" variant="ghost" onClick={resetPools}>Reset to calculated pools</Button>}
                        </div>
                        <p className="text-xs text-muted-foreground">Drag players between pools or use the arrows. The pools are used exactly as shown when you generate the draw.</p>
                        {preview.waiting.length > 0 && <p className="text-xs text-destructive" data-testid={`pool-waiting-${u.key}`}>Waiting for a partner (not in a pool yet): {preview.waiting.map(memberName).join(", ")}. They are placed once their pair is complete; the draw can't be generated until then.</p>}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {shown.map((pool, pi) => <div key={pi} className="min-w-0 rounded-md border border-border" data-testid={`planned-pool-${pi + 1}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => dropOn(e, pi)}>
                            <h4 className="border-b border-border bg-muted/60 px-2 py-1.5 text-xs font-semibold">{stage?.poolNames?.[pi] || `Pool ${pi + 1}`} · {pool.length} {pool.some((id) => id.includes("+")) ? "pairs" : "entries"}</h4>
                            <ol className="min-h-[4rem] space-y-1 p-1">
                              {pool.map((id, j) => {
                                const single = !id.includes("+"); const locked = single && lockedSet.has(id);
                                return <li key={id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", `${id}|pool:${u.key}`)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => dropOn(e, pi, id)}
                                  className={cn("cursor-grab rounded border px-1 py-1 text-xs", locked ? "border-primary bg-primary/15 ring-1 ring-inset ring-primary/40" : "border-border bg-background")} data-testid={`pool-row-${id}`}>
                                  <div className="flex items-center gap-1">
                                    <span className="w-4 shrink-0 text-right font-mono text-[10px] text-muted-foreground">{j + 1}</span>
                                    <span className={cn("min-w-0 flex-1 truncate", single && !enteredIds.has(id) ? "italic text-muted-foreground" : "font-medium")} title={nameOf(id)}>{nameOf(id)}</span>
                                    <button type="button" aria-label={`Move ${nameOf(id)} up`} className="px-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={j === 0} onClick={() => savePools(moveInPools(shown, id, pi, pool[j - 1]))}>▲</button>
                                    <button type="button" aria-label={`Move ${nameOf(id)} down`} className="px-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={j === pool.length - 1} onClick={() => savePools(moveInPools(shown, id, pi, pool[j + 2]))}>▼</button>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild><button type="button" aria-label={`Move ${nameOf(id)} to`} title="Move to another pool" className="rounded px-0.5 text-muted-foreground hover:text-foreground"><ArrowRight className="h-3.5 w-3.5" /></button></DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" className="max-h-80 overflow-auto">
                                        <DropdownMenuLabel>Move to pool</DropdownMenuLabel>
                                        {shown.map((_, k) => k !== pi && <DropdownMenuItem key={k} onSelect={() => savePools(moveInPools(shown, id, k))}>{stage?.poolNames?.[k] || `Pool ${k + 1}`}</DropdownMenuItem>)}
                                        {single && pickUnits.some((o) => o.key !== u.key) && <><DropdownMenuSeparator /><DropdownMenuLabel>Move to category</DropdownMenuLabel>
                                          {pickUnits.filter((o) => o.key !== u.key && !placesFor(id).includes(o.key)).map((o) => <DropdownMenuItem key={o.key} disabled={!manualFits(id, o.key)} onSelect={() => move(id, u.key, o.key)}>{o.label}</DropdownMenuItem>)}</>}
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                    {single && <Button type="button" size="sm" variant="ghost" aria-pressed={locked} aria-label={locked ? `Unlock ${nameOf(id)}` : `Lock ${nameOf(id)} in place`} className={cn("h-auto min-h-0 shrink-0 gap-1 rounded px-1 py-0.5 text-[10px]", locked ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "text-muted-foreground hover:text-foreground")} onClick={() => toggleLock(id)}>{locked ? <><Lock className="h-3.5 w-3.5" /><span>Locked</span></> : <LockOpen className="h-3.5 w-3.5" />}</Button>}
                                    <button type="button" aria-label={`Remove ${nameOf(id)} from ${u.label}`} title={`Remove from ${u.label}`} className="rounded px-0.5 text-muted-foreground hover:text-destructive" onClick={() => removeEntry(id)}><Trash2 className="h-3.5 w-3.5" /></button>
                                  </div>
                                </li>;
                              })}
                              {pool.length === 0 && <li className="p-2 text-center text-[11px] text-muted-foreground">Drop players here</li>}
                            </ol>
                          </div>)}
                        </div>
                      </section>];
                    });
                    const cols: { key: string; label: string; ids: string[] }[] = [...(unplaced.length ? [{ key: "", label: "Not placed", ids: unplaced }] : []), ...pickUnits.filter((u) => !pooledKeys.has(u.key)).map((u) => ({ key: u.key, label: u.label, ids: orderFor(u.key) }))];
                    const board = (<div className="space-y-4">{poolPreviews}
                      <div className={cn("grid gap-2 pb-2", boardFull ? "player-board-full" : "sm:grid-cols-2 lg:grid-cols-3")} data-testid="pick-board" style={boardFull ? { zoom: boardZoom / 100, "--player-board-zoom": boardZoom / 100 } as CSSProperties : undefined}>
                        {cols.map((c) => (
                          <div key={c.key || "none"} className={cn("flex min-w-0 flex-col rounded-md border", c.key ? "border-border" : "border-destructive/50 bg-destructive/5")} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, c.key)}>

                            <div className="sticky top-0 flex items-center justify-between border-b border-border bg-muted/60 px-2 py-1.5">
                              <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={c.label}>{c.label}</span>
                              <span className="ml-2 shrink-0 text-xs text-muted-foreground">{c.ids.length}{c.key && seedFor(c.key) ? ` · ${SEED_LABEL[seedFor(c.key) ?? "none"]}` : ""}</span>
                            </div>
                            <ol className={cn("min-h-[4rem] space-y-1 p-1", !boardFull && "max-h-[32rem] overflow-auto")}>
                              {c.ids.map((id, i) => {
                                const mine = placesFor(id); const hit = q && memberName(id).toLowerCase().includes(q);
                                const why = c.key ? blockedReason(manualFits(id, c.key), units.find((u) => u.key === c.key)?.categoryType, isJuniorBody) : null;
                                return (
                                  <li key={id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", `${id}|${c.key}`)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, c.key, id)}
                                    className={cn("cursor-grab rounded border px-1 py-1 text-xs", lockedSet.has(id) ? "border-primary bg-primary/15 ring-1 ring-inset ring-primary/40" : hit ? "bg-background border-primary ring-1 ring-primary" : "bg-background border-border")} data-testid={`pick-row-${id}`} data-locked={lockedSet.has(id)}>
                                    <div className="flex items-center gap-1">
                                      {c.key && <span className="w-4 shrink-0 text-right font-mono text-[10px] text-muted-foreground">{i + 1}</span>}
                                      {boardFull ? <Tooltip>
                                        <TooltipTrigger asChild><span tabIndex={0} className={cn("min-w-0 flex-1 truncate rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", enteredIds.has(id) ? "font-medium" : "italic text-muted-foreground")} title={memberName(id)}>{memberName(id)}</span></TooltipTrigger>
                                        <TooltipContent className="max-w-72 break-words">{memberName(id)}</TooltipContent>
                                      </Tooltip> : <span className={cn("min-w-0 flex-1 truncate", enteredIds.has(id) ? "font-medium" : "italic text-muted-foreground")} title={enteredIds.has(id) ? memberName(id) : `${memberName(id)} — picked by you, not entered yet`}>{memberName(id)}</span>}
                                      {mine.length > 1 && <span className="shrink-0 rounded bg-muted px-1 text-[10px]" title={mine.map(unitLabel).join(", ")}>+{mine.length - 1}</span>}
                                      {why && <span className="shrink-0 text-[10px] text-destructive" title={`${why} — this player doesn't match this group (check gender/league on their profile). Use → to move them, or the bin to remove.`}>⚠</span>}
                                      {c.key && <>
                                        <button type="button" aria-label={`Move ${memberName(id)} up`} className="px-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={i === 0} onClick={() => nudge(c.key, id, -1)}>▲</button>
                                        <button type="button" aria-label={`Move ${memberName(id)} down`} className="px-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={i === c.ids.length - 1} onClick={() => nudge(c.key, id, 1)}>▼</button>
                                      </>}
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button type="button" aria-label={`Move ${memberName(id)} to`} title="Move to another category" className="rounded px-0.5 text-muted-foreground hover:text-foreground"><ArrowRight className="h-3.5 w-3.5" /></button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="max-h-80 overflow-auto">
                                          <DropdownMenuLabel>Move to</DropdownMenuLabel>
                                          {pickUnits.filter((u) => u.key !== c.key && !mine.includes(u.key)).map((u) => <DropdownMenuItem key={u.key} disabled={!manualFits(id, u.key)} onSelect={() => move(id, c.key, u.key)}>{u.label}</DropdownMenuItem>)}
                                          {c.key && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => move(id, c.key, "")}>Remove from {c.label}</DropdownMenuItem></>}
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button type="button" aria-label={`Add ${memberName(id)} to another event`} title="Add to another category" className="rounded px-0.5 text-muted-foreground hover:text-foreground"><Plus className="h-3.5 w-3.5" /></button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="max-h-80 overflow-auto">
                                          <DropdownMenuLabel>Add to</DropdownMenuLabel>
                                          {pickUnits.filter((u) => !mine.includes(u.key)).map((u) => { const w = blockedReason(manualFits(id, u.key), u.categoryType, isJuniorBody); return <DropdownMenuItem key={u.key} disabled={!manualFits(id, u.key)} onSelect={() => addTo(id, u.key)}>{u.label}{w ? ` (${w})` : ""}</DropdownMenuItem>; })}
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                      <Button type="button" size="sm" variant="ghost" aria-pressed={lockedSet.has(id)} aria-label={lockedSet.has(id) ? `Unlock ${memberName(id)}` : `Lock ${memberName(id)} in place`} title={lockedSet.has(id) ? "Locked — click to unlock this player only" : "Unlocked — click to lock this player's ladder-refresh position"} className={cn("h-auto min-h-0 shrink-0 gap-1 rounded px-1 py-0.5 text-[10px]", lockedSet.has(id) ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "text-muted-foreground hover:text-foreground")} onClick={() => toggleLock(id)}>{lockedSet.has(id) ? <><Lock className="h-3.5 w-3.5" /><span>Locked</span></> : <LockOpen className="h-3.5 w-3.5" />}</Button>
                                      <button type="button" aria-label={c.key ? `Remove ${memberName(id)} from ${c.label}` : `Remove ${memberName(id)}`} title={c.key ? `Remove from ${c.label}${mine.length <= 1 ? " (goes to Not placed)" : ""}` : "Remove this player from the tournament list"} className="rounded px-0.5 text-muted-foreground hover:text-destructive" onClick={() => { if (c.key) { move(id, c.key, ""); return; } void requestRemove(id); }}><Trash2 className="h-3.5 w-3.5" /></button>
                                    </div>
                                  </li>);
                              })}
                              {c.ids.length === 0 && <li className="p-2 text-center text-[11px] text-muted-foreground">Drop players here</li>}
                            </ol>
                            {c.key && (() => {
                              // Subcategories inherit their parent category's league scope unless set separately.
                              const e = a.elig[c.key] ?? (c.key.includes("::") ? a.elig[c.key.split("::")[0]] : undefined) ?? DEFAULT_ELIG;
                              const leagueScoped = e.mode === "leagues" && e.leagueIds.length > 0;
                              const who = leagueScoped
                                ? `${e.leagueIds.map(leagueName).join(", ")}${e.alsoEveryone ? " + everyone" : ""}${e.alsoPick ? " + players I pick" : ""}`
                                : e.mode === "manual"
                                  ? `Players I pick${e.alsoEveryone ? " + everyone" : ""}`
                                  : `All eligible members${e.alsoPick ? " + players I pick" : ""}`;
                              return (
                                <div
                                  className="mt-auto line-clamp-3 break-words border-t border-border bg-muted/40 px-2 py-1 text-[9px] leading-snug text-muted-foreground"
                                  title={leagueScoped ? `Leagues feeding this group: ${who}` : who}
                                >
                                  {leagueScoped ? `Leagues: ${who}${adminCanOverride(e) ? " · Admin can override" : ""}` : who}
                                </div>
                              );
                            })()}
                          </div>
                        ))}
                      </div></div>);
                    return boardFull ? createPortal(
                      <div className="dark player-board-dialog fixed inset-0 z-50 flex flex-col gap-2 overflow-hidden bg-background p-3" role="dialog" aria-modal="true" aria-label="Player categories — full screen">
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold">Picked: {counts.uniquePlayers} unique player{counts.uniquePlayers === 1 ? "" : "s"} · {counts.totalEntries} total entr{counts.totalEntries === 1 ? "y" : "ies"}</span>
                          <span className="flex max-w-full flex-wrap items-center gap-2">
                            <Input aria-label="Search players" placeholder="Search players" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} className="h-9 w-44" />
                            <span role="group" aria-label="Player board zoom" className="flex shrink-0 items-center gap-1">
                              <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Zoom out player board" title="Zoom out player board" disabled={boardZoom <= 75} onClick={() => setBoardZoom((z) => Math.max(75, z - 10))}><Minus className="h-4 w-4" /></Button>
                              <output aria-live="polite" aria-label="Player board zoom level" className="w-12 text-center text-xs tabular-nums">{boardZoom}%</output>
                              <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Zoom in player board" title="Zoom in player board" disabled={boardZoom >= 125} onClick={() => setBoardZoom((z) => Math.min(125, z + 10))}><Plus className="h-4 w-4" /></Button>
                              <Button size="icon" variant="ghost" className="h-9 w-9" aria-label="Reset player board zoom to 100%" title="Reset zoom to 100%" disabled={boardZoom === 100} onClick={() => setBoardZoom(100)}><RotateCcw className="h-4 w-4" /></Button>
                            </span>
                            <Button size="sm" variant="outline" className="h-9 whitespace-nowrap" onClick={() => setBoardFull(false)}><Minimize2 className="mr-1 h-3.5 w-3.5" />Exit full screen</Button>
                          </span>
                        </div>
                        <div className="shrink-0">{playerLockControls}</div>
                        <div className="min-h-0 flex-1 overflow-auto" data-testid="player-board-scroll">{board}</div>
                      </div>, document.body) : board;
                  })()}
                </div>
              )}
              {adminPairUnits.map((u) => {
                const prs = pairsFor(u.key);
                const placedUnpaired = unpairedIn(u.key);
                // Players not yet placed in a group can be paired straight into this doubles group.
                const unplaced = pickIds.filter((id) => placesFor(id).length === 0);
                const candidates = [...placedUnpaired, ...unplaced.filter((id) => manualFits(id, u.key))];
                const sel = (pairDraft[u.key] ?? []).filter((id) => candidates.includes(id));
                const toggle = (id: string) => setPairDraft({ ...pairDraft, [u.key]: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id].slice(-2) });
                const createPair = () => {
                  if (sel.length !== 2 || !validatePairComposition(sel.map((id) => genderByMember.get(id)), u.categoryType, { requireMixedPair: u.categoryType === "mixed" }).valid) return;
                  const [x, y] = sel;
                  setA({ ...a, picks: addPlace(addPlace(a.picks, x, u.key), y, u.key), pairs: { ...(a.pairs ?? {}), [u.key]: [...prs, [x, y]] } });
                  setPairDraft({ ...pairDraft, [u.key]: [] });
                };
                return (
                  <div key={u.key} className="space-y-3 rounded-lg border border-border p-3" data-testid={`pairing-${u.key}`}>
                    <div className="text-sm font-semibold">Pair players — {u.label}</div>
                    <div className="space-y-1">
                      <Label>Unpaired players ({candidates.length})</Label>
                      {candidates.length === 0 ? (
                        <div className="text-xs text-muted-foreground">{pickIds.length === 0 ? "Add players from the list above, then pair them here." : "Everyone in this group is paired."}</div>
                      ) : (
                        <>
                          <div className="text-xs text-muted-foreground">Tick two players, then press Create pair.{unplaced.length > 0 && units.length > 1 ? " Players not placed in a group yet will be placed in this group when paired." : ""}</div>
                          <div className="flex flex-wrap gap-1.5">{candidates.map((id) => (
                            <button key={id} type="button" aria-pressed={sel.includes(id)} onClick={() => toggle(id)}
                              className={cn("flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs", sel.includes(id) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}>
                              {sel.includes(id) && <Check className="h-3 w-3" />}{memberName(id)}{placesFor(id).length === 0 && <span className="opacity-70"> (not placed)</span>}
                            </button>))}</div>
                           <Button type="button" size="sm" disabled={sel.length !== 2 || !validatePairComposition(sel.map((id) => genderByMember.get(id)), u.categoryType, { requireMixedPair: u.categoryType === "mixed" }).valid} onClick={createPair}>
                            <Plus className="mr-1 h-3 w-3" />Create pair{sel.length === 2 ? `: ${memberName(sel[0])} + ${memberName(sel[1])}` : ` (${sel.length}/2 chosen)`}
                          </Button>
                          {sel.length === 2 && (() => {
                            const v = validatePairComposition(sel.map((id) => genderByMember.get(id)), u.categoryType, { requireMixedPair: u.categoryType === "mixed" });
                            return !v.valid && v.reason ? <div className="text-xs text-destructive">{v.reason}</div> : null;
                          })()}
                        </>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label>Pairs ({prs.length})</Label>
                      {prs.length === 0 ? <div className="text-xs text-muted-foreground">No pairs yet.</div> : (
                        <ul className="space-y-1">{prs.map(([x, y], i) => (
                          <li key={x + y} className="flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs">
                            <span className="flex-1"><b>Pair {i + 1}:</b> {memberName(x)} + {memberName(y)}</span>
                            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPairs(u.key, prs.filter((p) => !(p[0] === x && p[1] === y)))}>Split</Button>
                          </li>))}</ul>
                      )}
                    </div>
                    {placedUnpaired.length > 0 && (
                      <div className="text-xs text-destructive">
                        {placedUnpaired.length === 1 ? `${memberName(placedUnpaired[0])} still needs a partner.` : `${placedUnpaired.length} players still need partners.`}
                        {placedUnpaired.length % 2 === 1 ? " There's an odd number of players, so add one more player or remove one." : ""} You can't continue until everyone in this group is paired.
                      </div>
                    )}
                  </div>
                );
              })}
              {pairMode && pickIds.some((id) => placesFor(id).length === 0) && <div className="text-xs text-destructive">Place every picked player in a group (or pair them above) before continuing.</div>}
              <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-xs" data-testid="auto-enter-picks">
                <label className="flex items-start gap-2 font-medium" htmlFor="sbs-auto-enter-picks">
                  <input id="sbs-auto-enter-picks" type="checkbox" className="mt-0.5" checked={autoEnter} disabled={!selfEntry} aria-describedby="sbs-auto-enter-help" onChange={(e) => setA({ ...a, autoEnterPicks: e.target.checked })} />
                  Auto-enter all those selected by admin
                </label>
                <p id="sbs-auto-enter-help" className="ml-5 mt-1 text-muted-foreground">
                  {!selfEntry ? "Automatic entry is already on because the admin selects the whole field. " : ""}
                  {autoEnter ? `Selected players placed in a category are entered when you save the completed setup, without needing to confirm${fee.has ? "; their entry fee is raised but they are not marked paid" : ""}.` : `Selected players are only invited. They enter when they confirm${fee.has ? ", and their entry fee is raised then" : ""}. Already-entered players stay entered.`}
                </p>
              </div>
            </>
          )}

          {cur === "Invites" && (
            <>
              <Q t="Who should be invited to enter?" h="Nothing is sent now — this only records your choice." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice active={a.invite === "all_eligible"} onClick={() => setA({ ...a, invite: "all_eligible" })} title={INVITE_LABEL.all_eligible} desc="Everyone allowed into at least one category." />
                {units.some((u) => eligOf(u.key).mode === "leagues") && <Choice active={a.invite === "leagues"} onClick={() => setA({ ...a, invite: "leagues" })} title={INVITE_LABEL.leagues} desc="Only members of the leagues you chose above." />}
                <Choice active={a.invite === "selected"} onClick={() => setA({ ...a, invite: "selected" })} title={INVITE_LABEL.selected} desc="You'll choose individual members when sending." />
                <Choice active={a.invite === "later"} onClick={() => setA({ ...a, invite: "later" })} title={INVITE_LABEL.later} desc="Skip for now and decide when the tournament is created." />
              </div>
              {!managedCourts && <div className="space-y-2 rounded-md border p-3">
                <SectionHead>Entry window (optional)</SectionHead>
                <p className="text-xs text-muted-foreground">When players may enter. The close date fills the "Entries close" line in the invitation and stops late entries; leave blank to keep entries open.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-sm" htmlFor="sbs-entries-open">Entries open</Label>
                    <Input id="sbs-entries-open" type="date" className="mt-1" value={a.entriesOpen ?? ""} onChange={(e) => setA({ ...a, entriesOpen: e.target.value })} />
                  </div>
                  <div>
                    <Label className="text-sm" htmlFor="sbs-entries-close">Entries close</Label>
                    <Input id="sbs-entries-close" type="date" className="mt-1" value={a.entriesClose ?? ""} min={a.entriesOpen || undefined} onChange={(e) => setA({ ...a, entriesClose: e.target.value })} />
                  </div>
                </div>
                {a.entriesOpen && a.entriesClose && a.entriesClose < a.entriesOpen && <p className="text-xs text-destructive">Entries can't close before they open.</p>}
              </div>}
            </>
          )}

          {cur === "Messaging" && (
            <>
              {notifyOnly
                ? <Q t="Inform selected players of their participation" h="This is a notification, not an invitation — you entered these players, so nobody has to accept. Setup only — nothing is sent from here; you send it once entries and pairs are final, and can use tournament messaging later." />
                : <Q t="How should the invitation read?" h="Setup only — nothing is sent from here. Sending and test messages come later." />}
              {msgLater ? (
                <div className="space-y-2 rounded-md border p-3 text-sm">
                  <p>{!notifyOnly && a.invite === "later" ? "You chose to decide invitations later, so the message can be set up later too." : "You'll set up the message later."}</p>
                  <Button variant="outline" size="sm" onClick={() => setMsg({ later: false })}>Set it up now anyway</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <SectionHead>{notifyOnly ? "Entry notification" : "Invitation"}</SectionHead>
                  {notifyOnly
                    ? <p className="text-xs text-muted-foreground">Goes to: <b>the players you picked{pickIds.length ? ` (${pickIds.length})` : ""}</b>{pairMode ? ". Doubles players are told who their assigned partner is." : "."}</p>
                    : <p className="text-xs text-muted-foreground">Goes to: <b>{a.invite ? INVITE_LABEL[a.invite] : "the invitation audience"}</b>. Players you already picked are entered and don't need an invitation.</p>}
                  <div>
                    <Label className="text-sm">Channels</Label>
                    <div className="mt-2 grid gap-2 sm:grid-cols-4">
                      {(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => {
                        const ok = chAvail(c); const on = ok && msg.channels.includes(c);
                        return (
                          <button key={c} type="button" disabled={!ok}
                            onClick={() => setMsg({ channels: on ? msg.channels.filter((x) => x !== c) : [...msg.channels, c] })}
                            className={cn("rounded-md border p-2 text-left text-sm", on && "border-primary bg-primary/10", !ok && "cursor-not-allowed opacity-50")}>
                            <span className="flex items-center gap-1 font-medium">{on && <Check className="h-3.5 w-3.5" />}{!ok && <Lock className="h-3.5 w-3.5" />}{CHANNEL_LABEL[c]}</span>
                            {!ok && <span className="block text-[11px] text-muted-foreground">Not switched on for this club (Member messaging)</span>}
                          </button>
                        );
                      })}
                    </div>
                    {!msg.channels.some(chAvail) && <p className="mt-1 text-xs text-destructive">Choose at least one channel.</p>}
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <Label className="text-sm" htmlFor="sbs-msg">Message</Label>
                      {storedBody !== null && <Button variant="ghost" size="sm" onClick={() => setMsg(notifyOnly ? { notifyBody: null } : { body: null })}>Reset to suggested wording</Button>}
                    </div>
                    <textarea id="sbs-msg" rows={9} className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={msgBody} onChange={(e) => setMsg(notifyOnly ? { notifyBody: e.target.value } : { body: e.target.value })} />
                    <p className="text-[11px] text-muted-foreground">Words in {"{{ }}"} fill in automatically: {notifyOnly ? `first_name, tournament_name, club_name, category${pairMode ? ", partner_name" : ""}${fee.has ? ", amount_due, pay_link" : ""}, dates` : "first_name, tournament_name, club_name, categories, entry_link, closing_date, dates"}. They update as you add details later.</p>
                  </div>
                  <div>
                    <Label className="text-sm">Preview (example member)</Label>
                    <div className="mt-1 whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">{preview}</div>
                  </div>
                  <div className="space-y-2 rounded-md border p-3">
                    <SectionHead>Tournament WhatsApp group</SectionHead>
                    <p className="text-[11px] text-muted-foreground">Optional. Entrants can use the link to join the tournament's WhatsApp group for updates. Create the group on your phone and paste its invite link — SquashHub doesn't create groups, and the link goes inside your messages; it isn't a way of sending them.</p>
                    <div className="flex flex-wrap gap-1">{([[false, "No WhatsApp group"], [true, "Use a WhatsApp group"]] as const).map(([v, l]) => (
                      <button key={l} type="button" aria-pressed={wa.use === v} onClick={() => setWa({ use: v })}
                        className={cn("rounded-full border px-3 py-1 text-xs", wa.use === v ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border")}>{l}</button>))}</div>
                    {wa.use && <div className="space-y-1">
                      <Label htmlFor="sbs-wa" className="text-xs">WhatsApp group invite link</Label>
                      <Input id="sbs-wa" placeholder="https://chat.whatsapp.com/…" value={wa.url} onChange={(e) => setWa({ url: e.target.value })} />
                      {wa.url.trim() && !waUrl && <p className="text-xs text-destructive">That doesn't look like a WhatsApp group invite link. In WhatsApp open the group, tap "Invite via link", copy it and paste it here — it starts with https://chat.whatsapp.com/</p>}
                      {!wa.url.trim() && <p className="text-xs text-destructive">Paste the group's invite link, or choose "No WhatsApp group".</p>}
                      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={wa.include} onChange={(e) => setWa({ include: e.target.checked })} />Include group link in player {notifyOnly ? "participation notification" : "invitation"}</label>
                    </div>}
                  </div>
                  <div className="space-y-2 rounded-md border p-3">
                    <SectionHead>Draw notifications</SectionHead>
                    <p className="text-[11px] text-muted-foreground">A draw notice goes to a player only once their match is confirmed — both players known (including later Swiss rounds and knockout winners), never for an empty "Position vs Position" slot. It names the opponent and round, and the court, date and time if set (or the play-by date). <b>Automatic</b>: sent once per match as soon as it is confirmed. <b>Prompt me to send</b>: you are asked to approve; choose Later and send any time from the tournament page. <b>Off</b> (the default): no draw notices or prompts until you switch one of the others on.</p>
                    <div className="flex flex-wrap gap-1">{([["auto", "Automatic"], [true, "Prompt me to send"], [false, "Off"]] as const).map(([v, l]) => {
                      const cur = a.drawNotify === "auto" ? "auto" : a.drawNotify === true;
                      return <button key={l} type="button" aria-pressed={cur === v} onClick={() => setA((prev) => ({ ...prev, drawNotify: v }))}
                        className={cn("rounded-full border px-3 py-1 text-xs", cur === v ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border")}>{l}</button>; })}</div>
                    {(a.drawNotify === true || a.drawNotify === "auto") && !msg.channels.filter(chAvail).some((c) => c !== "sms") && <p className="text-xs text-destructive">Choose at least one message channel above, otherwise nobody is told about the draw.</p>}
                  </div>
                  <div className="space-y-2 rounded-md border p-3">
                    <SectionHead>After-match notifications</SectionHead>
                    <p className="text-[11px] text-muted-foreground">When a result is recorded, players can automatically get a message: the winner gets congratulations and who they play next, the other player gets the result (and, in a knockout, that they're out). Uses SquashHub's existing tournament result messages, including the semifinal and final wording.</p>
                    <div className="flex flex-wrap gap-1">{([[false, "Off"], [true, "On"]] as const).map(([v, l]) => (
                      <button key={l} type="button" aria-pressed={!!am.on === v} onClick={() => setAm({ on: v })}
                        className={cn("rounded-full border px-3 py-1 text-xs", !!am.on === v ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border")}>{l}</button>))}</div>
                    {am.on && <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap gap-1">{(["in_app", "email", "whatsapp", "sms"] as Channel[]).map((c) => {
                        const ok = chAvail(c); const on = ok && am.channels.includes(c);
                        return <button key={c} type="button" disabled={!ok} aria-pressed={on} onClick={() => setAm({ channels: on ? am.channels.filter((x) => x !== c) : [...am.channels, c] })}
                          className={cn("rounded-full border px-2.5 py-0.5", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border", !ok && "line-through opacity-60")}>{({ in_app: "In-app", email: "Email", whatsapp: "WhatsApp", sms: "SMS" } as Record<string, string>)[c]}</button>;
                      })}</div>
                      <div className="flex flex-wrap gap-1">{([["all", "After every match"], ["playoffs", "Playoffs only"]] as const).map(([v, l]) => (
                        <button key={v} type="button" aria-pressed={am.scope === v} onClick={() => setAm({ scope: v })}
                          className={cn("rounded-full border px-2.5 py-0.5", am.scope === v ? "border-primary bg-primary/15 font-semibold" : "border-border")}>{l}</button>))}</div>
                      {!am.channels.length && <p className="text-destructive">Choose at least one channel, or turn this off.</p>}
                    </div>}
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setMsg({ later: true })}>Configure later</Button>
                </div>
              )}
            </>
          )}

          {cur === "Partners" && (
            <>
              <Q t="How will doubles partners be chosen?" h="Set this for each doubles group — they can differ. Decide later never blocks you." />
              <div className="space-y-3">
                {dblUnits.map((u) => (
                  <div key={u.key} className="rounded-md border p-3">
                    <p className="mb-2 text-sm font-medium">{u.base}</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(Object.keys(PARTNER_LABEL) as Partner[]).map((p) => (
                        <Choice key={p} active={partnerOf(u.key) === p} onClick={() => setA({ ...a, partner: { ...(a.partner ?? {}), [u.key]: p } })} title={PARTNER_LABEL[p]}
                          desc={p === "players" ? "When entering, a player names their partner." : p === "admin" ? "Players enter on their own; you pair them up later." : "Choose before entries open."} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="text-sm font-semibold">Entering as a pair</div>
                <DoublesOption label="A player may register both partners" description="Yes: one player can complete the entry for both members of the pair. No: each partner registers themselves. Separate from who picks the partner and from who pays." value={a.doublesEntry ?? null} onChange={(value) => setA({ ...a, doublesEntry: value })} />
              </div>
            </>
          )}

          {cur === "Fees" && (
            <>
              <Q t="Is there an entry fee?" h="Setup only — no payments are taken from here." />
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice active={fee.has === true} onClick={() => setFee({ has: true })} title="Yes" desc="Players pay to enter." />
                <Choice active={fee.has === false} onClick={() => setFee({ has: false })} title="No" desc="Free to enter." />
              </div>
              {fee.has && (
                <div className="mt-4 space-y-4">
                  {dblUnits.length > 0 && (
                    <div>
                      <Label className="text-sm">For doubles, is the fee per player or per pair?</Label>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <Choice active={fee.doublesBasis === "player"} onClick={() => setFee({ doublesBasis: "player" })} title="Per player" desc="Each partner's fee." />
                        <Choice active={fee.doublesBasis === "pair"} onClick={() => setFee({ doublesBasis: "pair" })} title="Per pair" desc="One fee for the two of them." />
                      </div>
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={fee.varies} onChange={(e) => setFee({ varies: e.target.checked })} /> Different fee for different categories
                  </label>
                  {!fee.varies ? (
                    <div className="flex items-center gap-2"><span className="text-sm">R</span><Input type="number" min={0} className="max-w-[140px]" aria-label="Entry fee" value={fee.amount} onChange={(e) => setFee({ amount: e.target.value })} /></div>
                  ) : (
                    <div className="space-y-2">{units.map((u) => (
                      <div key={u.key} className="flex items-center gap-2">
                        <span className="w-56 truncate text-sm">{u.label}</span><span className="text-sm">R</span>
                        <Input type="number" min={0} className="max-w-[120px]" aria-label={`Fee for ${u.base}`} value={fee.perUnit[u.key] ?? ""} onChange={(e) => setFee({ perUnit: { ...fee.perUnit, [u.key]: e.target.value } })} />
                        <span className="text-xs text-muted-foreground">{u.disc === "doubles" && fee.doublesBasis === "pair" ? "per pair" : "per player"}</span>
                      </div>
                    ))}</div>
                  )}
                </div>
              )}
              {fee.has && <FeeBasisQuestion fee={fee} setFee={setFee} vary={feeAmountsVary} uniquePlayers={counts.uniquePlayers} categoryEntries={counts.totalEntries} entrants={Object.keys(a.picks).map((id) => ({ memberId: id, divisions: placesOf(a.picks, id).filter((k) => unitKeySet.has(k)).map((k) => units.findIndex((u) => u.key === k) + 1).filter((n) => n > 0) }))} divisionFees={Object.fromEntries(units.map((u, n) => [String(n + 1), Math.round((Number(feeFor(u.key)) || 0) * 100)]))} existing={!!a.createdTournamentId} />}
              {dblUnits.length > 0 && (
                <div className="mt-4 space-y-4 border-t pt-4">
                  <DoublesOption label="A player may pay for both partners" description="Yes: a player may choose to pay for both; they do not have to. No: each partner pays their own fee." value={fee.doublesCover} onChange={(value) => setFee({ doublesCover: value })} />
                </div>
              )}
              {fee.has && (
                <div className="mt-4 space-y-2 border-t pt-4">
                  <Label className="text-sm">Must the entry fee be paid before the player's entry is confirmed?</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Choice active={fee.confirmNeedsPay === true} onClick={() => setFee({ confirmNeedsPay: true })} title="Yes" desc="Payment is required to confirm the entry. Unpaid players stay unconfirmed and hold up finalising entries." />
                    <Choice active={fee.confirmNeedsPay === false} onClick={() => setFee({ confirmNeedsPay: false })} title="No" desc="Confirm the entry even if the fee is still outstanding. The fee is still owed and players can still pay; it just doesn't hold up the tournament." />
                  </div>
                </div>
              )}
              {fee.has && (
                <div className="mt-4 space-y-2 border-t pt-4" data-testid="accepted-methods">
                  <div className="text-sm font-semibold">Accepted payment methods</div>
                  <p className="text-xs text-muted-foreground">Only the ways your club already accepts (set in Club Admin → Banking) can be chosen. Players' Pay now only offers what you tick; with one method they go straight to it.</p>
                  {!payCfg ? <p className="text-xs text-muted-foreground">Loading your club's payment settings…</p> : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {methodOpts.map((o) => {
                        const on = chosenMethods.includes(o.key);
                        return <button key={o.key} type="button" disabled={!o.available} aria-pressed={on}
                          onClick={() => setFee({ methods: on ? chosenMethods.filter((m) => m !== o.key) : [...chosenMethods, o.key] })}
                          className={cn("rounded-md border p-2 text-left text-sm", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border", !o.available && "cursor-not-allowed opacity-50")}>
                          <span className="flex items-center gap-1">{on && <Check className="h-3.5 w-3.5" />}{!o.available && <Lock className="h-3.5 w-3.5" />}{o.label}</span>
                          {!o.available && o.why && <span className="block text-[11px] font-normal text-muted-foreground">{o.why}</span>}
                        </button>;
                      })}
                    </div>
                  )}
                  {bankingMissing && <p className="text-xs text-destructive">Payment setup required: your club has no card, EFT or cash payments switched on in Club Admin → Banking. Only adding the fee to the member's account is possible until that's set up.</p>}
                  {availMethods.length === 1 && <p className="text-xs">Your club can accept one method here, so it's used automatically: <b>{availMethods[0].label}</b>.</p>}
                  {payCfg && chosenMethods.length === 0 && <p className="text-xs text-destructive">Choose at least one payment method.</p>}
                  <p className="text-xs text-muted-foreground">Players you enter yourself are not marked paid: they show as Entered · Payment outstanding until they pay.</p>
                </div>
              )}
            </>
          )}

          {cur === "Dates" && (
            <>
              {renderFieldReview()}
              {dayPlanNotice}
              <Q t="On which days will it be played?" h="Add one line for each tournament day." />
              <div className="space-y-2">
                {a.days.map((d, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input type="date" aria-label={`Day ${i + 1}`} className="max-w-[200px]" value={d.date} onChange={(e) => updDay(i, { date: e.target.value })} />
                    <span className="text-xs text-muted-foreground">{d.date && fmtDay(d.date)}</span>
                    <Button variant="ghost" size="icon" aria-label="Remove day" onClick={() => { if (window.confirm(`Remove ${d.date ? fmtDay(d.date) : `day ${i + 1}`}? Other days are not affected.`)) setDays(a.days.filter((_, j) => j !== i)); }}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={addDay}><Plus className="mr-1 h-4 w-4" />{a.days.length ? "Add another day" : "Add a day"}</Button>
              </div>
            </>
          )}

          {cur === "Courts" && !managedCourts && (
            <>
              {dayPlanNotice}
              <Q t="Where and when are courts available?" h="Each day can be different — e.g. Friday evening only, Saturday all day." />
              <CourtsCapacitySummary answers={a} days={a.days} units={units.map((u) => {
                const players = guideCounts[u.key]?.total ?? 0;
                const p = playoffFor(u.key);
                const sc = scoringFor(u.key) ?? scoring;
                const savedTime = structureSlotTimes(a, u.key);
                return { key: u.key, label: u.base, entrants: players > 0 ? (u.disc === "doubles" ? Math.ceil(players / 2) : players) : Number(a.unitEntries?.[u.key]) || (units.length === 1 ? expectedTotal || 0 : 0), doubles: u.disc === "doubles", estimated: players === 0,
                  slotMinutes: savedTime.slotMinutes, poolSlots: savedTime.poolSlots,
                  playoffGames: p.choice === "playoffs" ? 2 ** p.rounds - 1 : 0,
                  playoffRounds: p.choice === "playoffs" ? p.rounds : 0,
                  playoffUnresolved: p.choice === "later" };
              })} />
              <div className="space-y-3">
                {a.days.map((d, i) => (
                  <div key={i} className="space-y-3 rounded-lg border border-border p-3">
                    <div className="flex items-center gap-3 rounded-md border-l-4 border-l-primary bg-muted/40 px-4 py-2.5">
                      <CalendarDays className="h-6 w-6 shrink-0 text-primary" />
                      <div className="leading-tight">
                        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayParts(d.date).wd}</div>
                        <div className="text-xl font-bold">{dayParts(d.date).rest || "No date"}</div>
                      </div>
                      <div className="ml-auto text-right">
                        <div className="text-lg font-bold leading-tight" aria-live="polite">{uniqueCourtIds(d.courtIds).length || "—"}</div>
                        <div className="text-xs text-muted-foreground">courts selected</div>
                      </div>
                    </div>
                    <div className="space-y-1"><Label>Venue / club</Label><Input value={d.venue} onChange={(e) => updDay(i, { venue: e.target.value })} placeholder="e.g. Riverside Squash Club" /></div>
                    {clubCourts.length > 0 && (
                      <div className="space-y-1">
                        <Label>Which of your club's courts? (optional)</Label>
                        <div className="flex flex-wrap gap-x-5 gap-y-2 py-1">
                          {clubCourts.map((c) => {
                            const on = hasCourtId(d.courtIds, c.id);
                            return (
                              <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                                <Checkbox
                                  checked={!!on}
                                  aria-label={c.name}
                                  onCheckedChange={() => { const ids = on ? uniqueCourtIdStrings(d.courtIds).filter((x) => x !== c.id) : uniqueCourtIdStrings([...(d.courtIds ?? []), c.id]); updDay(i, { courtIds: ids, courts: String(ids.length) }); }}
                                />
                                <span className={cn(on && "font-medium")}>{c.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <Label>Times courts are free</Label>
                    {d.windows.map((w, k) => (
                      <div key={k} className="flex items-center gap-2">
                        {slotSelect("From", w.from, (v) => updDay(i, { windows: d.windows.map((x, j) => (j === k ? { ...x, from: v } : x)) }), slotStarts)}
                        <span className="text-xs text-muted-foreground">to</span>
                        {slotSelect("To", w.to, (v) => updDay(i, { windows: d.windows.map((x, j) => (j === k ? { ...x, to: v } : x)) }), w.from ? slotEnds.filter((t) => t > w.from) : slotEnds)}
                        <Button variant="ghost" size="icon" aria-label="Remove time" disabled={d.windows.length === 1} onClick={() => updDay(i, { windows: d.windows.filter((_, j) => j !== k) })}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button variant="ghost" size="sm" onClick={() => updDay(i, { windows: [...d.windows, { from: "", to: "" }] })}><Plus className="mr-1 h-4 w-4" />Add another time slot</Button>
                  </div>
                ))}
              </div>
              {a.planId && !usesGoBook && <StageCourtBookings clubId={clubId} planId={`${a.planId}:days`} label={a.name?.trim() || "Tournament"} stages={dayCourtStages(a.days)} courtName={(id) => clubCourts.find((c) => c.id === String(id))?.name ?? `Court ${id}`} />}
              <div className="space-y-3 rounded-lg border border-border p-3" aria-label="Scheduling assumptions">
                <div><div className="font-semibold">Scheduling assumptions</div>
                  <p className="text-xs text-muted-foreground">Used by "Assign courts &amp; times" to draft the timetable. These are court-time estimates for planning only — they don't change scoring or time-capped rules.</p></div>
                {units.some((u) => isBellsUnit(u.key)) && <p className="text-xs text-muted-foreground">Time-capped / Bells {units.every((u) => isBellsUnit(u.key)) ? "games use" : "categories use"} their own slot time from the match format ({[...new Set(units.filter((u) => isBellsUnit(u.key)).map((u) => slotMinutes(scoringFor(u.key)!)))].join(" / ")} min incl. changeover) — no estimate needed here.</p>}
                <div className="grid gap-3 sm:grid-cols-3">
                  {units.filter((u) => structureSlotTimes(a, u.key).inherited).map((u) => <div key={u.key}><Label>{u.base}</Label>{structureSlotTimes(a, u.key).poolSlots.map((n, i, all) => <div key={i} className="text-sm">{all.length > 1 ? `Pool ${String.fromCharCode(65 + i)}: ` : ""}{n > 0 ? `${n} min` : "Not set"}</div>)}</div>)}
                  {(([["singles", "Court time per Singles match (Standard format)", units.some((u) => u.disc !== "doubles" && !isBellsUnit(u.key) && !structureSlotTimes(a, u.key).inherited)], ["doubles", "Court time per Doubles match (Standard format)", units.some((u) => u.disc === "doubles" && !isBellsUnit(u.key) && !structureSlotTimes(a, u.key).inherited)], ["rest", "Minimum rest for the same player/pair", true]]) as Array<["singles" | "doubles" | "rest", string, boolean]>).filter((x) => x[2]).map(([k, lbl]) => (
                    <label key={k} className="space-y-1 text-sm"><span className="block">{lbl}</span>
                      <span className="flex items-center gap-2"><Input type="number" min={0} step={5} className="max-w-[110px]" aria-label={lbl} value={a.scheduling?.[k] || (k !== "rest" ? structureMinutes(k) : "")}
                        onChange={(e) => setA({ ...a, scheduling: { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}), [k]: e.target.value } })} />
                        <span className="text-xs text-muted-foreground">min</span></span></label>
                  ))}
                </div>
                {avoidB2BControl}
                {usesGoBook && <label className="block space-y-1 text-sm"><span className="block font-medium">Block booking name (GoBook)</span>
                  <Input className="max-w-xs" aria-label="Block booking name" placeholder="e.g. Club Championships" value={a.scheduling?.blockName ?? ""}
                    onChange={(e) => setA({ ...a, scheduling: { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}), blockName: e.target.value } })} />
                  <span className="block text-xs text-muted-foreground">Admin books the tournament's court time in GoBook under exactly this name, as continuous blocks. Fixed-time rounds are then placed only inside those blocks, back-to-back at the match length above.</span>
                  {!!a.scheduling?.blockName?.trim() && !/^\s*club championship/i.test(a.scheduling.blockName) && <span className="block text-xs text-destructive">For now the name must start with "Club Championship" so court bookings can use the block.</span>}
                </label>}
                {(() => {
                  const sc = { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}) } as NonNullable<StepAnswers["scheduling"]>;
                  const setSc = (patch: Partial<NonNullable<StepAnswers["scheduling"]>>) => setA({ ...a, scheduling: { ...sc, ...patch } });
                  const ps = sc.playoffStart ?? { mode: "after", gap: "30" };
                  const opt = (on: boolean, label: string, click: () => void) => (
                    <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="radio" checked={on} onChange={click} className="h-4 w-4 accent-primary" />{label}</label>
                  );
                  return (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5" aria-label="Pacing"><div className="text-sm font-medium">Pacing</div>
                        {opt((sc.pace ?? "fast") === "fast", "Start matches and finish as quickly as possible", () => setSc({ pace: "fast" }))}
                        {opt(sc.pace === "spread", "Spread matches across the available tournament period", () => setSc({ pace: "spread" }))}
                      </div>
                      <div className="space-y-1.5" aria-label="Playoff start"><div className="text-sm font-medium">Playoff start <span className="text-xs font-normal text-muted-foreground">(when playoffs are planned)</span></div>
                        {opt(ps.mode !== "fixed", "A set time after the last qualifying match finishes", () => setSc({ playoffStart: { ...ps, mode: "after" } }))}
                        {ps.mode !== "fixed" && <span className="ml-6 flex items-center gap-2"><Input type="number" min={0} step={5} className="max-w-[90px]" aria-label="Minutes after the last qualifying match" value={ps.gap ?? ""} onChange={(e) => setSc({ playoffStart: { ...ps, gap: e.target.value } })} /><span className="text-xs text-muted-foreground">min later</span></span>}
                        {opt(ps.mode === "fixed", "At a specific day and time", () => setSc({ playoffStart: { ...ps, mode: "fixed" } }))}
                        {ps.mode === "fixed" && <span className="ml-6 flex flex-wrap items-center gap-2">
                          <select aria-label="Playoff day" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={ps.date ?? ""} onChange={(e) => setSc({ playoffStart: { ...ps, date: e.target.value } })}>
                            <option value="">Choose day…</option>
                            {a.days.filter((d) => d.date).map((d) => <option key={d.date} value={d.date}>{new Date(`${d.date}T00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</option>)}
                          </select>
                          {slotSelect("Playoff start time", ps.time ?? "", (v) => setSc({ playoffStart: { ...ps, time: v } }), slotStarts, "max-w-[120px]")}
                        </span>}
                        <p className="text-xs text-muted-foreground">Playoff games (players still TBD) are scheduled in the same run, so their courts are kept free.</p>
                      </div>
                    </div>
                  );
                })()}
              </div>
              {clubCourts.length > 0 && (
                <div className="space-y-3 rounded-lg border border-border p-3" aria-label="Court restrictions">
                  <div><div className="font-semibold">Court restrictions (optional)</div>
                    <p className="text-xs text-muted-foreground">By default games may use any court ticked above. Pin a category, league, pool or round to specific courts only when needed.</p></div>
                  {(a.courtRules ?? []).map((r, ri) => {
                    const upd = (p: Partial<typeof r>) => setA({ ...a, courtRules: (a.courtRules ?? []).map((x, j) => (j === ri ? { ...x, ...p } : x)) });
                    return (
                      <div key={ri} className="space-y-2 rounded-md bg-muted/40 p-2">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="space-y-1 text-xs"><span className="block">Applies to</span>
                            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" aria-label="Applies to" value={r.key} onChange={(e) => upd({ key: e.target.value })}>
                              <option value="">All categories</option>
                              {[...new Set(cats)].map((c) => <option key={c} value={c}>{c}</option>)}
                              {units.filter((u) => u.key.includes("::")).map((u) => <option key={u.key} value={u.key}>{u.base}</option>)}
                            </select></label>
                          <label className="space-y-1 text-xs"><span className="block">Round (optional)</span><Input type="number" min={1} className="h-9 w-24" aria-label="Round" value={r.round} onChange={(e) => upd({ round: e.target.value })} /></label>
                          <label className="space-y-1 text-xs"><span className="block">Pool (optional)</span><Input type="number" min={1} className="h-9 w-24" aria-label="Pool" value={r.pool} onChange={(e) => upd({ pool: e.target.value })} /></label>
                          <Button variant="ghost" size="icon" aria-label="Remove restriction" onClick={() => setA({ ...a, courtRules: (a.courtRules ?? []).filter((_, j) => j !== ri) })}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          {clubCourts.map((c) => { const on = hasCourtId(r.courtIds, c.id); return (
                            <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                              <Checkbox checked={on} aria-label={`Restriction court ${c.name}`} onCheckedChange={() => upd({ courtIds: on ? uniqueCourtIdStrings(r.courtIds).filter((x) => x !== c.id) : uniqueCourtIdStrings([...r.courtIds, c.id]) })} />
                              <span>{c.name}</span></label>); })}
                        </div>
                        {r.courtIds.length === 0 && <p className="text-xs text-muted-foreground">Tick at least one court, otherwise this restriction is ignored.</p>}
                      </div>
                    );
                  })}
                  <Button variant="outline" size="sm" onClick={() => setA({ ...a, courtRules: [...(a.courtRules ?? []), { key: "", round: "", pool: "", courtIds: [] }] })}><Plus className="mr-1 h-4 w-4" />Add court restriction</Button>
                </div>
              )}
            </>
          )}

          {isStruct && <div id="structure-stage-planner"><StructSection title="Stages per category">{null}</StructSection></div>}
          {(cur === "Format" || isStruct) && (
            <>
              {!isStruct && <Q t="What format are you planning?" h="How players will compete — separate from how each match is scored." />}
              <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">This is your planned format. Once registrations close and final player numbers are known, SquashHub will revisit the format with you before pools, draws or fixtures are generated.</div>
              {stagePlanner && <StagePlanPanel answers={a} onSave={(next) => setA(next)} tournamentId={entryTournamentId} units={units.map((u) => ({ key: u.key, base: u.base }))}
                entrants={Object.fromEntries(units.map((u) => { let n = pickIds.filter((id) => placesFor(id).includes(u.key)).length; if (!n) n = Number(a.unitEntries?.[u.key]) || 0; return [u.key, u.disc === "doubles" ? Math.floor(n / 2) : n]; }))} />}
              <ClassicWrap collapsed={!!stagePlanner}>
              <FormatFields value={format} onChange={setFormat} units={units} entries={a.unitEntries ?? {}} stages={a.stages} />
              {swissPilot && <SwissCategoryRoundsPanel liveDraw={!!entryTournamentId} rows={units.map((u): SwissCategoryRow => {
                const f = formatFor(u.key);
                let n = pickIds.filter((id) => placesFor(id).includes(u.key)).length; let guessed = false;
                if (!n) { n = Number(a.unitEntries?.[u.key]) || 0; guessed = n > 0; }
                const entrants = u.disc === "doubles" ? Math.floor(n / 2) : n;
                const sel = Number(f.swissRoundsConfirmed || f.swissRounds);
                return { key: u.key, label: u.base, entrants, entrantsGuessed: guessed, isSwiss: f.kind === "swiss", formatName: f.kind ? f.kind.replace(/_/g, " ") : "not set", selected: sel >= 1 ? sel : null, ownSetting: !!a.formatOverrides?.[u.key] };
              })} onChange={(k, r) => setFormatOverride(k, { swissRounds: String(r), swissRoundsConfirmed: String(r) })} />}
              {units.length > 1 && <div className="space-y-3 border-t border-border pt-4">
                <div className="text-sm font-semibold">Category and subcategory exceptions</div>
                <p className="text-xs text-muted-foreground">Leave a group on the tournament format, or plan a different one.</p>
                {cats.map((cat) => {
                  const subs = units.filter((u) => u.key.startsWith(`${cat}::`));
                  const catUnits = units.filter((u) => u.key === cat || u.key.startsWith(`${cat}::`));
                  return <div key={cat} className="space-y-2 rounded-lg border border-border p-3">
                    <div className="text-sm font-semibold">{cat}</div>
                    {subs.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Category default:</span>
                      <Button type="button" size="sm" variant={!a.formatOverrides?.[cat] ? "default" : "outline"} onClick={() => setFormatOverride(cat, null)}>Inherit tournament</Button>
                      <Button type="button" size="sm" variant={a.formatOverrides?.[cat] ? "default" : "outline"} onClick={() => setFormatOverride(cat, {})}>Change category</Button>
                    </div>}
                    {subs.length > 0 && a.formatOverrides?.[cat] && <FormatFields stages={a.stages} value={a.formatOverrides[cat]} onChange={(patch) => setFormatOverride(cat, patch)} units={units} compact entries={a.unitEntries ?? {}} scope={units.filter((u) => u.key === cat || u.key.startsWith(cat + "::")).map((u) => u.key)} />}
                    {catUnits.map((u) => <div key={u.key} className="space-y-2 border-t border-border pt-2">
                      <div className="text-xs font-medium">{subs.length ? u.base.split(" › ").slice(1).join(" › ") : u.base} · {formatDetail(formatFor(u.key))}</div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant={!a.formatOverrides?.[u.key] ? "default" : "outline"} onClick={() => setFormatOverride(u.key, null)}>Inherit {subs.length ? "category" : "tournament"}</Button>
                        <Button type="button" size="sm" variant={a.formatOverrides?.[u.key] ? "default" : "outline"} onClick={() => setFormatOverride(u.key, {})}>Change this {subs.length ? "subcategory" : "category"}</Button>
                      </div>
                      {a.formatOverrides?.[u.key] && <FormatFields stages={a.stages} value={a.formatOverrides[u.key]} onChange={(patch) => setFormatOverride(u.key, patch)} units={units} compact entries={a.unitEntries ?? {}} scope={[u.key]} />}
                    </div>)}
                  </div>;
                })}
              </div>}
              {dblUnits.length > 0 && <div className="space-y-3 border-t border-border pt-4">
                <div className="text-sm font-semibold">Doubles serving method</div>
                <p className="text-xs text-muted-foreground">How service rotates in doubles games. Set per doubles category — each can differ. "Not set" means the marker picks the server manually.</p>
                {dblUnits.length > 1 && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Same for all doubles:</span>
                  {DOUBLES_SERVING_METHODS.map((m) => <Button key={m.value} type="button" size="sm" variant="outline" onClick={() => setA({ ...a, serving: Object.fromEntries(dblUnits.map((u) => [u.key, m.value])) })}>{m.label}</Button>)}
                </div>}
                {dblUnits.map((u) => <div key={u.key} className="flex flex-wrap items-center gap-2">
                  <Label htmlFor={`sbs-serve-${u.key}`} className="min-w-[200px] text-sm">{u.base}</Label>
                  <select id={`sbs-serve-${u.key}`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={a.serving?.[u.key] ?? ""}
                    onChange={(e) => { const next = { ...(a.serving ?? {}) }; if (e.target.value) next[u.key] = e.target.value as DoublesServingMethod; else delete next[u.key]; setA({ ...a, serving: next }); }}>
                    <option value="">Not set</option>
                    {DOUBLES_SERVING_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  {a.serving?.[u.key] && <span className="text-xs text-muted-foreground">{DOUBLES_SERVING_METHODS.find((m) => m.value === a.serving?.[u.key])?.hint}</span>}
                </div>)}
              </div>}
              </ClassicWrap>
            </>
          )}

          {cur === "Basics" && (
            <>
              <Q t={isChamps ? "Club Championships basics" : "Tournament basics"} h="The tournament's name and who it belongs to — not how it is played." />
              <div className="space-y-1"><Label htmlFor="sbs-name">Tournament name</Label><Input id="sbs-name" value={a.name ?? ""} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder={isChamps ? "e.g. Riverside Club Championships 2026" : "e.g. Riverside Spring Open"} /></div>
              <TournamentOrganiserField clubId={clubId} value={a.organiser} existing={!!a.createdTournamentId || !!tournamentId} onChange={(organiser) => setA((prev) => ({ ...prev, organiser }))} />
              <TournamentPlayerInfoEditor tournamentId={a.createdTournamentId ?? tournamentId} />
              <div className="space-y-1">
                <Label>Event level</Label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(Object.keys(SCOPE_LABEL) as Scope[]).filter((s) => assocTenant.isAssociation ? s !== "club" : s !== "zone").map((s) => <Choice key={s} active={a.scope === s} onClick={() => setA({ ...a, scope: s, ...(s === "zone" && !a.zoneId ? { zoneId: ownZone?.id ?? null } : {}) })} title={assocTenant.isAssociation && s === "regional" ? "This body only" : SCOPE_LABEL[s]} desc={assocTenant.isAssociation && s === "regional" ? "Only clubs and members under this body." : SCOPE_DESC[s]} />)}
                </div>
              </div>
              {a.scope === "zone" && <div className="max-w-[460px] space-y-1">
                <Label htmlFor="sbs-zone">Which zone?</Label>
                <select id="sbs-zone" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={a.zoneId ?? ownZone?.id ?? ""} onChange={(e) => setA({ ...a, zoneId: e.target.value || null })}>
                  <option value="">Choose a zone…</option>
                  {(hierarchy?.orgs ?? []).filter((o) => o.kind === "zone").sort((x, y) => x.name.localeCompare(y.name)).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>}
              {a.scope && <div className="max-w-[460px] space-y-1 rounded-md border border-border bg-muted/40 p-3">
                <p className="text-sm">Owner: <b>{derivedOwner ?? (ownerLoading ? "Looking up…" : "Not found")}</b> <Lock className="ml-1 inline h-3.5 w-3.5 text-muted-foreground" /></p>
                <p className="text-xs text-muted-foreground">
                  {derivedOwner
                    ? a.scope === "club" ? "Your club. Only this club's members fall under this level."
                      : a.scope === "zone" ? `Your master zone. Every district, club and member under it falls under this level.${a.zoneId && ownZone?.id && a.zoneId !== ownZone.id ? " You picked a different zone." : ""}`
                      : a.scope === "regional" ? (assocTenant.isAssociation ? "This body. Clubs and members under it fall under this level." : "The association your club belongs to, taken from the SquashHub federation tree. Clubs and members under it fall under this level.")
                      : "The whole country — your zone and every other zone, district, club and member."
                    : ownerLoading ? "Reading the SquashHub federation tree…"
                      : a.scope === "zone" ? "Choose a zone above."
                      : a.scope === "regional" ? "Your club isn't linked to an association in the SquashHub federation tree yet. A super admin must link it before a regional event can be owned." : "No national federation is set up in the SquashHub federation tree yet."}
                </p>
                <p className="text-xs text-muted-foreground">Set automatically — it can't be typed or changed here.</p>
              </div>}
              {isChamps && !managedCourts && <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="sbs-start">Starts</Label><Input id="sbs-start" type="date" value={a.periodStart ?? ""} onChange={(e) => setA({ ...a, periodStart: e.target.value })} /></div>
                </div>}
              {isChamps && <p className="text-xs text-muted-foreground">No end date needed — the championships end with the last stage you plan (normally the final) in Stages &amp; scheduling.</p>}
              {managedCourts && <div className="space-y-4 border-t border-border pt-3">
                <div className="space-y-3">
                  <SectionHead>Tournament dates</SectionHead>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1"><Label htmlFor="sbs-event-start">Tournament starts</Label><Input id="sbs-event-start" type="date" value={isChamps ? a.periodStart : eventRange.start} onChange={(e) => setA({ ...a, periodStart: e.target.value })} /></div>
                    {!isChamps && <div className="space-y-1"><Label htmlFor="sbs-event-end">Tournament ends</Label><Input id="sbs-event-end" type="date" min={eventRange.start || undefined} value={eventRange.end} onChange={(e) => setA({ ...a, periodEnd: e.target.value })} /></div>}
                  </div>
                  {!dateRangeValid(eventRange.start, eventRange.end) && <p role="alert" className="text-xs text-destructive">Tournament end cannot be before its start.</p>}
                </div>
                <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
                  <SectionHead>Entry window (optional)</SectionHead>
                  <p className="text-xs text-muted-foreground">When players may enter. The closing date cannot be before the opening date.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1"><Label htmlFor="sbs-entries-open">Entries open (optional)</Label><Input id="sbs-entries-open" type="date" value={a.entriesOpen ?? ""} onChange={(e) => setA({ ...a, entriesOpen: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="sbs-entries-close">Entries close (optional)</Label><Input id="sbs-entries-close" type="date" min={a.entriesOpen || undefined} value={a.entriesClose ?? ""} onChange={(e) => setA({ ...a, entriesClose: e.target.value })} /></div>
                  </div>
                  {!dateRangeValid(a.entriesOpen, a.entriesClose) && <p role="alert" className="text-xs text-destructive">Entries cannot close before they open.</p>}
                </div>
                {dayPlanNotice}
              </div>}
            </>
          )}

          {cur === "Seeding" && (
            <>
              <Q t="How do you plan to seed?" h="Seeding decides who is kept apart early. This is only a plan." />
              <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">Provisional while entries are open. No seeds are generated or locked now — at the {isChamps ? "Final Format Review" : "Confirm final format checkpoint"} you'll confirm seeding with the actual entrants before pools, draws or fixtures are made.</div>
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.keys(SEED_LABEL) as SeedMethod[]).map((m) => <Choice key={m} active={a.seeding === m} onClick={() => setA({ ...a, seeding: m })} title={SEED_LABEL[m]} desc={SEED_DESC[m]} />)}
              </div>
              {units.length > 1 && <div className="space-y-2 border-t border-border pt-4">
                <div className="text-sm font-semibold">Category and subcategory exceptions</div>
                {units.map((u) => (
                  <div key={u.key} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-56 truncate">{u.base}</span>
                    <select aria-label={`Seeding for ${u.base}`} className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={a.seedingOverrides?.[u.key] ?? ""}
                      onChange={(e) => { const n = { ...(a.seedingOverrides ?? {}) }; if (e.target.value) n[u.key] = e.target.value as SeedMethod; else delete n[u.key]; setA({ ...a, seedingOverrides: n }); }}>
                      <option value="">Same as tournament{a.seeding ? ` (${SEED_LABEL[a.seeding]})` : ""}</option>
                      {(Object.keys(SEED_LABEL) as SeedMethod[]).map((m) => <option key={m} value={m}>{SEED_LABEL[m]}</option>)}
                    </select>
                  </div>
                ))}
              </div>}
            </>
          )}

          {cur === "Schedule" && (
            <>
              <Q t="How will each stage be scheduled?" h="This is the whole timeline, from Round 1 to the final. Playoffs follow once a category's rounds are done — no separate question needed." />
              <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-1 xl:hidden" role="group" aria-label="Stages & scheduling sections">
                <Button type="button" size="sm" variant={scheduleSection === "settings" ? "default" : "ghost"} aria-pressed={scheduleSection === "settings"} className="flex-1" onClick={() => setScheduleSection("settings")}>Settings</Button>
                <Button type="button" size="sm" variant={scheduleSection === "results" ? "default" : "ghost"} aria-pressed={scheduleSection === "results"} className="flex-1" onClick={() => setScheduleSection("results")}>Results & bookings</Button>
              </div>
              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]" data-testid="schedule-workspace">
              <section className={cn("min-w-0 space-y-5", scheduleSection === "results" && "hidden xl:block")} aria-label="Stage settings" data-testid="schedule-settings">
                <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                  <h3 className="text-sm font-semibold">Stage settings</h3>
                  <p className="text-xs text-muted-foreground">Set match times, rounds and playoffs here. The resulting schedule stays beside them on a wide screen.</p>
                </div>
              <div className="space-y-3 rounded-lg border border-border p-3" aria-label="Scheduling assumptions">
                <div><div className="font-semibold">Match time per slot</div>
                  <p className="text-xs text-muted-foreground">Court-time estimates used by the "Will this round fit?" guide and court planning. Planning only — they don't change scoring or time-capped rules.</p></div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {units.filter((u) => structureSlotTimes(a, u.key).inherited).map((u) => <div key={u.key}><Label>{u.base}</Label>{structureSlotTimes(a, u.key).poolSlots.map((n, i, all) => <div key={i} className="text-sm">{all.length > 1 ? `Pool ${String.fromCharCode(65 + i)}: ` : ""}{n > 0 ? `${n} min` : "Not set"}</div>)}</div>)}
                  {(([["singles", "Court time per Singles match", units.some((u) => u.disc !== "doubles" && !isBellsUnit(u.key) && !structureSlotTimes(a, u.key).inherited)], ["doubles", "Court time per Doubles match", units.some((u) => u.disc === "doubles" && !isBellsUnit(u.key) && !structureSlotTimes(a, u.key).inherited)], ["rest", "Minimum rest for the same player/pair", !managedCourts]]) as Array<["singles" | "doubles" | "rest", string, boolean]>).filter((x) => x[2]).map(([k, lbl]) => (
                    <label key={k} className="space-y-1 text-sm"><span className="block">{lbl}</span>
                      <span className="flex items-center gap-2"><Input type="number" min={0} step={5} className="max-w-[110px]" aria-label={lbl} value={a.scheduling?.[k] || (k !== "rest" ? structureMinutes(k) : "")}
                        onChange={(e) => setA({ ...a, scheduling: { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}), [k]: e.target.value } })} />
                        <span className="text-xs text-muted-foreground">min</span></span></label>
                  ))}
                </div>
                {managedCourts ? <p className="text-xs text-muted-foreground">Rest between a player's games is set once, under Manage → Draw generation → Rest between games.</p> : avoidB2BControl}
                {usesGoBook && <label className="block space-y-1 text-sm"><span className="block font-medium">Block booking name (GoBook)</span>
                  <Input className="max-w-xs" aria-label="Block booking name" placeholder="e.g. Club Championships" value={a.scheduling?.blockName ?? ""}
                    onChange={(e) => setA({ ...a, scheduling: { singles: "", doubles: "", rest: "", ...(a.scheduling ?? {}), blockName: e.target.value } })} />
                  <span className="block text-xs text-muted-foreground">Admin books the tournament's court time in GoBook under exactly this name, as continuous blocks. Fixed-time rounds are then placed only inside those blocks, back-to-back at the match length above.</span>
                  {!!a.scheduling?.blockName?.trim() && !/^\s*club championship/i.test(a.scheduling.blockName) && <span className="block text-xs text-destructive">For now the name must start with "Club Championship" so court bookings can use the block.</span>}
                </label>}
              </div>
                {drawSaved && <>
                <p className="rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-xs" data-testid="schedule-running-note">The draw has been generated. Add or adjust the next round's dates, times and courts here; saving never regenerates or deletes existing games — new rounds' games are drawn from Manage Tournament.</p>
                {renderMainRounds()}
                {tournamentId && <RoundSchedulingEditor clubId={clubId} tournamentId={tournamentId} draftStages={stages} onStagePatch={(id, p) => updStage(id, p as any)} />}
               </>}
              <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">Play by a date: players arrange and book their own match before the deadline. Optional court blocks reserve evenings for players without assigning match times. Scheduled: a set date, time window and courts. Categories progress independently through main rounds. Stage names are a plan; the real rounds come from the format you confirm after registrations close.</div>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="text-sm font-semibold">Should playoff stages be synchronised across the Club Championships?</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Choice active={a.playoffSync === true} onClick={() => setA({ ...a, playoffSync: true })} title="Yes — common playoff dates" desc="Shared playoff stages use one date for every relevant category — e.g. a Semifinals Night and a Finals Day — with courts reserved centrally." />
                  <Choice active={a.playoffSync === false} onClick={() => setA({ ...a, playoffSync: false })} title="No — schedule per category" desc="Each category gets its own playoff dates, deadlines, times and courts." />
                  <Choice active={a.playoffSync === "later"} onClick={() => setA({ ...a, playoffSync: "later" })} title="Decide later" desc="Keep planning; keep playoff dates provisional." />
                </div>
                {a.playoffSync === true && <p className="text-xs text-muted-foreground">Common dates don't mean identical structures: a category starting at quarterfinals plays them before the common Semifinals Night. Categories progress at their own pace and those that finish early wait for the common date.</p>}
              </div>
              {stages.length === 0 && <Button variant="outline" size="sm" onClick={suggestStages}>Suggest a starting plan from your choices</Button>}
              {!drawSaved && renderMainRounds()}
              <TieBreakFields value={a.tieBreaks} onChange={(v) => setA((prev) => ({ ...prev, tieBreaks: v }))} />
              <div className="flex items-center gap-2 rounded-md border-2 border-primary bg-primary/10 px-3 py-2 text-sm font-semibold text-primary" data-testid="playoffs-section"><Trophy className="h-4 w-4" />Playoffs{playoff.choice === "playoffs" && playoffStages.length > 0 ? <span className="font-normal">· {playoffStages.map((x) => x.name).join(" → ")}</span> : null}</div>
              <div className="space-y-3">
                <div className="text-sm font-semibold">Will there be playoffs? <span className="font-normal text-muted-foreground">· {playoff.choice === "none" ? "no playoffs" : playoff.choice === "playoffs" ? "planned below" : "not decided"}{a.playoffSync === true ? " · common dates" : a.playoffSync === false ? " · per category" : a.playoffSync === "later" ? " · synchronisation decided later" : ""}</span></div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Playoff decision">
                  <Button type="button" size="sm" variant={playoff.choice === "none" ? "default" : "outline"} aria-pressed={playoff.choice === "none"} onClick={() => setPlayoff({ choice: "none" })}>{format.kind === "swiss" ? "No playoffs — finish on Swiss standings" : format.kind === "cross" ? "No playoffs — finish on standings" : "No playoffs"}</Button>
                  <Button type="button" size="sm" variant={playoff.choice === "playoffs" ? "default" : "outline"} aria-pressed={playoff.choice === "playoffs"} onClick={() => setPlayoff({ choice: "playoffs" })}>Yes — playoff stages below</Button>
                  {!anyStructurePlayoffs && <Button type="button" size="sm" variant={playoff.choice === "later" ? "default" : "outline"} aria-pressed={playoff.choice === "later"} onClick={() => setPlayoff({ choice: "later" })}>Decide later</Button>}
                </div>
                 {playoff.choice === "later" && <p className="text-xs text-muted-foreground">Left open for now — decide before the final format review. Until then nothing playoff is generated.{playoffStages.length > 0 ? ` Your ${playoffStages.length} planned playoff stage${playoffStages.length === 1 ? "" : "s"} ${playoffStages.length === 1 ? "is" : "are"} kept and will reappear if you choose "Yes — playoff stages below".` : ""}</p>}
                 {playoff.choice === "none" && <p className="text-xs text-muted-foreground">No playoffs — the tournament finishes on the main rounds.{playoffStages.length > 0 ? ` Your ${playoffStages.length} planned playoff stage${playoffStages.length === 1 ? "" : "s"} ${playoffStages.length === 1 ? "is" : "are"} kept and will reappear if you choose "Yes — playoff stages below".` : ""}</p>}
                 {playoff.choice === "playoffs" && <>
                 <p className="text-xs text-muted-foreground">Playoffs don't copy the main-round schedule — pick a method for each.</p>
                 {structurePlayoffs && <p className="text-xs text-muted-foreground" data-testid="structure-playoffs-note">These play-off stages come from Planned playoffs on the structure page — add the dates, times and courts here. To change which rounds a category plays, change it on the structure page.</p>}
                 {bottomHalfUnits.length > 0 && <p className="text-xs text-muted-foreground">Bottom half too: {bottomHalfUnits.map(unitBase).join(", ")} — the lower-half games are played in the same play-off sessions as the matching top-half round.</p>}
                 {playoffStages.length === 0 && <p className="text-xs text-muted-foreground">No playoff stages yet.</p>}
                 {playoffStages.map(renderStage)}
                 {a.createdTournamentId && <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-card p-2" data-testid="stages-save-bar">
                   <Button size="sm" disabled={!serverReady || savingDraft || rowStructureDirty} onClick={() => void saveSetupDraft()}>{savingDraft ? "Saving…" : "Save & update fixtures"}</Button>
                   <span className="text-xs text-muted-foreground">{setupUnsaved ? "Unsaved changes — saves the setup and creates/updates play-off fixtures. Played games, results and bookings are never changed." : "All changes saved."}</span>
                 </div>}
                 <Button variant="outline" size="sm" onClick={() => { const used = playoffStages.filter((x) => !x.unit).map((x) => x.name); const next = PLAYOFF_STAGE_NAMES.find((n) => !used.includes(n)) ?? "Final"; setPlayoff({ choice: "playoffs" }); const ns = newStage(next, "later", "", "playoff"); setStageOpen((o) => ({ ...o, [ns.id]: true })); setStages([...stages, ns]); }}><Plus className="mr-1 h-4 w-4" />Add playoff stage</Button>
                {units.filter((u) => poolRule(u.key).mode !== "none" && playoffStages.some((s) => !s.unit || s.unit === u.key || s.unit === u.key.split("::")[0])).map((u) => {
                 const q = poolQualification(u.key);
                 // First CONFIGURED play-off stage (own stages win, else shared) — never assume Quarterfinals.
                 const ms = milestoneFor(a as any, u.key);
                 const first = ms.label ? { name: ms.label } : null;
                 const field = ms.fieldSize;
                 const expected = Number(a.unitEntries?.[u.key]) || 0;
                 const nPools = expected ? recommendPools(expected, Number(poolRule(u.key).target) || 5).length : 0;
                 return <div key={u.key} className="space-y-1 border-t border-border pt-2 text-xs"><div className="font-medium">{u.base} · {first?.name} qualification</div>
                   <div className="flex flex-wrap items-center gap-2"><Label>Qualifiers from each pool</Label><Input type="number" min={1} className="h-8 w-20" aria-label={`Qualifiers per pool for ${u.base}`} placeholder="Auto" value={q.perPool ?? ""} onChange={(e) => setPoolQualification(u.key, { perPool: e.target.value })} />
                   <Label>Best runners-up</Label><Input type="number" min={0} className="h-8 w-20" aria-label={`Best runners-up for ${u.base}`} placeholder="0" value={q.runnersUp ?? ""} onChange={(e) => setPoolQualification(u.key, { runnersUp: e.target.value })} /></div>
                   <p className="text-muted-foreground">{field ? `${first?.name} needs ${field} qualifiers. ` : ""}{nPools && field ? `${nPools} estimated pools × ${Number(q.perPool) || "?"} per pool + ${Number(q.runnersUp) || 0} best runners-up${Number(q.perPool) ? ` = ${nPools * Number(q.perPool) + (Number(q.runnersUp) || 0)} planned qualifiers` : " (pool count confirmed after entries close)"}. ` : ""}Confirm the actual pool count and field size before the draw.</p>
                   {Number(q.runnersUp) > 0 && <p className="text-destructive">Best runners-up cannot be mapped automatically yet; the playoff stage must be set up after pool play.</p>}
                  </div>;
                })}
                </>}
               </div>
              </section>
              <aside className={cn("min-w-0 space-y-4", scheduleSection === "settings" && "hidden xl:block")} aria-label="Schedule results and bookings" data-testid="schedule-results">
                <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                  <h3 className="text-sm font-semibold">Schedule results</h3>
                  <p className="text-xs text-muted-foreground">Review the timeline, court fit and reservations produced by the settings.</p>
                </div>
              <StageScheduleOverview main={mainStages} playoffs={playoff.choice === "playoffs" ? playoffStages : []} statusOf={stageStatusOf} unitName={stageUnit} dayLabel={fmtDay}
                courtName={(id) => clubCourts.find((c) => c.id === String(id))?.name ?? `Court ${id}`} onJump={jumpToStage}
                capacityText={(id) => { const s = stages.find((x) => x.id === id); const c = s ? capacityOf(s) : null; return c ? `~${c.matches} matches / ${c.slots} slots` : null; }} />
              {renderFieldReview()}
              <ConflictPanel conflicts={conflicts} onResolve={(c, pick) => setA(resolveConflict(a, c, pick) as StepAnswers)} />
              {stages.length > 0 && <div className="space-y-1 border-t border-border pt-3"><div className="text-sm font-semibold">Stage-by-stage plan</div><StageTable stages={stages.filter((s) => s.phase !== "playoff" || playoff.choice === "playoffs")} unitName={stageUnit} when={stageWhen} /></div>}
              {a.planId && <StageCourtBookings key={blockRevision} onChanged={() => setBookingRevision((v) => v + 1)} clubId={clubId} planId={a.planId} label={a.name?.trim() || "Club Championships"} stages={stages.map((x) => ({ ...x, name: `${x.name} (${stageUnit(x.unit)})` }))} courtName={(id) => clubCourts.find((c) => c.id === String(id))?.name ?? `Court ${id}`}
                disabled={stages.some((s) => s.mode === "play_by" && s.courtBlocks !== undefined) && (!a.createdTournamentId || setupUnsaved || stages.some((s) => s.mode === "play_by" && s.courtBlocks?.some((b) => !b.date || !b.from || !b.to || b.from >= b.to || !b.courtIds.length || !s.deadline || b.date > s.deadline)))} />}
              </aside>
              </div>
            </>
          )}

          {cur === "Playoffs" && (
            <>
              {cardStructure && structurePlayoffs
                ? <><Q t="Playoffs" h="Whether a category has playoffs, and which rounds, is chosen once in Tournament structure. This page only uses that choice — add the pairing, date, time and courts for each round below." />
                  <Button type="button" size="sm" variant="outline" onClick={() => go("Structure")}>Change playoffs in Tournament structure</Button></>
                : <Q t="Will there be playoffs?" h="Playoffs follow your planned format. Categories inherit the tournament plan unless you choose an exception below. Planning only — no draw or fixtures are made, and this is revisited at Confirm final format." />}
              {!cardStructure && <PlayoffFields value={playoff} onChange={setPlayoff} format={format.kind} laterLocked={anyStructurePlayoffs} />}
              {cardStructure && units.map((u) => {
                const p = playoffFor(u.key);
                const pools = rowStages(a, u.key)[0]?.pools ?? 1;
                const places = 2 ** p.rounds * (bottomHalfUnits.includes(u.key) ? 2 : 1);
                return <section key={u.key} aria-label={`Play-offs for ${u.base}`} className="space-y-3 border-b border-border py-3">
                  <h3 className="text-sm font-semibold">{u.base} · {pools} pool{pools === 1 ? "" : "s"}</h3>
                  {structurePlayoffs
                    ? <p className="text-sm" data-testid="structure-playoff-summary"><span className={structurePlayoffs[u.key]?.length ? "font-medium text-foreground" : "text-muted-foreground"}>{formatFor(u.key).kind === "knockout" ? "Knockout rounds (no separate playoffs)" : structurePlayoffSummary(structurePlayoffs[u.key], bottomHalfUnits.includes(u.key))}</span><span className="text-muted-foreground"> · chosen in Tournament structure</span></p>
                    : <PlayoffFields value={p} onChange={(patch) => setPlayoffOverride(u.key, patch)} format={formatFor(u.key).kind} laterLocked={playoffLaterLocked(structurePlayoffs, u.key)} />}
                  {!structurePlayoffs && pools > 1 && p.choice === "playoffs" && <div className="space-y-2 text-xs">
                    <p>{pools} pools · {places} places in {playoffText(p)}{bottomHalfUnits.includes(u.key) ? " (top and bottom half)" : ""} · selected in Tournament structure.</p>
                  </div>}
                </section>;
              })}
              {playoffStages.length > 0 && <div className="space-y-3 border-t border-border pt-4" data-testid="playoff-round-cards">
                <div className="text-sm font-semibold">Play-off rounds · who plays whom and when</div>
                <p className="text-xs text-muted-foreground">Choose the pairing for each round and give it a date, time and courts. The fixture list then shows each game with its description (e.g. "Pool A #1 v Pool B #2"), ready to move.</p>
                {structurePlayoffs && <p className="text-xs text-muted-foreground">These rounds come from Planned playoffs on the structure page — add the dates, times and courts here. To change which rounds a category plays, change it on the structure page.</p>}
                {playoffStages.map((s) => renderStage(s, playoffStages.indexOf(s)))}
              </div>}
              <TieBreakFields value={a.tieBreaks} onChange={(v) => setA((prev) => ({ ...prev, tieBreaks: v }))} />
              {!cardStructure && units.length > 1 && <div className="space-y-3 border-t border-border pt-4">
                <div className="text-sm font-semibold">Category and subcategory exceptions</div>
                <p className="text-xs text-muted-foreground">Leave a group on the tournament plan, or give it its own playoff structure.</p>
                {cats.map((cat) => {
                  const subs = units.filter((u) => u.key.startsWith(`${cat}::`));
                  const catUnits = units.filter((u) => u.key === cat || u.key.startsWith(`${cat}::`));
                  return <div key={cat} className="space-y-2 rounded-lg border border-border p-3">
                    <div className="text-sm font-semibold">{cat}</div>
                    {subs.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Category default:</span>
                      <Button type="button" size="sm" variant={!a.playoffOverrides?.[cat] ? "default" : "outline"} onClick={() => setPlayoffOverride(cat, null)}>Inherit tournament</Button>
                      <Button type="button" size="sm" variant={a.playoffOverrides?.[cat] ? "default" : "outline"} onClick={() => setPlayoffOverride(cat, {})}>Change category</Button>
                    </div>}
               {units.filter((u) => poolRule(u.key).mode !== "none" && playoffFor(u.key).choice === "playoffs").map((u) => {
                 const q = poolQualification(u.key);
                 return <div key={u.key} className="space-y-1 border-t border-border pt-2 text-xs"><div className="font-medium">{u.base} · Pool qualification for {playoffText(playoffFor(u.key))} ({2 ** playoffFor(u.key).rounds} places)</div>
                   <div className="flex flex-wrap items-center gap-2"><Label>Qualifiers from each pool</Label><Input type="number" min={1} className="h-8 w-20" aria-label={`Qualifiers per pool for ${u.base}`} placeholder="Auto" value={q.perPool ?? ""} onChange={(e) => setPoolQualification(u.key, { perPool: e.target.value })} /><Label>Best runners-up</Label><Input type="number" min={0} className="h-8 w-20" aria-label={`Best runners-up for ${u.base}`} placeholder="0" value={q.runnersUp ?? ""} onChange={(e) => setPoolQualification(u.key, { runnersUp: e.target.value })} /></div>
                   <p className="text-muted-foreground">Actual pool count and qualifying field are checked at Generate draw & fixtures.</p>
                   {Number(q.runnersUp) > 0 && <p className="text-destructive">Best runners-up require manual playoff setup after pool play.</p>}
                 </div>;
               })}
                    {subs.length > 0 && a.playoffOverrides?.[cat] && <PlayoffFields value={a.playoffOverrides[cat]} onChange={(patch) => setPlayoffOverride(cat, patch)} format={formatFor(cat).kind} laterLocked={playoffLaterLocked(structurePlayoffs, cat)} />}
                    {catUnits.map((u) => <div key={u.key} className="space-y-2 border-t border-border pt-2">
                      <div className="text-xs font-medium">{subs.length ? u.base.split(" › ").slice(1).join(" › ") : u.base} · {playoffDetail(playoffFor(u.key), formatFor(u.key).kind, koPath(u.key))}</div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant={!a.playoffOverrides?.[u.key] ? "default" : "outline"} onClick={() => setPlayoffOverride(u.key, null)}>Inherit {subs.length ? "category" : "tournament"}</Button>
                        <Button type="button" size="sm" variant={a.playoffOverrides?.[u.key] ? "default" : "outline"} onClick={() => setPlayoffOverride(u.key, {})}>Change this {subs.length ? "subcategory" : "category"}</Button>
                      </div>
                      {a.playoffOverrides?.[u.key] && <PlayoffFields value={a.playoffOverrides[u.key]} onChange={(patch) => setPlayoffOverride(u.key, patch)} format={formatFor(u.key).kind} laterLocked={playoffLaterLocked(structurePlayoffs, u.key)} />}
                    </div>)}
                  </div>;
                })}
              </div>}
              <div className="rounded-lg border border-accent bg-accent/30 p-3 text-sm">
                <div className="flex items-center gap-1.5 font-semibold"><Lightbulb className="h-4 w-4 text-primary" />SquashHub Tip <span className="text-xs font-normal text-muted-foreground">(advice only{provisional ? " · provisional" : ""})</span></div>
                <p className="mt-1">{knownField ? `${entryCount} selected ${pairMode ? "entries (pairs count as one)" : "players"}${provisional ? " (some are not placed yet)" : ""}` : `${fieldCount || "No"} estimated entries${pickIds.length ? `, including ${pickIds.length} picked so far` : ""}`} across {units.length} group{units.length === 1 ? "" : "s"}.</p>
                {units.filter((u) => playoffActive(u.key)).map((u) => {
                  const p = playoffFor(u.key); const picked = groupCount(u.key);
                  const count = knownField && !provisional ? picked : units.length === 1 ? fieldCount : null;
                  const needed = 2 ** p.rounds;
                  const suggested = count !== null && u.disc !== "doubles" ? count >= 8 ? "Quarterfinals + Semifinals + Final" : count >= 4 ? "Semifinals + Final" : count >= 2 ? "Final only" : "No playoff bracket yet" : null;
                  return <p key={u.key} className="mt-1 text-xs">{u.base}: {knownField && !provisional ? `${picked} selected ${u.disc === "doubles" ? "players (pair count not yet confirmed)" : "players"}` : `${picked} selected players${count ? `; about ${count} estimated entries` : `; group total unknown (overall estimate: ${fieldCount})`} (provisional)`}; {playoffText(p)} needs {needed} qualifying {u.disc === "doubles" ? "pairs" : "players"}{count !== null && u.disc !== "doubles" && count < needed ? " — fewer currently indicated, so a smaller bracket may suit better" : ""}.{suggested && ` A simple ${knownField && !provisional ? "field-size suggestion" : "provisional suggestion"} is ${suggested}.`}</p>;
                })}
                {plannedPlayoffMatches > 0 && <p className="mt-2">Those stages would add at least {plannedPlayoffMatches} match{plannedPlayoffMatches === 1 ? "" : "es"}. {capacityEstimateValid && courtsOk && daysOk ? `At an illustrative ${units.some((u) => (scoringFor(u.key) ?? scoring)?.mode === "standard" && playoffActive(u.key)) ? "35 min (best of 3) / 55 min (best of 5) for standard matches, or the chosen Bells slot time" : "chosen Bells slot time"}, the playoff matches alone use about ${Math.round(playoffMinutes / 60 * 10) / 10} of ${Math.round(courtHours * 10) / 10} available court-hours across ${a.days.length} day${a.days.length === 1 ? "" : "s"}. ${playoffMinutes <= courtHours * 60 ? "They appear to fit by total court time, subject to the full schedule." : "They exceed the available court time on this rough estimate."}` : "Complete the match duration and court times for a rough fit check."}</p>}
                <p className="mt-2 text-xs text-muted-foreground">Pool games, rest, changeovers, actual match lengths, fixed court slots and simultaneous groups are not included. Dates, courts or entry counts may change; review this advice again when actual entries are known. Your choice is never blocked by this tip.</p>
              </div>
            </>
          )}

          {cur === "Summary" && (
            <>
              <Q t="Here's what we know so far" h="Check it over. Tap Edit on any part to change it." />
              {handoverPanel("top")}
              <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Tournament" onEdit={() => go("Basics")}>{a.name || "Unnamed"} · {ownerText}{isChamps && ` · ${periodText}`}</SummaryRow>
              <SummaryRow icon={<Users className="h-4 w-4" />} label="Organiser" onEdit={() => go("Basics")}>{a.organiser?.name ?? "No organiser selected"}</SummaryRow>
              {isChamps ? <SummaryRow icon={<Users className="h-4 w-4" />} label="Expected entries (provisional)" onEdit={() => go("Guide")}>
                <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">about {a.unitEntries?.[u.key] || "?"}</span></li>)}</ul>
              </SummaryRow> : <SummaryRow icon={<Users className="h-4 w-4" />} label={knownField ? "Players" : "Expected entries"} onEdit={() => go(knownField ? "Pick" : cardStructure ? "Structure" : "Entries")}>{knownField ? `${pickIds.length} picked (exact)` : `About ${expectedTotal || "?"} (estimate)`}</SummaryRow>}
              <SummaryRow icon={<Trophy className="h-4 w-4" />} label="What will be played" onEdit={() => go("What")}>{a.playType ? PLAY_LABEL[a.playType] : "Not chosen"}</SummaryRow>
              <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Match format" onEdit={() => go("Match")}>
                <div>{scoring ? scoringText(scoring) : "Not chosen"}{units.length > 0 && <span className="text-muted-foreground"> · {validOverrides.length ? "tournament default" : "all groups"}</span>}</div>
                {validOverrides.length > 0 && <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">{scoringText(scoringFor(u.key) ?? DEFAULT_SCORING)}</span></li>)}</ul>}
              </SummaryRow>
              <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Planned competition format" onEdit={() => go("Format")}>
                <div>{formatDetail(format)}{units.length > 0 && <span className="text-muted-foreground"> · {formatExceptions.length ? "tournament default" : "all groups"}</span>}</div>
                {formatExceptions.length > 0 && <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">{formatDetail(formatFor(u.key))}</span></li>)}</ul>}
              </SummaryRow>
              <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Seeding (provisional)" onEdit={() => go("Seeding")}>
                <div>{cardStructure ? "Set per category" : (a.seeding ? SEED_LABEL[a.seeding] : "Not chosen")}{units.length > 0 && <span className="text-muted-foreground"> · {cardStructure ? "from Tournament structure" : seedExceptions.length ? "tournament default" : "all groups"}</span>}</div>
                {(cardStructure || seedExceptions.length > 0) && <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">{seedFor(u.key) ? SEED_LABEL[seedFor(u.key)!] : "Not chosen"}</span></li>)}</ul>}
                <span className="text-xs text-muted-foreground">No seeds are generated or locked now.</span>
              </SummaryRow>
              <SummaryRow icon={<ShieldCheck className="h-4 w-4" />} label={isChamps ? "Final Format Review (future checkpoint)" : "Confirm final format (future checkpoint)"} onEdit={() => go("Format")}>
                <span className="text-muted-foreground">Required after registrations close. You will review:</span>
                <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                  <li>Actual entrants per category/subcategory</li>
                  <li>Planned competition format — confirm or reconsider</li>
                  <li>Pool / draw / Swiss structure</li>
                  <li>Seeding</li>
                  {isChamps ? <li>Where the playoff phase begins per category</li> : <li>Playoffs</li>}
                  <li>Dates, courts{isChamps ? " and the stage-by-stage schedule" : ""}</li>
                </ul>
                <span className="text-muted-foreground">SquashHub may suggest alternatives but never changes your choices automatically. Pools, draws and fixtures are made only after you confirm. Not active in this beta.</span>
              </SummaryRow>
              {!isChamps && <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Playoffs" onEdit={() => go("Playoffs")}>
                <div>{playoffDetail(playoff, format.kind)}{units.length > 0 && <span className="text-muted-foreground"> · {playoffExceptions.length ? "tournament default" : "all groups"}</span>}</div>
                {playoffExceptions.length > 0 && <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">{playoffDetail(playoffFor(u.key), formatFor(u.key).kind, koPath(u.key))}</span></li>)}</ul>}
                {provisional && <span className="text-xs text-muted-foreground">Recommendations provisional until entries are known.</span>}
              </SummaryRow>}
              <SummaryRow icon={<Tags className="h-4 w-4" />} label="Categories" onEdit={() => go("Categories")}>
                <ul className="space-y-0.5">{cats.map((c, i) => {
                  const subs = (a.subcats[c] ?? []).map((s) => s.trim()).filter(Boolean);
                  return <li key={i}>{categoryDisplayName(a, c)}{subs.length > 0 ? <span className="text-muted-foreground"> — {subs.map((x) => `${x} ${discText(`${c}::${x}`)}`).join(", ")}</span> : <span className="text-muted-foreground"> — {discText(c)}</span>}</li>;
                })}</ul>
              </SummaryRow>
              {dblUnits.length > 0 && <SummaryRow icon={<Users className="h-4 w-4" />} label="Doubles partners" onEdit={() => go("Partners")}>
                <ul className="space-y-0.5">{dblUnits.map((u) => <li key={u.key}>{u.base}: <span className="text-muted-foreground">{partnerOf(u.key) ? PARTNER_LABEL[partnerOf(u.key)!] : "Not chosen"}</span></li>)}<li>A player may register both partners: <span className="text-muted-foreground">{ruleAnswer(a.doublesEntry ?? null)}</span></li></ul>
              </SummaryRow>}
              <SummaryRow icon={<UserPlus className="h-4 w-4" />} label="How players join" onEdit={() => go("Players")}>{a.source ? SOURCE_LABEL[a.source] : "Not chosen"}</SummaryRow>
              <SummaryRow icon={<ShieldCheck className="h-4 w-4" />} label="Who may enter" onEdit={() => go("Eligibility")}>
                <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.label}: <span className="text-muted-foreground">{eligText(u.key)}</span></li>)}</ul>
              </SummaryRow>
              {pickIds.length > 0 && <SummaryRow icon={<Users className="h-4 w-4" />} label={pairMode ? "Selected & paired players" : "Picked players"} onEdit={() => go("Pick")}>
                <ul className="space-y-0.5">{pickIds.filter((id) => placesFor(id).some((k) => !adminPairKeys.has(k)) || placesFor(id).length === 0).map((id) => <li key={id}>{memberName(id)} <span className="text-muted-foreground">— {placesFor(id).filter((k) => !adminPairKeys.has(k)).map(unitLabel).join(", ") || "Not placed yet"}</span></li>)}</ul>
                {adminPairUnits.map((u) => pairsFor(u.key).length > 0 || unpairedIn(u.key).length > 0 ? (
                  <ul key={u.key} className="mt-1 space-y-0.5">
                    {pairsFor(u.key).map(([x, y]) => <li key={x + y}>{memberName(x)} &amp; {memberName(y)} <span className="text-muted-foreground">— {u.label} (pair)</span></li>)}
                    {unpairedIn(u.key).map((id) => <li key={id} className="text-destructive">{memberName(id)} — {u.label}: not paired yet</li>)}
                  </ul>
                ) : null)}
              </SummaryRow>}
              {selfEntry && <SummaryRow icon={<Mail className="h-4 w-4" />} label="Invitations" onEdit={() => go("Invites")}>{a.invite ? INVITE_LABEL[a.invite] : "Not chosen"} <span className="text-muted-foreground">· not sent</span></SummaryRow>}
              {(selfEntry || notifyOnly) && <SummaryRow icon={<MessageSquare className="h-4 w-4" />} label={notifyOnly ? "Entry notification" : "Messaging"} onEdit={() => go("Messaging")}><b>{notifyOnly ? "Participation notification" : "Invitation"}</b> · {msgSummary}{notifyOnly && fee.has ? " · includes amount due and Pay now" : ""} <span className="text-muted-foreground">· setup only, not sent{notifyOnly ? " · no invitation needed, players are entered by you" : ""}</span><div className="text-xs">WhatsApp group: {waUrl ? `group link configured · ${wa.include ? "join link included in messages" : "link not included in messages"}` : wa.use === false ? "none" : "not set"}</div><div className="text-xs">Draw notifications: {a.drawNotify === false ? "Off" : a.drawNotify === "auto" ? "Automatic (once per confirmed match)" : "Prompt me to send (each newly confirmed match)"}</div><div className="text-xs">After-match notifications: {am.on === null ? "not set (existing default: email after every match)" : am.on ? `On · ${am.channels.filter((c) => chAvail(c as Channel)).map((c) => ({ in_app: "In-app", email: "Email", whatsapp: "WhatsApp", sms: "SMS" } as Record<string, string>)[c]).join(" + ") || "no channel"}${am.scope === "playoffs" ? " · playoffs only" : ""}` : "Off"}</div></SummaryRow>}
              {(() => {
                // Shown value: organiser's choice → stored value when editing → OFF for new tournaments.
                const isNew = !a.createdTournamentId && !tournamentId;
                const shown: boolean | null = a.ladderAffects ?? (isNew ? false : clubLadder.stored ?? null);
                return (
                  <div className="rounded-md border p-3 space-y-2" data-testid="ladder-affects-setting">
                    <div className="flex items-center gap-2 text-sm font-medium"><Trophy className="h-4 w-4" /> Affect club ladder</div>
                    {!clubLadder.allowed && <p className="text-xs text-muted-foreground">Your club's ladder settings don't let tournament results move the ladder, so this tournament can't move it either. Change that in the club ladder settings first.</p>}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Choice active={shown === false} onClick={() => setA({ ...a, ladderAffects: false })} title="No — leave the ladder alone" desc="Results count for this tournament only. The club ladder doesn't change." />
                      <Choice active={shown === true} onClick={() => { if (clubLadder.allowed) setA({ ...a, ladderAffects: true }); }} title="Yes — results move the ladder" desc={clubLadder.allowed ? "Each confirmed singles result between two ranked club members moves the ladder, using the club's normal ladder rules and approval setting." : "Not available: the club ladder settings don't allow this."} />
                    </div>
                    {shown === null && <p className="text-xs text-muted-foreground">Currently: uses the club ladder setting ({clubLadder.allowed ? "results move the ladder" : "ladder not affected"}). Pick an option to set it for this tournament.</p>}
                  </div>
                );
              })()}
              <SummaryRow icon={<Wallet className="h-4 w-4" />} label="Fees & Payment" onEdit={() => go("Fees")}>
                {fee.has ? <ul className="space-y-0.5">{units.map((u) => <li key={u.key}>{u.label}: <span className="text-muted-foreground">{feeUnitText(u)}</span></li>)}</ul> : feeSummary}
                {dblUnits.length > 0 && <ul className="space-y-0.5"><li>One player may pay for both: <span className="text-muted-foreground">{ruleAnswer(fee.doublesCover)}</span></li></ul>}
                <ul className="space-y-0.5"><li>Fee due: <span className="text-muted-foreground">{fee.has ? "Yes" : fee.has === false ? "No" : "Not chosen"}</span></li>{fee.has && <li>Charged: <span className="text-muted-foreground">{fee.basis === "per_player" ? `Once per player${feeAmountsVary ? (fee.mixedRule === "highest" ? " · highest category fee" : fee.mixedRule === "first" ? " · first category fee" : " · rule needed") : ""}` : fee.basis === "per_category" ? "Per category entered" : fee.basis === "tiered" ? `Package price · ${tiersFromFee(fee.amount, fee.tiers) ? tierSummary(tiersFromFee(fee.amount, fee.tiers)!, (c) => `R${c / 100}`) : "prices needed"}` : "Needs confirmation"}</span></li>}{fee.has && <li>Payment required to confirm entry: <span className="text-muted-foreground">{fee.confirmNeedsPay === true ? "Yes — unpaid entries stay unconfirmed" : fee.confirmNeedsPay === false ? "No — entries are confirmed; the fee stays outstanding until paid" : "Not chosen"}</span></li>}</ul>
                {fee.has && <ul className="space-y-0.5"><li>Accepted methods: <span className="text-muted-foreground">{methodText}</span></li>{showPick && <li>Picked entrants: <span className="text-muted-foreground">{autoEnter ? "Entered · Payment outstanding (admin selection never marks paid)" : "Invited · fee raised only when they confirm"}</span></li>}</ul>}
                <span className="text-muted-foreground"> · setup only, no payments taken</span>
              </SummaryRow>
              {isChamps && <SummaryRow icon={<Trophy className="h-4 w-4" />} label="Rounds → playoffs (provisional)" onEdit={() => go("Schedule")}>
                <div className="text-muted-foreground">Playoffs follow each category's planned rounds in the stage sequence.</div>
                <div>Playoff dates: <span className="text-muted-foreground">{a.playoffSync === null || a.playoffSync === undefined ? "Not chosen" : a.playoffSync === "later" ? "Decide later" : a.playoffSync ? `Synchronised across the championships` : "Scheduled separately per category"}</span></div>
              </SummaryRow>}
              {isChamps && <SummaryRow icon={<CalendarDays className="h-4 w-4" />} label="Stage plan (provisional)" onEdit={() => go("Schedule")}>
                <StageTable stages={stages} unitName={stageUnit} when={stageWhen} />
                <span className="text-xs text-muted-foreground">Deadlines and sessions attach to real fixtures only after the Final Format Review. Each category progresses on its own.</span>
              </SummaryRow>}
              {!isChamps && <SummaryRow icon={<CalendarDays className="h-4 w-4" />} label="Tournament dates" onEdit={() => go(managedCourts ? "Basics" : "Dates")}>{managedCourts ? `${fmtDay(eventRange.start)} – ${fmtDay(eventRange.end)}` : a.days.map((d) => fmtDay(d.date)).join(", ")}</SummaryRow>}
              {!isChamps && !managedCourts && <SummaryRow icon={<MapPin className="h-4 w-4" />} label="Venue & courts" onEdit={() => go("Courts")}>
                <ul className="space-y-0.5">{a.days.map((d, i) => (
                  <li key={i}>{fmtDay(d.date)}: {d.venue}, {d.courts} court{Number(d.courts) === 1 ? "" : "s"}{courtNames(d) && ` (${courtNames(d)})`}, {d.windows.map((w) => `${w.from}–${w.to}`).join(" & ")}</li>
                ))}</ul>
              </SummaryRow>}
              {!isChamps && managedCourts && dayPlanNotice}
              <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm font-medium">
                SquashHub now knows your {knownField ? "players" : "expected entries"}, categories, who may enter, dates{managedCourts ? ". Court allocation follows in Manage Tournament." : " and available court time."}
                {!knownField && <span className="block text-xs font-normal text-muted-foreground">The field is provisional until entries close.</span>}
              </div>
              {!isChamps && tipReady && (
                <div className="rounded-lg border border-accent bg-accent/30 p-3 text-sm">
                  <div className="flex items-center gap-1.5 font-semibold"><Lightbulb className="h-4 w-4 text-primary" />SquashHub Tip <span className="text-xs font-normal text-muted-foreground">(advice only)</span></div>
                  <p className="mt-1">Based on what you've entered so far, a round-robin format may be practical. We'll help you confirm the format in the next steps.</p>
                  <p className="mt-1 text-xs text-muted-foreground">You have about {Math.round(courtHours * 10) / 10} court-hours over {a.days.length} day{a.days.length === 1 ? "" : "s"} for {knownField ? "" : "about "}{fieldCount} {a.playType === "doubles" ? "entries" : "players"} in {units.length} group{units.length === 1 ? "" : "s"}. We haven't worked out how many matches fit yet.</p>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border p-3 opacity-70">
                <div><div className="text-sm font-semibold">Next: Help me choose the format</div><div className="text-xs text-muted-foreground">Coming soon — not available in this version.</div></div>
                <Button size="sm" disabled><Lock className="mr-1 h-4 w-4" />Coming soon</Button>
              </div>
              {handoverPanel("bottom")}
            </>
          )}

          {cur !== "Summary" && !canNext && (
            <div role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
              <div className="font-semibold">Next is not available yet:</div>
              {cur === "Pick" && pickProblems.length
                ? <ul className="ml-4 list-disc">{pickProblems.slice(0, 12).map((p, i) => <li key={i}>{p}</li>)}{pickProblems.length > 12 && <li>…and {pickProblems.length - 12} more</li>}</ul>
                : cur === "Schedule" && scheduleProblems.length
                ? <ul className="ml-4 list-disc">{scheduleProblems.map((p, i) => <li key={i}>{p}</li>)}</ul>
                : cardStructure && (cur === "Structure" || cur === "StructureReview")
                ? <ul className="ml-4 list-disc">
                    {rowStructureDirty && <li>Save the structure first.</li>}
                    {cardStructureIssues(a).slice(0, 12).map((p, i) => <li key={i}>{p.replace(/::/g, " – ")}</li>)}
                  </ul>
                : <p>Complete the required choices on this step ({STEP_LABEL[cur]}).</p>}
            </div>
          )}
          {cur !== "Summary" && (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <Button variant="outline" size="sm" className="min-h-10 min-w-24" disabled={step === 0 || rowStructureDirty} onClick={() => setStep(skipStep(steps, step, -1, noPlayoffsPlanned ? ["Playoffs"] : []))}><ChevronLeft className="mr-1 h-4 w-4" />Back</Button>
              <div className="flex items-center gap-2">
                {a.createdTournamentId && (
                  <Button size="sm" className={"min-h-10 min-w-40 font-semibold shadow-sm " + (setupUnsaved ? "ring-2 ring-primary/50" : "")} disabled={!serverReady || savingDraft || rowStructureDirty} onClick={() => void saveSetupDraft()}>
                    {savingDraft ? "Saving…" : <><Save className="mr-1 h-4 w-4" />{setupUnsaved ? "Save & update fixtures •" : "Save & update fixtures"}</>}
                  </Button>
                )}
                <Button size="sm" className="min-h-10 min-w-24" disabled={!canNext} onClick={() => setStep(skipStep(steps, step, 1, noPlayoffsPlanned ? ["Playoffs"] : []))}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </CardContent></Card>
      </div>

      {/* growing tree */}
      <aside aria-label="Your tournament so far" className="tournament-setup-summary min-w-0 rounded-lg border border-border bg-muted/40 p-4">
        <h2 className="mb-3 border-b border-border pb-3 text-sm font-semibold text-foreground">Your tournament so far</h2>
        {a.name?.trim() && <div className="mb-2 text-base font-semibold leading-snug">{a.name}</div>}
        {a.scope && <button type="button" onClick={() => go("Basics")} className="mb-2 block rounded px-1 text-left text-xs text-muted-foreground hover:bg-muted">{ownerText}</button>}
        <TreeNode icon={<Trophy className="h-4 w-4" />} title={a.kind === "once_off" ? "Once-off / weekend" : a.kind === "period" ? "Club Championships (over a period)" : "Type not chosen"} onClick={() => go("Type")}>
          {a.kind && (
            <>
              {isChamps && basicsOk && <TreeNode icon={<CalendarDays className="h-4 w-4" />} title={periodText} onClick={() => go("Basics")} />}
              {isChamps && champsEstimate > 0 && <TreeNode icon={<Users className="h-4 w-4" />} title={`~${champsEstimate} expected entries${champsActual > 0 ? ` · ${champsActual} actual` : ""}`} onClick={() => go("Guide")}>
                {units.map((u) => {
                  const act = guideCounts[u.key]?.total ?? 0;
                  return <TreeLeaf key={u.key}>{u.base}: <span className="text-muted-foreground">~{a.unitEntries?.[u.key] || "?"} expected{act > 0 ? ` · ${act} actual` : ""}</span></TreeLeaf>;
                })}
              </TreeNode>}
              {!isChamps && entriesOk && <TreeNode icon={<Users className="h-4 w-4" />} title={`~${expectedTotal} entries`} onClick={() => go(cardStructure ? "Structure" : "Entries")} />}
              {playOk && <TreeNode icon={<Trophy className="h-4 w-4" />} title={PLAY_LABEL[a.playType!]} onClick={() => go("What")} />}
              {scoring && <TreeNode icon={<Trophy className="h-4 w-4" />} title={scoringText(scoring)} onClick={() => go("Match")}>
                {validOverrides.length > 0 && units.map((u) => <TreeLeaf key={u.key}><Button type="button" variant="link" size="sm" className="h-auto p-0 text-left text-xs" onClick={() => go("Overrides")}>{u.base}: {scoringText(scoringFor(u.key) ?? DEFAULT_SCORING)}</Button></TreeLeaf>)}
              </TreeNode>}
              {(format.kind || formatExceptions.length > 0) && <TreeNode icon={<Trophy className="h-4 w-4" />} title={cardStructure ? "Formats by division" : `Format: ${formatDetail(format)}`} onClick={() => go("Format")}>
                {formatExceptions.length > 0 && units.map((u) => <TreeLeaf key={u.key}><Button type="button" variant="link" size="sm" className="h-auto p-0 text-left text-xs" onClick={() => go("Format")}>{u.base}: {formatDetail(formatFor(u.key))}</Button></TreeLeaf>)}
                <TreeLeaf><span className="text-muted-foreground">Confirm final format after entries close</span></TreeLeaf>
              </TreeNode>}
              {a.seeding && <TreeNode icon={<Trophy className="h-4 w-4" />} title={`Seeding: ${SEED_LABEL[a.seeding]} (provisional)`} onClick={() => go("Seeding")}>
                {seedExceptions.map((u) => <TreeLeaf key={u.key}>{u.base}: <span className="text-muted-foreground">{seedFor(u.key) ? SEED_LABEL[seedFor(u.key)!] : "not chosen"}</span></TreeLeaf>)}
              </TreeNode>}
              {isChamps && stages.length > 0 && <TreeNode icon={<CalendarDays className="h-4 w-4" />} title={`${stages.length} stage${stages.length === 1 ? "" : "s"} planned`} onClick={() => go("Schedule")}>
                {stages.map((s) => <TreeLeaf key={s.id}>{stageUnit(s.unit)} · {s.name || "Unnamed"}<span className="block text-muted-foreground">{stageWhen(s)}</span></TreeLeaf>)}
              </TreeNode>}
              {!isChamps && <TreeNode icon={<Trophy className="h-4 w-4" />} title={`Playoffs: ${playoffDetail(playoff, format.kind)}`} onClick={() => go("Playoffs")}>
                {playoffExceptions.length > 0 && units.map((u) => <TreeLeaf key={u.key}><Button type="button" variant="link" size="sm" className="h-auto p-0 text-left text-xs" onClick={() => go("Playoffs")}>{u.base}: {playoffDetail(playoffFor(u.key), formatFor(u.key).kind, koPath(u.key))}</Button></TreeLeaf>)}
              </TreeNode>}
              {cats.length > 0 && (
                <TreeNode icon={<Tags className="h-4 w-4" />} title="Categories" onClick={() => go("Categories")}>
                  {cats.map((c, i) => {
                    const subs = (a.subcats[c] ?? []).map((s) => s.trim()).filter(Boolean);
                    return (
                      <TreeLeaf key={i}>
                        <button type="button" onClick={() => go("Subcategories")} className="rounded px-1 hover:bg-muted">{categoryDisplayName(a, c)}{subs.length === 0 && <span className="text-muted-foreground"> · {discText(c)}</span>}</button>
                        {subs.length > 0 && (
                          <div className="ml-3 mt-0.5 space-y-0.5 border-l border-border pl-2">
                            {subs.map((s, j) => <TreeLeaf key={j}>{s} <span className="text-muted-foreground">{discText(`${c}::${s}`)}</span></TreeLeaf>)}
                          </div>
                        )}
                      </TreeLeaf>
                    );
                  })}
                </TreeNode>
              )}
              {a.source && (
                <TreeNode icon={<UserPlus className="h-4 w-4" />} title={a.source === "select" ? `Picked players${pickIds.length ? ` (${pickIds.length})` : ""}` : a.source === "self" ? "Self-entry" : `Picked + self-entry${pickIds.length ? ` (${pickIds.length} picked)` : ""}`} onClick={() => go("Players")}>
                  {units.map((u) => <TreeLeaf key={u.key}><button type="button" onClick={() => go("Eligibility")} className="rounded px-1 hover:bg-muted">{u.label}</button><span className="block pl-1 text-muted-foreground">{eligText(u.key)}</span></TreeLeaf>)}
                  {selfEntry && <TreeLeaf><button type="button" onClick={() => go("Invites")} className="rounded px-1 hover:bg-muted">Invites: {a.invite ? INVITE_LABEL[a.invite] : "not chosen"} (not sent)</button></TreeLeaf>}
                  {(selfEntry || notifyOnly) && <TreeLeaf><button type="button" onClick={() => go("Messaging")} className="rounded px-1 hover:bg-muted">{notifyOnly ? "Entry notification" : "Message"}: {msgSummary}</button></TreeLeaf>}
                </TreeNode>
              )}
              {dblUnits.length > 0 && dblUnits.some((u) => partnerOf(u.key)) && (
                <TreeNode icon={<Users className="h-4 w-4" />} title="Doubles partners" onClick={() => go("Partners")}>
                  {dblUnits.map((u) => <TreeLeaf key={u.key}>{u.base}: <span className="text-muted-foreground">{partnerOf(u.key) ? PARTNER_LABEL[partnerOf(u.key)!] : "not chosen"}</span></TreeLeaf>)}
                  <TreeLeaf>A player may register both partners: <span className="text-muted-foreground">{ruleAnswer(a.doublesEntry ?? null)}</span></TreeLeaf>
                </TreeNode>
              )}
              {(fee.has !== null || dblUnits.length > 0) && (
                <TreeNode icon={<Wallet className="h-4 w-4" />} title={`Fees: ${feeSummary}`} onClick={() => go("Fees")}>
                  {fee.has && units.map((u) => <TreeLeaf key={u.key}>{u.base}: <span className="text-muted-foreground">{feeUnitText(u)}</span></TreeLeaf>)}
                  {dblUnits.length > 0 && <TreeLeaf>One player may pay for both: <span className="text-muted-foreground">{ruleAnswer(fee.doublesCover)}</span></TreeLeaf>}
                </TreeNode>
              )}
              {a.days.some((d) => d.date) && (
                <TreeNode icon={<CalendarDays className="h-4 w-4" />} title={`${a.days.length} day${a.days.length === 1 ? "" : "s"}`} onClick={() => go("Dates")}>
                  {a.days.map((d, i) => (
                    <TreeLeaf key={i}>
                      {fmtDay(d.date)}
                      {d.courts && <span className="block text-muted-foreground">{d.venue} · {d.courts} courts {d.windows.filter((w) => w.from && w.to).map((w) => `${w.from}–${w.to}`).join(", ")}</span>}
                    </TreeLeaf>
                  ))}
                </TreeNode>
              )}
            </>
          )}
        </TreeNode>
        {(a.kind || a.entries) && (
          <Button variant="ghost" size="sm" className="mt-3 text-xs" onClick={() => { setA(EMPTY); go("Type"); }}>Start over</Button>
        )}
      </aside>
    </div>
  );
}

/** Solid colour-block section heading (Invitation / WhatsApp group / Draw / After-match). */
function SectionHead({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">{children}</div>;
}

function Q({ t, h }: { t: string; h: string }) {
  return <div className="space-y-2"><h3 className="text-lg font-semibold leading-snug text-foreground">{t}</h3><p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{h}</p></div>;
}
function PlayoffFields({ value, onChange, format, roundsLocked = false, laterLocked = false }: { value: PlayoffPlan; onChange: (patch: Partial<PlayoffPlan>) => void; format: CompKind | null; roundsLocked?: boolean; laterLocked?: boolean }) {
  if (format === "knockout") return <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">A knockout already has its own rounds (e.g. quarterfinals, semifinals, final), so no separate playoffs are planned here.</p>;
  const sel = "mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
  const noneLabel = format === "swiss" ? "Finish on Swiss standings" : format === "cross" ? "Finish on standings" : "No playoffs";
  const yesLabel = format === "swiss" ? "Top players into a knockout" : "Playoffs";
  const poolish = format === "pools" || format === "cross";
  return <div className="space-y-3">
    {(!format || format === "later") && <p className="text-xs text-muted-foreground">Your competition format isn't decided yet, so any playoff plan stays provisional.</p>}
    <div className="flex flex-wrap gap-2" role="group" aria-label="Playoff choice">
      {(["none", "playoffs", "later"] as const).filter((c) => !(c === "later" && laterLocked)).map((choice) => <Button key={choice} type="button" size="sm" variant={value.choice === choice ? "default" : "outline"} aria-pressed={value.choice === choice} onClick={() => onChange({ choice })}>{choice === "none" ? noneLabel : choice === "later" ? "Decide later" : yesLabel}</Button>)}
    </div>
    {/* Play-offs ticked on the structure page are already a decision: "Decide later" is not offered, and a
        saved "later" answer is corrected to playoffs so the draw never plans nothing. */}
    {laterLocked && value.choice === "later" && <p className="text-xs text-destructive">Play-offs are selected in Tournament structure, so "Decide later" is not available here — choose playoffs, or remove them on the structure page.</p>}
    {value.choice === "playoffs" && <div className="space-y-3 rounded-lg border border-border p-3">
      <div><Label>Stages</Label>{roundsLocked ? <div className="mt-2 text-sm">{playoffText(value)} · selected in Tournament structure</div> : <div className="mt-2 flex flex-wrap gap-2">{([1, 2, 3] as const).map((rounds) => <Button key={rounds} type="button" size="sm" variant={value.rounds === rounds ? "default" : "outline"} aria-pressed={value.rounds === rounds} onClick={() => onChange({ rounds })}>{playoffText({ ...value, rounds })}</Button>)}</div>}</div>
      <p className="text-xs text-muted-foreground">How the play-off games are paired (e.g. A1 v B2, B1 v A2) is set on the play-off rounds below.</p>
      <p className="text-xs text-muted-foreground">Ideas for later setup, not a draw. Revisited at Confirm final format; no bracket is generated here.</p>
    </div>}
  </div>;
}
const confirmedOrEst = (v: FormatPlan) => { const n = Number(v.swissRoundsConfirmed || v.swissRounds); return n >= 1 ? n : null; };
function KnockoutRoundsFields({ value, onChange, entrants }: { value: FormatPlan; onChange: (patch: Partial<FormatPlan>) => void; entrants: number }) {
  const [draft, setDraft] = useState(value.koRoundsConfirmed ?? "");
  const plan = knockoutRoundsFor(entrants);
  const issues = draft ? knockoutConfirmIssues(draft, { entrants: entrants || null }) : [];
  return <div className="space-y-2 rounded-lg border border-border p-3" aria-label="Knockout rounds">
    <p className="text-xs font-medium text-foreground">Rounds for this knockout stage (not the whole tournament)</p>
    <p className="text-xs text-muted-foreground">{plan ? `Recommended from ${plan.entrants} expected entrants: ${plan.bracketSize}-draw${plan.byes ? ` with ${plan.byes} bye${plan.byes > 1 ? "s" : ""}` : ""} → ${plan.rounds} rounds (${plan.stages.join(" → ")}).` : "Each category/subcategory has its own bracket — enter its expected entries (or set its format separately) to get a recommended round count."}</p>
    <div className="max-w-[260px] space-y-1"><Label>Estimated knockout rounds (planning)</Label><Input type="number" min="1" aria-label="Estimated knockout rounds" value={value.koRounds ?? ""} onChange={(e) => onChange({ koRounds: e.target.value })} placeholder={plan ? String(plan.rounds) : "e.g. 3"} /></div>
    <div className="max-w-md space-y-1"><Label>Confirmed knockout rounds</Label>
      <div className="flex flex-wrap items-center gap-2"><Input type="number" min="1" className="w-24" aria-label="Confirmed knockout rounds" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={plan ? String(plan.rounds) : ""} />
        <Button type="button" size="sm" disabled={!draft || issues.length > 0 || draft === (value.koRoundsConfirmed ?? "")} onClick={() => onChange({ koRoundsConfirmed: String(Math.floor(Number(draft))) })}>Confirm knockout rounds</Button>
        {value.koRoundsConfirmed ? <span className="text-xs font-medium text-foreground">Confirmed: {value.koRoundsConfirmed}</span> : <span className="text-xs text-muted-foreground">Not confirmed</span>}</div>
      {issues.map((m) => <p key={m} className="text-xs text-destructive">{m}</p>)}
      <p className="text-xs text-muted-foreground">Must match the bracket (byes included). The actual bracket is built from real entries at Generate draw; this never edits a draw already created.</p></div>
  </div>;
}
function SwissRoundsFields({ value, onChange, stages = [], unit = "" }: { value: FormatPlan; onChange: (patch: Partial<FormatPlan>) => void; stages?: { name: string; phase?: string; unit?: string }[]; unit?: string }) {
  const [draft, setDraft] = useState(value.swissRoundsConfirmed ?? "");
  const issues = draft ? swissConfirmIssues(draft) : [];
  const prog = swissProgression(value, stages, unit);
  return <div className="space-y-3">
    <div className="max-w-[260px] space-y-1"><Label>Estimated Swiss rounds (planning)</Label><Input type="number" min="1" aria-label="Estimated Swiss rounds" value={value.swissRounds} onChange={(e) => onChange({ swissRounds: e.target.value })} placeholder="e.g. 5" /><p className="text-xs text-muted-foreground">A planning guess. Each round pairs players on similar results; nobody is eliminated.</p></div>
    <div className="max-w-md space-y-1"><Label>Confirmed number of Swiss rounds</Label>
      <div className="flex flex-wrap items-center gap-2"><Input type="number" min="1" className="w-24" aria-label="Confirmed number of Swiss rounds" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={value.swissRounds || "e.g. 5"} />
        <Button type="button" size="sm" disabled={!draft || issues.length > 0 || draft === (value.swissRoundsConfirmed ?? "")} onClick={() => onChange({ swissRoundsConfirmed: String(Math.floor(Number(draft))) })}>Confirm Swiss rounds</Button>
        {value.swissRoundsConfirmed ? <span className="text-xs font-medium text-foreground">Confirmed: {value.swissRoundsConfirmed}</span> : <span className="text-xs text-muted-foreground">Not confirmed — the estimate is used</span>}</div>
      {issues.map((m) => <p key={m} className="text-xs text-destructive">{m}</p>)}
      <p className="text-xs text-muted-foreground">The confirmed count controls when Swiss finishes and the next configured stage starts. It is separate from knockout rounds. Changing it here never edits a draw already generated; ending a live Swiss stage early is done (with checks) in Manage Tournament.</p></div>
    <div className="rounded-md border border-border p-2 text-xs" aria-label="Stage progression preview"><p className="font-medium text-foreground">{prog.steps.join(" → ")}</p>
      {prog.bracket && <p className="mt-1 text-muted-foreground">Standard seeding from final Swiss standings: {prog.bracket.join(" · ")}. Later stages pair the winners in order (1/2, 3/4).</p>}
      {prog.issues.map((m) => <p key={m} className="mt-1 text-destructive">{m}</p>)}
      {prog.qualifiers && (() => { const ko = knockoutRoundsFor(prog.qualifiers!); const b = roundsBreakdown([{ label: "Swiss stage", rounds: confirmedOrEst(value) }, { label: "Knockout stage", rounds: ko?.rounds ?? null }]); return <p className="mt-1 text-muted-foreground">{b.lines.join(" · ")}{b.total != null ? ` · Total: ${b.total} rounds` : ""}</p>; })()}</div>
  </div>;
}
function FormatFields({ value, onChange, units, compact = false, entries = {}, scope, stages }: { value: FormatPlan; onChange: (patch: Partial<FormatPlan>) => void; units: { key: string; base: string }[]; compact?: boolean; entries?: Record<string, string | number>; scope?: string[]; stages?: { name: string; phase?: string; unit?: string }[] }) {
  const sel = "mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
  return <div className="space-y-3">
    <div className={cn("grid gap-2", compact ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {(Object.keys(COMP_LABEL) as CompKind[]).map((k) => compact
        ? <Button key={k} type="button" size="sm" variant={value.kind === k ? "default" : "outline"} aria-pressed={value.kind === k} onClick={() => onChange(k === "knockout" ? { kind: k, koPace: value.koPace ?? "paced", koPairing: value.koPairing ?? "progressive" } : { kind: k })}>{COMP_LABEL[k]}</Button>
        : <Choice key={k} active={value.kind === k} onClick={() => onChange(k === "knockout" ? { kind: k, koPace: value.koPace ?? "paced", koPairing: value.koPairing ?? "progressive" } : { kind: k })} title={COMP_LABEL[k]} desc={COMP_DESC[k]} />)}
    </div>
    {value.kind === "pools" && <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">The number of pools will be decided later for each category or subcategory, based on the number of entries. Categories and subcategories are not themselves automatically pools — a category/subcategory such as Men's A Singles may later contain one, two, three or more pools. Pool numbers stay provisional during planning and are finalised once registrations close and actual entry numbers are known.</div>}
    {value.kind === "knockout" && <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground space-y-1">
      <p>The provisional bracket comes from the expected entries you already gave — no need to enter it again. Actual entrants replace the estimate when registration closes.</p>
      {units.filter((u) => !scope || scope.includes(u.key)).map((u) => <p key={u.key} className="text-xs">{u.base}: {Number(entries[u.key]) || "?"} expected → {bracketHint(Number(entries[u.key]) || 0)}</p>)}
    </div>}
    {value.kind === "knockout" && <KnockoutRoundsFields value={value} onChange={onChange} entrants={(() => { const xs = Object.entries(entries).filter(([k, v]) => (!scope || scope.includes(k)) && Number(v) > 0); return xs.length === 1 ? Number(xs[0][1]) : 0; })()} />}
    {value.kind === "knockout" && <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="space-y-1">
        <Label>Knockout pace</Label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Knockout pace">
          <Button type="button" size="sm" variant={(value.koPace ?? "paced") === "paced" ? "default" : "outline"} aria-pressed={(value.koPace ?? "paced") === "paced"} onClick={() => onChange({ koPace: "paced" })}>Paced across the rounds</Button>
          <Button type="button" size="sm" variant={value.koPace === "immediate" ? "default" : "outline"} aria-pressed={value.koPace === "immediate"} onClick={() => onChange({ koPace: "immediate" })}>Immediate knockout</Button>
        </div>
        <p className="text-xs text-muted-foreground">{(value.koPace ?? "paced") === "paced" ? "Eliminations are spread over the play-by rounds you set, so the field reaches its quarter-final/semi-final/final on time without knocking players out sooner than needed." : "Each round plays as many matches as the field allows (normal halving)."}</p>
      </div>
      <div className="space-y-1">
        <Label>Pairing strategy</Label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Pairing strategy">
          <Button type="button" size="sm" variant={(value.koPairing ?? "progressive") === "progressive" ? "default" : "outline"} aria-pressed={(value.koPairing ?? "progressive") === "progressive"} onClick={() => onChange({ koPairing: "progressive" })}>Progressive (closer-ranked)</Button>
          <Button type="button" size="sm" variant={value.koPairing === "traditional" ? "default" : "outline"} aria-pressed={value.koPairing === "traditional"} onClick={() => onChange({ koPairing: "traditional" })}>Traditional seeded</Button>
        </div>
        <p className="text-xs text-muted-foreground">{(value.koPairing ?? "progressive") === "progressive" ? "Players of similar ranking meet — early rounds give weaker players a game against each other." : "Strongest v weakest: 1v8, 2v7, 3v6, 4v5."} You can change any pairing each round in Manage Tournament before fixtures are confirmed.</p>
      </div>
    </div>}
    {value.kind === "swiss" && <SwissRoundsFields value={value} onChange={onChange} stages={stages} unit={scope?.length === 1 ? scope[0] : ""} />}
    {(value.kind === "pools" || value.kind === "cross") && (() => {
      const mode = value.kind === "pools" ? "within" : value.crossMode === "parent" ? "between" : "custom";
      const inScope = units.filter((u) => !scope || scope.includes(u.key));
      const parents = [...new Set(inScope.map((u) => u.key.split("::")[0]))];
      const fam = parents.map((p) => ({ p, subs: inScope.filter((u) => u.key.split("::")[0] === p && u.key.includes("::")) }));
      return <div className="space-y-2 rounded-lg border border-border p-3">
        <Label>Round robin — who plays whom</Label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Round robin matchups">
          <Button type="button" size="sm" variant={mode === "within" ? "default" : "outline"} aria-pressed={mode === "within"} onClick={() => onChange({ kind: "pools", crossMode: undefined })}>Within subcategories</Button>
          <Button type="button" size="sm" variant={mode === "between" ? "default" : "outline"} aria-pressed={mode === "between"} onClick={() => onChange({ kind: "cross", crossMode: "parent" })}>Between subcategories</Button>
          <Button type="button" size="sm" variant={mode === "custom" ? "default" : "outline"} aria-pressed={mode === "custom"} onClick={() => onChange({ kind: "cross", crossMode: value.crossMode === "chosen" ? "chosen" : "all" })}>Custom matchups</Button>
        </div>
        <p className="text-xs text-muted-foreground">{mode === "within" ? "Each subcategory plays its own round robin (e.g. Men's A v Men's A, Men's B v Men's B)." : mode === "between" ? "Subcategories under the same parent category play each other, never their own subcategory and never another parent category." : "Choose exactly which groups play each other below."}</p>
        {mode === "between" && <ul className="text-xs">{fam.map(({ p, subs }) => <li key={p}>{p}: {subs.length >= 2 ? subs.flatMap((a, i) => subs.slice(i + 1).map((b) => `${a.base} v ${b.base}`)).join(" · ") : "no other subcategory to play"}</li>)}</ul>}
      </div>;
    })()}
    {value.kind === "cross" && value.crossMode !== "parent" && <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Select every existing category/subcategory/league that takes part. Players play opponents from the OTHER selected groups — not within their own group — and each group keeps its identity for later fixtures.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Cross-league participating groups">
        {units.map((u) => { const on = crossList(value).includes(u.key); return <Button key={u.key} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => { const cur = crossList(value); onChange({ crossUnits: on ? cur.filter((k) => k !== u.key) : [...cur, u.key], crossA: "", crossB: "", crossPairs: on ? (value.crossPairs ?? []).filter((p) => !p.includes(u.key)) : value.crossPairs }); }}>{u.base}</Button>; })}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Cross-league matchups">
        <Button type="button" size="sm" variant={value.crossMode !== "chosen" ? "default" : "outline"} aria-pressed={value.crossMode !== "chosen"} onClick={() => onChange({ crossMode: "all" })}>All selected groups play each other</Button>
        <Button type="button" size="sm" variant={value.crossMode === "chosen" ? "default" : "outline"} aria-pressed={value.crossMode === "chosen"} onClick={() => onChange({ crossMode: "chosen", crossPairs: value.crossPairs ?? [] })}>Choose which groups play each other</Button>
      </div>
      {value.crossMode === "chosen" && crossList(value).length >= 2 && (() => {
        const sel = crossList(value); const nameOf = (k: string) => units.find((u) => u.key === k)?.base ?? k;
        const has = (a: string, b: string) => (value.crossPairs ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
        const toggle = (a: string, b: string) => onChange({ crossPairs: has(a, b) ? (value.crossPairs ?? []).filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))) : [...(value.crossPairs ?? []), [a, b]] });
        return <div className="overflow-x-auto"><table className="text-xs" aria-label="Cross-league matchup matrix"><thead><tr><th />{sel.map((k) => <th key={k} className="px-2 font-medium">{nameOf(k)}</th>)}</tr></thead>
          <tbody>{sel.map((a, i) => <tr key={a}><th className="pr-2 text-left font-medium">{nameOf(a)}</th>{sel.map((b, j) => <td key={b} className="px-2 text-center">{i === j ? <span className="text-muted-foreground">—</span> : <input type="checkbox" aria-label={`${nameOf(a)} plays ${nameOf(b)}`} checked={has(a, b)} onChange={() => toggle(a, b)} />}</td>)}</tr>)}</tbody></table>
          <p className="mt-1 text-xs text-muted-foreground">{value.crossPairs?.length ? `Only these meet: ${value.crossPairs.map(([x, y]) => `${nameOf(x)} v ${nameOf(y)}`).join(" · ")}. No other cross-group games, never within a group.` : "Tick each pair of groups that should play each other."}</p></div>;
      })()}
      <p className="text-xs text-muted-foreground">{crossList(value).length >= 2 ? `${crossList(value).length} groups selected: ${crossList(value).map((k) => units.find((u) => u.key === k)?.base ?? k).join(", ")}` : "Select at least two groups (or decide later)."}</p>
    </div>}
  </div>;
}
function ScoringFields({ value, onChange, showMode = false }: { value: MatchScoring; onChange: (patch: Partial<MatchScoring>) => void; showMode?: boolean }) {
  return <div className="space-y-3">
    {showMode && <div className="flex flex-wrap gap-2" role="group" aria-label="Match play format">
      {(["standard", "time_capped_points"] as const).map((mode) => <Button key={mode} type="button" size="sm" variant={value.mode === mode ? "default" : "outline"} aria-pressed={value.mode === mode} onClick={() => onChange({ mode })}>{mode === "standard" ? "Standard play" : "Time-capped / Bells format"}</Button>)}
    </div>}
    {value.mode === "first_to_target" ? <div className="space-y-2"><Label>Winning score</Label><Input type="number" min={1} step={1} value={value.pointsPerGame} onChange={(e) => onChange({ pointsPerGame: Math.max(1, Math.floor(Number(e.target.value) || 7)), bestOf: 1, playAllGames: false })} /><div className="flex gap-2">{(["win_by_2", "sudden_death"] as const).map((condition) => <Button key={condition} type="button" size="sm" variant={value.winCondition === condition ? "default" : "outline"} onClick={() => onChange({ winCondition: condition })}>{condition === "win_by_2" ? "Win by 2" : "Sudden death"}</Button>)}</div></div> : value.mode === "standard" ? <div className="grid gap-3 sm:grid-cols-3">
      <div><Label htmlFor={showMode ? undefined : "tournament-points"}>Points per game</Label><select aria-label="Points per game" id={showMode ? undefined : "tournament-points"} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={value.pointsPerGame} onChange={(e) => onChange({ pointsPerGame: Number(e.target.value) as 7 | 11 | 15 })}><option value="7">PAR 7</option><option value="11">PAR 11</option><option value="15">PAR 15</option></select></div>
      <div><Label>Games per match</Label><select aria-label="Games per match" className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={value.playAllGames ? `all${value.bestOf}` : String(value.bestOf)} onChange={(e) => { const v = e.target.value; onChange(v.startsWith("all") ? { bestOf: Number(v.slice(3)) as 3 | 5, playAllGames: true } : { bestOf: Number(v) as 3 | 5, playAllGames: false }); }}><option value="3">Best of 3</option><option value="5">Best of 5</option><option value="all3">Play all 3 games</option><option value="all5">Play all 5 games</option></select></div>
      <div><Label>At game point</Label><select aria-label="At game point" className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={value.winCondition} onChange={(e) => onChange({ winCondition: e.target.value as MatchScoring["winCondition"] })}><option value="win_by_2">Win by 2</option><option value="sudden_death">Sudden death</option></select></div>
    </div> : <div className="max-w-[440px] space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Playing time (minutes)</Label><Input type="number" min="1" step="1" aria-label="Playing time in minutes" value={value.timeCapPlay} onChange={(e) => onChange({ timeCapPlay: e.target.value })} placeholder="e.g. 25" /></div>
        <div><Label>Break / changeover (minutes)</Label><Input type="number" min="0" step="1" aria-label="Break or changeover time in minutes" value={value.timeCapBreak} onChange={(e) => onChange({ timeCapBreak: e.target.value })} placeholder="e.g. 5" /></div>
      </div>
      <div className="rounded-md border border-dashed border-border p-2 text-sm">
        <span className="font-semibold">Slot time: {slotMinutes(value) > 0
          ? `${Number(value.timeCapPlay) || 0} min play${Number(value.timeCapBreak) > 0 ? ` + ${Number(value.timeCapBreak)} min changeover` : ""} = ${slotMinutes(value)} minutes per match`
          : "enter playing time and break/changeover — the slot time is calculated for you"}</span>
        <p className="mt-1 text-xs text-muted-foreground">One match occupies a full slot on the court: playing time plus the break between matches (e.g. 25 + 5 = a 30-minute slot). Court scheduling and capacity use the slot time; playing time describes actual play and the break is scheduling overhead.</p>
      </div>
      {!(Number(value.timeCapPlay) > 0) && Number(value.timeCapMinutes) > 0 && <p className="text-xs text-muted-foreground">Earlier entry: {value.timeCapMinutes} minutes per match — used as the slot time until you set playing and break/changeover times.</p>}
    </div>}
  </div>;
}
function Choice({ active, onClick, title, desc }: { active: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <Button variant="outline" type="button" onClick={onClick} aria-pressed={active} className={cn("h-auto items-start justify-start gap-3 whitespace-normal rounded-lg border p-4 text-left transition-colors hover:bg-muted", active ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/50")}>
      <span aria-hidden="true" className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}>{active && <Check />}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">{desc}</span></span>
    </Button>
  );
}
function DoublesOption({ label, description, value, onChange }: { label: string; description: string; value: boolean | null; onChange: (value: boolean | null) => void }) {
  return (
    <div>
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-muted-foreground">{description}</p>
      <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-2">
        {([true, false, null] as const).map((option) => (
          <Button key={String(option)} type="button" size="sm" variant={value === option ? "default" : "outline"} aria-pressed={value === option} onClick={() => onChange(option)}>
            {option === null ? "Decide later" : option ? "Yes" : "No"}
          </Button>
        ))}
      </div>
    </div>
  );
}
function SummaryRow({ icon, label, children, onEdit }: { icon: React.ReactNode; label: string; children: React.ReactNode; onEdit: () => void }) {
  return (
    <div className="flex items-start gap-3 border-b border-border pb-2 text-sm">
      <span className="mt-0.5 text-primary">{icon}</span>
      <div className="flex-1"><div className="text-xs text-muted-foreground">{label}</div><div>{children}</div></div>
      <Button variant="ghost" size="sm" onClick={onEdit}><Pencil className="mr-1 h-3 w-3" />Edit</Button>
    </div>
  );
}
function TreeNode({ icon, title, children, onClick }: { icon: React.ReactNode; title: string; children?: React.ReactNode; onClick: () => void }) {
  return (
    <div className="tournament-tree-node min-w-0 text-sm">
      <Button variant="ghost" type="button" onClick={onClick} className="h-auto w-full items-start justify-start gap-2 whitespace-normal rounded px-1 py-1 text-left text-xs leading-relaxed hover:bg-muted">
        <span className="mt-0.5 shrink-0 text-primary">{icon}</span><span className="min-w-0 break-words">{title}</span>
      </Button>
      {children && <div className="tournament-tree-children ml-3 mt-1 space-y-1 border-l border-border pl-3">{children}</div>}
    </div>
  );
}
function TreeLeaf({ children }: { children: React.ReactNode }) {
  return <div className="tournament-tree-leaf min-w-0 text-xs">{children}</div>;
}

function DiscPick({ value, onChange }: { value?: Disc; onChange: (d: Disc) => void }) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="Singles or Doubles">
      {(["singles", "doubles"] as const).map((d) => (
        <button key={d} type="button" aria-pressed={value === d} onClick={() => onChange(d)}
          className={cn("rounded-full border px-2.5 py-1 text-xs", value === d ? "border-primary bg-primary font-semibold text-primary-foreground shadow-sm" : "border-border text-muted-foreground")}>
          {d === "singles" ? "Singles" : "Doubles"}
        </button>
      ))}
    </div>
  );
}
function StageTable({ stages, unitName, when }: { stages: ClubStage[]; unitName: (k: string) => string; when: (s: ClubStage) => string }) {
  if (!stages.length) return <p className="text-xs text-muted-foreground">No stages yet.</p>;
  const main = stages.filter((s) => (s.phase ?? "main") === "main");
  const po = stages.filter((s) => s.phase === "playoff");
  const row = (s: ClubStage) => <tr key={s.id} className="border-t border-border"><td className="py-1 pr-2">{s.phase === "playoff" ? "Playoff" : "Main round"}</td><td className="py-1 pr-2">{unitName(s.unit)}</td><td className="py-1 pr-2">{s.name || "Unnamed"}</td><td className="py-1 pr-2">{s.phase === "playoff" ? stagePairingLabel(s.pairing ?? "later", s.name) : "—"}</td><td className="py-1">{when(s)}</td></tr>;
  return <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2">Phase</th><th className="py-1 pr-2">Category</th><th className="py-1 pr-2">Stage</th><th className="py-1 pr-2">Pairing</th><th className="py-1">Method · deadline or date/time · courts</th></tr></thead>
    <tbody>{main.map(row)}
      {po.length > 0 && <tr><td colSpan={5} className="py-1.5"><div className="rounded bg-primary/10 px-2 py-1 text-center font-semibold text-primary">▼ Playoffs begin</div></td></tr>}
      {po.map(row)}</tbody></table>;
}

/** With the stage planner on, the older format controls stay available but tucked away. */
function ClassicWrap({ collapsed, children }: { collapsed: boolean; children: React.ReactNode }) {
  if (!collapsed) return <>{children}</>;
  return <details className="rounded-lg border border-border p-2"><summary className="cursor-pointer text-xs text-muted-foreground">Classic format controls</summary><div className="space-y-3 pt-2">{children}</div></details>;
}
