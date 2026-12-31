/**
 * The one saved "Dates, courts & times" record of a tournament: `beta_lifecycle.format_plan.days`.
 * Every write goes through `saveDayPlan` (explicit organiser action), which also rewrites the setup answers' copy
 * so the two can never differ, and refuses when the record changed elsewhere since it was read.
 */
import { fromExt } from "@/lib/supabase-ext";
import { mirrorAnswerDays, normaliseDays, type EditDay } from "@/lib/tournaments/day-plan-edit";
import { bookableSlots, retirePlanReservations } from "./stage-bookings";
import { dayCourtStages } from "./day-court-bookings";

export type DrawStatus = "provisional" | "final";
export const STALE_DAYS = "The dates, courts and times were changed somewhere else. Reload and try again.";
const sig = (days: unknown) => JSON.stringify(normaliseDays((days as any[]) ?? []));

/** The saved record wins over the setup answers' copy (which older tournaments may hold out of date). */
export const canonicalDays = (life: any): EditDay[] | null => {
  const days = life?.format_plan?.days;
  return Array.isArray(days) && days.length ? normaliseDays(days) : null;
};

const readLife = async (tournamentId: string) => {
  const { data, error } = await fromExt("tournaments").select("beta_lifecycle").eq("id", tournamentId).maybeSingle();
  if (error) throw error;
  return ((data as any)?.beta_lifecycle ?? {}) as any;
};
const writeLife = async (tournamentId: string, life: any) => {
  const { error } = await fromExt("tournaments").update({ beta_lifecycle: life }).eq("id", tournamentId);
  if (error) throw error;
};

/** Saves the days onto the tournament's latest copy; `baseline` is the record as this screen read it. */
export async function saveDayPlan(tournamentId: string, days: readonly EditDay[], baseline: readonly EditDay[]): Promise<EditDay[]> {
  const life = await readLife(tournamentId);
  if (sig(life?.format_plan?.days) !== sig(baseline)) throw new Error(STALE_DAYS);
  const next = normaliseDays(days).map((d) => { const { categories, ...rest } = d; return categories?.length ? { ...rest, categories } : rest; }) as EditDay[];
  const answers = life.answers ? { ...life.answers, days: mirrorAnswerDays(life.answers.days, next) } : life.answers;
  await writeLife(tournamentId, { ...life, format_plan: { ...(life.format_plan ?? {}), days: next }, ...(answers ? { answers } : {}) });
  if (life.answers?.planId) {
    const { data: tournament, error } = await fromExt("tournaments").select("club_id").eq("id", tournamentId).single();
    if (error) throw new Error(`Dates saved, but court reservations could not be refreshed: ${error.message}`);
    const planId = `${life.answers.planId}:days`;
    await retirePlanReservations((tournament as any).club_id, planId, bookableSlots(planId, dayCourtStages(next)));
  }
  return next;
}

/** Provisional until the organiser confirms the draw (as is, or with daily release). */
export async function setDrawStatus(tournamentId: string, status: DrawStatus) {
  const life = await readLife(tournamentId);
  await writeLife(tournamentId, { ...life, draw_status: status });
}
