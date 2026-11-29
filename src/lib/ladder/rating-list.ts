/**
 * Pure helpers for the club rating list (Club Admin > Player Ratings).
 * Display only: nothing here changes a rating.
 */

import { isProvisional } from "./active-ladder";

export interface RatingListRow {
  clubMemberId: string;
  name: string;
  rating: number;
  ratedResults: number;
  seededFromLadder?: boolean;
  ladderPosition: number | null;
  updatedAt: string | null;
  gender?: string | null;
}

export interface RatingListFilters {
  search?: string;
  /** Which ratings to keep. "all" is the default; filtering never changes a rating. */
  provisionalFilter?: "all" | "provisional" | "established";
  threshold: number;
  searchMax?: number;
}

/** Highest rated first; players sharing a rating fall back to ladder position, then name. */
export function sortRatingRows<T extends Pick<RatingListRow, "rating" | "ladderPosition" | "name">>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      b.rating - a.rating ||
      (a.ladderPosition ?? Number.MAX_SAFE_INTEGER) - (b.ladderPosition ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name),
  );
}

/** Search on name; optional provisional filter. Search caps at `searchMax` rows so lists stay quick. */
export function filterRatingRows<T extends Pick<RatingListRow, "name" | "ratedResults" | "seededFromLadder">>(
  rows: T[],
  filters: RatingListFilters,
): T[] {
  const term = (filters.search || "").trim().toLowerCase();
  let out = rows;
  if (term) out = out.filter((r) => r.name.toLowerCase().includes(term));
  const wanted = filters.provisionalFilter || "all";
  if (wanted !== "all") {
    out = out.filter((r) => isProvisional(r.ratedResults, filters.threshold, r.seededFromLadder) === (wanted === "provisional"));
  }
  if (term && filters.searchMax) return out.slice(0, filters.searchMax);
  return out;
}

/** Counts for the list heading: how many have a rating yet, and how many still need results. */
export function ratingListSummary(rows: RatingListRow[], threshold: number) {
  const provisional = rows.filter((r) => isProvisional(r.ratedResults, threshold, r.seededFromLadder)).length;
  return { total: rows.length, rated: rows.length, provisional, established: rows.length - provisional };
}
