/**
 * Pure rules for "Only active players" ladders and admin-set ratings.
 * Server functions (ladder_rating_after_result, _ladder_start_rating) mirror these rules.
 */

export type UnrankedEntryMode = "manual" | "challenge" | "after_results";
export type UnrankedApproval = "auto" | "admin";

/** A successful grouping change needs an explicit rating review, never an automatic reset. */
export function shouldPromptRatingRedo(previousMixed: boolean, nextMixed: boolean, saved: boolean): boolean {
  return saved && previousMixed !== nextMixed;
}

export interface MemberActivity {
  club_member_id: string;
  results: number;
  has_external: boolean;
}

/** Recent results are server-filtered completed league/tournament games only. */
export type AdminLadderStatus = "ranked" | "unranked" | null | undefined;

/** Admin list rule: off the ladder when no position, admin-unranked, or (no results and not admin-ranked). */
export function isAdminLadderUnranked(savedPosition: number | null, adminStatus: AdminLadderStatus, results: number): boolean {
  if (savedPosition == null || adminStatus === "unranked") return true;
  return adminStatus !== "ranked" && results === 0;
}

/**
 * Who the admin screen keeps off the draggable ladder and lists under "Unranked players".
 * With "Only active players" off, only an explicit admin Unrank removes a player.
 */
export function isOffAdminLadder(activeOnly: boolean, savedPosition: number | null, adminStatus: AdminLadderStatus, results: number): boolean {
  return activeOnly ? isAdminLadderUnranked(savedPosition, adminStatus, results) : adminStatus === "unranked";
}

/** An admin's choice (ranked/unranked) always wins over the automatic recent-results rule. */
export function competitionLadderPlacement(savedPosition: number | null, recentResults: number, points: number, minimumPoints: number, adminStatus?: AdminLadderStatus) {
  if (adminStatus === "unranked") return { position: null, points: minimumPoints };
  if (adminStatus === "ranked") return { position: savedPosition, points };
  return recentResults > 0
    ? { position: savedPosition, points }
    : { position: null, points: minimumPoints };
}

/** A member has stats when they have any recorded result here or imported elsewhere (e.g. SportyHQ). */
export function hasStats(a: MemberActivity | undefined | null): boolean {
  return !!a && (a.results > 0 || a.has_external);
}

/**
 * Unranked players ready to join under the club's entry rule.
 * Manual mode never marks anyone ready; challenge mode needs a recorded result.
 */
export function isReadyToJoin(
  activity: MemberActivity | undefined | null,
  mode: UnrankedEntryMode,
  requiredResults: number,
): boolean {
  if (mode === "manual" || !activity) return false;
  if (mode === "challenge") return activity.results > 0;
  return activity.results >= Math.max(1, requiredResults);
}

/** Starting rating spread evenly from top (rank 1) to bottom (last rank). */
export function startRating(rank: number, total: number, top: number, bottom: number): number {
  if (total <= 1 || rank <= 1) return top;
  const r = Math.min(rank, total);
  return Math.round((top - (top - bottom) * ((r - 1) / (total - 1))) * 10) / 10;
}

/** Elo-style rating change clamped to the club scale (K = 5% of the scale). */
export function nextRating(own: number, opponent: number, won: boolean, top: number, bottom: number): number {
  const span = Math.max(1, top - bottom);
  const k = (top - bottom) * 0.05;
  const expected = 1 / (1 + Math.pow(10, (opponent - own) / span));
  const raw = own + k * ((won ? 1 : 0) - expected);
  return Math.round(Math.min(top, Math.max(bottom, raw)) * 10) / 10;
}

/** Ratings seeded from the ladder are final straight away. */
export function isProvisional(ratedResults: number, required: number, seededFromLadder = false): boolean {
  if (seededFromLadder) return false;
  return ratedResults < Math.max(0, required);
}
