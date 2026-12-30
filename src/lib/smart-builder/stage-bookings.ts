/**
 * Step-by-Step Beta: turn scheduled stages (date + time window + courts) into
 * real court reservations, only when the organiser explicitly asks.
 *
 * - Idempotent: each reservation has a stable external id
 *   `sbs:<planId>:<stageId>:<courtId>` and is upserted on
 *   (club_id, source, external_id), so revisiting never duplicates.
 * - Never double-books: any overlapping active booking that is not one of our
 *   own reservations is reported as a conflict and that slot is skipped.
 * - Club-scoped: only the club's own courts, written into that club's diary.
 */
import { supabase } from "@/integrations/supabase/client";
import { uniqueCourtIds } from "@/lib/tournaments/court-ids";
import { dayCourtStages } from "./day-court-bookings";
import { timeToMinutes, minutesToTime } from "@/lib/tournaments/self-schedule";
import { obsoleteReservationIds } from "./schedule-refresh";

export type BookableStage = { id: string; name: string; mode: string; date: string; from: string; to: string; courtIds: string[]; deadline?: string; courtBlockMinutes?: number; courtBlocks?: Array<{ date: string; from: string; to: string; courtIds: string[] }>; extraDays?: Array<{ date: string; from: string; to: string; courtIds: string[] }> };
export type StageSlot = { stageId: string; stageName: string; courtId: number; date: string; start: string; end: string; externalId: string; playerBlock?: boolean };
export type SlotConflict = StageSlot & { reason: string };

const hhmmss = (t: string) => (t.length === 5 ? `${t}:00` : t);
export const planPrefix = (planId: string) => `sbs:${planId}:`;

/** Pure: which slots can be booked (scheduled, dated, timed, with courts). */
export function bookableSlots(planId: string, stages: BookableStage[]): StageSlot[] {
  const scheduled = stages
    .filter((s) => s.mode === "scheduled")
    .flatMap((s) => [{ date: s.date, from: s.from, to: s.to, courtIds: s.courtIds, extra: false }, ...(s.extraDays ?? []).map((d) => ({ ...d, extra: true }))]
      .filter((d) => d.date && d.from && d.to && d.from < d.to && d.courtIds.length > 0)
      // Day 1 keeps its original id so existing reservations stay stable; extra days add the date.
      .flatMap((d) => uniqueCourtIds(d.courtIds).map((c) => ({
        stageId: s.id, stageName: s.name, courtId: c, date: d.date, start: hhmmss(d.from), end: hhmmss(d.to),
        externalId: `${planPrefix(planId)}${s.id}:${d.extra ? `${d.date}:` : ""}${c}`,
      }))))
    .filter((x) => Number.isFinite(x.courtId));
  const playerStages = stages.filter((s) => s.mode === "play_by" && Number(s.courtBlockMinutes) >= 15);
  // Every category shares one reservation per court. Split only the reservation,
  // never the draw: the existing player writer consumes a single reserved slot.
  const blocks = dayCourtStages(playerStages.flatMap((s) => (s.courtBlocks ?? []).filter((b) => s.deadline && b.date <= s.deadline).map((b) => ({ date: b.date, courtIds: b.courtIds, windows: [{ from: b.from, to: b.to }] }))));
  const playerSlots: StageSlot[] = blocks.flatMap((b) => {
    const duration = Math.max(15, ...playerStages.filter((s) => s.courtBlocks?.some((d) => d.date === b.date && d.courtIds.includes(b.courtIds[0]) && d.from < b.to && d.to > b.from)).map((s) => Number(s.courtBlockMinutes)));
    const out: StageSlot[] = [];
    for (let t = timeToMinutes(b.from); t < timeToMinutes(b.to); t += duration) {
      const start = hhmmss(minutesToTime(t)), end = hhmmss(minutesToTime(Math.min(t + duration, timeToMinutes(b.to)))), courtId = Number(b.courtIds[0]);
      out.push({ stageId: "player-block", stageName: "Tournament players — choose your own time", courtId, date: b.date, start, end, externalId: `${planPrefix(planId)}player-block:${b.date}:${courtId}:${start}:${duration}`, playerBlock: true });
    }
    return out;
  });
  return [...scheduled, ...playerSlots];
}

/** Existing reservations made from this plan. */
export async function loadPlanBookings(clubId: string, planId: string) {
  const { data, error } = await supabase.from("bookings").select("id, external_id, court_id, date, start_time, end_time, user_id, club_member_id")
    .eq("club_id", clubId).eq("source", "club_event").eq("status", "active").like("external_id", `${planPrefix(planId)}%`);
  if (error) throw error;
  return data ?? [];
}

/**
 * Pure: slots in this same plan that overlap an earlier slot on the same court/date
 * (e.g. two categories' rounds on Court 1 at the same time). The backend refuses
 * overlapping bookings, so these must be reported, never sent.
 */
export function internalOverlaps(slots: StageSlot[]): SlotConflict[] {
  const out: SlotConflict[] = [];
  slots.forEach((s, i) => {
    const hit = slots.slice(0, i).find((o) => o.courtId === s.courtId && o.date === s.date && o.start < s.end && o.end > s.start && !out.some((x) => x.externalId === o.externalId));
    if (hit) out.push({ ...s, reason: `overlaps ${hit.stageName} on the same court ${hit.start.slice(0, 5)}–${hit.end.slice(0, 5)}` });
  });
  return out;
}

export async function findConflicts(clubId: string, slots: StageSlot[]): Promise<SlotConflict[]> {
  const out: SlotConflict[] = internalOverlaps(slots);
  const own = new Set(slots.map((x) => x.externalId));
  for (const s of slots) {
    if (out.some((x) => x.externalId === s.externalId)) continue;
    const { data, error } = await supabase.from("bookings").select("id, external_id, start_time, end_time, guest_name")
      .eq("club_id", clubId).eq("court_id", s.courtId).eq("date", s.date).eq("status", "active")
      .lt("start_time", s.end).gt("end_time", s.start);
    if (error) throw error;
    // Our own other slots are handled by internalOverlaps (they may be moving in this same save).
    const clash = (data ?? []).find((b: any) => b.external_id !== s.externalId && !own.has(b.external_id));
    if (clash) out.push({ ...s, reason: `already booked ${String((clash as any).start_time).slice(0, 5)}–${String((clash as any).end_time).slice(0, 5)}${(clash as any).guest_name ? ` (${(clash as any).guest_name})` : ""}` });
  }
  return out;
}

/** Books free slots, skips conflicts, removes this plan's reservations no longer in the schedule. */
export async function bookPlanSlots(clubId: string, planId: string, label: string, slots: StageSlot[], keepSlots = slots) {
  const stale = await retirePlanReservations(clubId, planId, keepSlots);
  const conflicts = await findConflicts(clubId, slots);
  const blocked = new Set(conflicts.map((c) => c.externalId));
  const free = slots.filter((s) => !blocked.has(s.externalId));
  // One row at a time: a single refused slot must never stop the other stages being booked.
  let booked = 0;
  for (const s of free) {
    const { error } = await supabase.from("bookings").upsert({
      club_id: clubId, court_id: s.courtId, user_id: null, club_member_id: null, date: s.date, start_time: s.start, end_time: s.end,
      status: "active", is_friendly: false, guest_name: `${label} — ${s.stageName}`, source: "club_event", external_id: s.externalId,
      ...(s.playerBlock ? { external_booker_name: `Club Championships — ${label}` } : {}),
      ops_note: "Tournament court reservation (Step-by-Step Beta)",
    } as any, { onConflict: "club_id,source,external_id" });
    if (error) conflicts.push({ ...s, reason: error.message }); else booked++;
  }
  return { booked, conflicts, removed: stale };
}

/** Select from the canonical shared grid, never rebuild a competing grid for one block. */
export function slotsForPlayerBlock(slots: StageSlot[], block: { date: string; from: string; to: string; courtIds: string[] }) {
  return slots.filter((s) => s.playerBlock && s.date === block.date && block.courtIds.includes(String(s.courtId)) && s.start < hhmmss(block.to) && s.end > hhmmss(block.from));
}

export async function retirePlanReservations(clubId: string, planId: string, slots: StageSlot[]) {
  const rows = (await loadPlanBookings(clubId, planId)).filter((r) => planId.endsWith(":days") || !r.external_id.startsWith(`${planPrefix(planId)}days:`));
  if (!rows.length) return 0;
  const { data: matches, error } = await supabase.from("club_champs_matches").select("booking_id").in("booking_id", rows.map((r) => r.id));
  if (error) throw error;
  const now = new Date().toLocaleString("sv-SE", { timeZone: "Africa/Johannesburg" }).replace(" ", "T");
  const ids = obsoleteReservationIds(rows, slots, new Set((matches ?? []).map((m) => m.booking_id)), now);
  if (ids.length) {
    const { error: writeError } = await supabase.from("bookings").update({ status: "cancelled" }).eq("club_id", clubId).eq("source", "club_event").is("user_id", null).is("club_member_id", null).in("id", ids);
    if (writeError) throw writeError;
  }
  return ids.length;
}

export async function releasePlanBookings(clubId: string, planId: string) { return retirePlanReservations(clubId, planId, []); }
