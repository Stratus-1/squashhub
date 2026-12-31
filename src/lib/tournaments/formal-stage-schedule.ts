/**
 * THE fixed-stage scheduler — one allocator for every tournament round/stage.
 *
 * Invariant: a round/stage configured with a FIXED date + time window + selected (centrally
 * reserved) courts never produces TBD/player-booked games. Every unplayed, unbooked game of that
 * stage gets a real date, start time and one of the stage's courts inside the window — whether it
 * is a paced Round N, a round-robin round, a Quarterfinal, Semifinal or Final.
 *
 * Runs when fixtures are CONFIRMED/GENERATED (never when only proposed). Categories run from the
 * LAST configured category to the FIRST (top category latest); a category's games sit together.
 * Played/started/booked games are never moved — they only block their slots. Capacity shortfalls
 * are reported (and block confirmation) instead of leaving TBD games.
 * "Play by a date" keeps player booking; "Decide later" stays intentionally unscheduled.
 */
import { isPlayByRound, stageGroups, stageRound } from "@/lib/smart-builder/stage-units";
import { fromExt } from "@/lib/supabase-ext";
import { isTournamentReservation, normaliseSchedulingPrefs, planPrefWaves, prefsActive, type SchedulingPrefs } from "./scheduling-prefs";
import { uniqueCourtIds, uniqueCourtIdStrings } from "./court-ids";
import { dayPlanPilot, normaliseDays, type EditDay } from "./day-plan-edit";

export type SlotGame = { id: string; group: number; bracket: number };
export type Busy = { courtId: number; start: string; end: string };
export type StageWindow = { date: string; from: string; to: string; courtIds: number[] };

const toMin = (t: string) => { const [h, m] = String(t).slice(0, 5).split(":").map(Number); return h * 60 + (m || 0); };
const toHHMM = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const TERMINAL = ["completed", "forfeited", "walkover", "cancelled", "in_progress", "live", "confirmed"];

/** Last configured category first → first category last; bracket order inside a category. */
export function orderForSlots(games: SlotGame[], groupOrder: number[]): SlotGame[] {
  const rank = (g: number) => { const i = groupOrder.indexOf(g); return i < 0 ? -1 : i; };
  return [...games].sort((a, b) => rank(b.group) - rank(a.group) || a.bracket - b.bracket);
}

/** Pure allocator: fill courts across the window in slot steps, skipping busy court/time cells. */
export function planFormalStageSlots(o: { games: SlotGame[]; groupOrder: number[]; window: StageWindow; minutes: number; busy: Busy[]; bufferMinutes?: number }) {
  const ordered = orderForSlots(o.games, o.groupOrder);
  const step = Math.max(15, o.minutes || 45) + Math.max(0, o.bufferMinutes ?? 0);
  const taken = [...o.busy];
  const courtIds = uniqueCourtIds(o.window.courtIds);
  const slots: Array<{ id: string; courtId: number; time: string }> = [];
  const end = toMin(o.window.to);
  let i = 0;
  let capacity = 0;
  for (let t = toMin(o.window.from); t + step <= end; t += step) {
    for (const c of courtIds) {
      if (taken.some((b) => b.courtId === c && toMin(b.start) < t + step && toMin(b.end) > t)) continue;
      capacity++;
      if (i >= ordered.length) continue;
      slots.push({ id: ordered[i].id, courtId: c, time: toHHMM(t) });
      taken.push({ courtId: c, start: toHHMM(t), end: toHHMM(t + step) });
      i++;
    }
  }
  const overflow = ordered.slice(i).map((g) => g.id);
  return { slots, overflow, required: ordered.length, available: capacity };
}

/** `unit` = the category (stable unit key) the stage belongs to; absent = shared by every category (legacy). */
export type FormalStep = { label: string; mode?: string; date: string | null; from?: string; to?: string; courtIds?: string[]; unit?: string };

/** Stage scheduling mode, as the organiser chose it. */
export type StageScheduling = "fixed" | "play_by" | "decide_later";
export function stageScheduling(step: FormalStep | null | undefined): StageScheduling {
  if (isCentrallyScheduled(step)) return "fixed";
  if (step?.mode === "play_by") return "play_by";
  return "decide_later";
}

export function isCentrallyScheduled(step: FormalStep | null | undefined): step is FormalStep & { date: string; from: string; to: string } {
  return !!step && step.mode === "scheduled" && !!step.date && !!step.from && !!step.to && (step.courtIds ?? []).length > 0;
}
/** Alias — the universal name. */
export const isFixedStage = isCentrallyScheduled;

const normLabel = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/s$/, "");

/** Every configured stage of the tournament's plan, as scheduler steps. */
export function planSteps(formatPlan: any): FormalStep[] {
  return ((formatPlan?.stages ?? []) as any[]).filter((s) => s?.name).map((s) => ({
    label: String(s.name), mode: s.mode, date: s.date ? String(s.date).slice(0, 10) : null,
    from: s.from || undefined, to: s.to || undefined, courtIds: uniqueCourtIdStrings(s.courtIds),
    ...(s.unit ? { unit: String(s.unit) } : {}),
  }));
}

/** Resolve the configured stage for a round label (e.g. "Round 2", "Semifinals", "Final"). */
export function findStep(steps: FormalStep[], label: string): FormalStep | null {
  return steps.find((s) => normLabel(s.label) === normLabel(label)) ?? null;
}

export async function loadPlanSteps(champId: string): Promise<FormalStep[]> {
  const { data } = await fromExt("tournaments").select("beta_lifecycle").eq("id", champId).maybeSingle();
  return planSteps((data as any)?.beta_lifecycle?.format_plan);
}

/**
 * Load the stage's games + the day's occupancy and plan slots. `extra` = games about to be
 * created (for the capacity check before confirming).
 */
export async function planStageFromDb(champId: string, step: FormalStep, extra: SlotGame[] = []) {
  if (!isCentrallyScheduled(step)) return null;
  const date = step.date.slice(0, 10);
  const courtIds = uniqueCourtIds(step.courtIds);
  const [{ data: t }, { data: rows }, { data: dayGames }, { data: bk }] = await Promise.all([
    fromExt("tournaments").select("name, builder_spec, beta_lifecycle, match_duration_minutes").eq("id", champId).maybeSingle(),
    fromExt("club_champs_matches").select("id, group_number, bracket_position, status, winner_member_id, booking_id, court_id, scheduled_date, scheduled_time, stage_label, player_a_member_id, player_b_member_id").eq("champ_id", champId),
    fromExt("club_champs_matches").select("id, court_id, scheduled_time, stage_label, champ_id, status, winner_member_id, booking_id").eq("scheduled_date", date).in("court_id", courtIds),
    fromExt("bookings").select("court_id, start_time, end_time, external_id, external_booker_name, ops_note, guest_name").eq("date", date).eq("status", "active").in("court_id", courtIds),
  ]);
  const spec: any = (t as any)?.builder_spec;
  const groupOrder: number[] = ((spec?.divisions ?? []) as any[]).map((d, i) => Number(d.groupNumber ?? i + 1));
  const minutes = Number((t as any)?.match_duration_minutes) || 45;
  const movable = (m: any) => !m.winner_member_id && !m.booking_id && !TERMINAL.includes(String(m.status ?? "").toLowerCase()) && m.player_a_member_id && m.player_b_member_id;
  // A category's fixed stage slots only that category's games: another category with the same round name
  // (e.g. its own play-by "Round 1") must never be given this stage's times.
  const unitGroups = stageGroups((t as any)?.beta_lifecycle?.answers ?? (t as any)?.beta_lifecycle?.format_plan, { unit: step.unit });
  const own = ((rows ?? []) as any[]).filter((m) => normLabel(m.stage_label) === normLabel(step.label) && movable(m) && (!unitGroups || unitGroups.has(Number(m.group_number))));
  const ownIds = new Set(own.map((m) => m.id));
  const busy: Busy[] = [
    // Other games already on these courts that day (any stage/tournament) that we are not re-slotting.
    ...((dayGames ?? []) as any[]).filter((m) => !ownIds.has(m.id) && m.scheduled_time).map((m) => ({ courtId: Number(m.court_id), start: String(m.scheduled_time).slice(0, 5), end: toHHMM(toMin(m.scheduled_time) + minutes) })),
    // Bookings, except the stage's own central session reservation ("sbs:") — that is the room the games go into.
    ...((bk ?? []) as any[]).filter((b) => !(isTournamentReservation(b, (t as any)?.name, normaliseSchedulingPrefs((t as any)?.beta_lifecycle?.scheduling_prefs).courtsPreBooked) && String(b.start_time).slice(0, 5) < step.to && String(b.end_time).slice(0, 5) > step.from)).map((b) => ({ courtId: Number(b.court_id), start: String(b.start_time).slice(0, 5), end: String(b.end_time).slice(0, 5) })),
  ];
  const games: SlotGame[] = [...own.map((m) => ({ id: m.id, group: Number(m.group_number), bracket: Number(m.bracket_position) || 1 })), ...extra];
  const plan = planFormalStageSlots({ games, groupOrder, window: { date, from: step.from, to: step.to, courtIds }, minutes, busy });
  return { ...plan, date, minutes };
}

export function capacityMessage(step: FormalStep, plan: { required: number; available: number; overflow: string[] }) {
  return `Not enough court time for ${step.label}: ${plan.required} game${plan.required === 1 ? "" : "s"} need a slot but only ${plan.available} fit on ${step.date} between ${step.from} and ${step.to} on the selected courts. Widen the time window or add courts in setup.`;
}

/** Allocate and save real date/time/court for every movable game of this stage. Never touches played/booked games. */
export async function scheduleFormalStage(champId: string, step: FormalStep) {
  const plan = await planStageFromDb(champId, step);
  if (!plan) return { scheduled: 0, overflow: [] as string[], required: 0, available: 0 };
  for (const s of plan.slots) {
    const { error } = await fromExt("club_champs_matches")
      .update({ scheduled_date: plan.date, scheduled_time: `${s.time}:00`, court_id: s.courtId, play_by: null } as any)
      .eq("id", s.id).is("winner_member_id", null).is("booking_id", null);
    if (error) throw new Error(error.message);
  }
  return { scheduled: plan.slots.length, overflow: plan.overflow, required: plan.required, available: plan.available };
}
export const allocateFixedStage = scheduleFormalStage;

/** Run the allocator for every fixed stage of the tournament (used after any generation path). */
export async function allocateAllFixedStages(champId: string) {
  const steps = (await loadPlanSteps(champId)).filter(isCentrallyScheduled);
  const out: Array<{ label: string; scheduled: number; overflow: string[]; required: number; available: number; issues?: string[] }> = [];
  for (const s of steps) out.push({ label: s.label, ...(await scheduleFormalStage(champId, s)) });
  // Fixed-date round-robin / cross-league rounds (incl. Bells): timed sessions per round.
  const timed = await scheduleTimedRounds(champId);
  if (timed) out.push(timed);
  return out;
}

/**
 * Is a saved game's slot still valid for ITS OWN stage's resources (date, window, selected courts)?
 * Courts are never inherited from another stage or the club's court list.
 */
export function slotFitsStage(step: FormalStep, m: { scheduled_date?: string | null; scheduled_time?: string | null; court_id?: number | string | null }, minutes = 45) {
  if (!isCentrallyScheduled(step)) return true;
  if (!m.scheduled_time || m.court_id == null || String(m.scheduled_date ?? "").slice(0, 10) !== step.date.slice(0, 10)) return false;
  if (!(step.courtIds ?? []).map(String).includes(String(m.court_id))) return false;
  const t = toMin(m.scheduled_time);
  return t >= toMin(step.from) && t + Math.max(15, minutes) <= toMin(step.to);
}

/**
 * After a stage's resources change in setup: re-slot any fixed stage whose unplayed, unbooked
 * games no longer fit (e.g. a court removed from the Final). Valid stages are left untouched so
 * times already shown to players don't move needlessly. Games that no longer fit anywhere lose
 * their invalid court/time (never kept on a forbidden court) and are reported as overflow.
 */
export async function reconcileFixedStages(champId: string) {
  const steps = (await loadPlanSteps(champId)).filter(isCentrallyScheduled);
  if (!steps.length) return [];
  const [{ data: t }, { data: rows }] = await Promise.all([
    fromExt("tournaments").select("match_duration_minutes").eq("id", champId).maybeSingle(),
    fromExt("club_champs_matches").select("id, stage_label, status, winner_member_id, booking_id, court_id, scheduled_date, scheduled_time").eq("champ_id", champId),
  ]);
  const minutes = Number((t as any)?.match_duration_minutes) || 45;
  const out: Array<{ label: string; scheduled: number; overflow: string[]; required: number; available: number }> = [];
  for (const s of steps) {
    const own = ((rows ?? []) as any[]).filter((m) => normLabel(m.stage_label) === normLabel(s.label) && !m.winner_member_id && !m.booking_id && !TERMINAL.includes(String(m.status ?? "").toLowerCase()));
    if (!own.some((m) => !slotFitsStage(s, m, minutes))) continue;
    const r = await scheduleFormalStage(champId, s);
    if (r.overflow.length) {
      await fromExt("club_champs_matches").update({ scheduled_time: null, court_id: null } as any)
        .in("id", r.overflow).is("winner_member_id", null).is("booking_id", null);
    }
    out.push({ label: s.label, ...r });
  }
  return out;
}

// ───────────────────────── Timed round sessions (Bells / time-capped, fixed dates) ─────────────────────────

export type TimedDay = { date: string; from: string; to: string; courtIds: number[] };
export type TimedRound = { round: number; date?: string | null; games: string[] };
export type TimedSlot = { id: string; date: string; time: string; courtId: number; round: number };

/**
 * Pure planner for fixed-date round sessions. Every game of a round starts at that round's bell
 * on its own court; the next round starts one slot later (slot = the format's match/bell minutes
 * + buffer). With `waves`, a round larger than the court count plays in consecutive waves;
 * without it, too few courts is a capacity issue. Rounds with their own configured date start on
 * that day; others follow sequentially and roll to the next configured day/session when the
 * window is full. All-or-nothing: any issue means nothing should be written.
 */
export function planTimedRounds(o: { rounds: TimedRound[]; days: TimedDay[]; minutes: number; bufferMinutes?: number; busy?: Array<Busy & { date: string }>; waves?: boolean; players?: Record<string, string[]> }) {
  const step = Math.max(1, Number(o.minutes) || 0) + Math.max(0, o.bufferMinutes ?? 0);
  const days = o.days.map((d) => ({ ...d, courtIds: uniqueCourtIds(d.courtIds) })).filter((d) => d.courtIds.length && toMin(d.to) > toMin(d.from)).sort((a, b) => a.date.localeCompare(b.date) || toMin(a.from) - toMin(b.from));
  const taken: Array<Busy & { date: string }> = [...(o.busy ?? [])];
  const slots: TimedSlot[] = [];
  const issues: string[] = [];
  const maxCourts = Math.max(0, ...days.map((d) => d.courtIds.length));
  const required = o.rounds.reduce((n, r) => n + r.games.length, 0);
  const available = days.reduce((n, d) => n + Math.floor((toMin(d.to) - toMin(d.from)) / step) * d.courtIds.length, 0);
  if (!days.length) return { slots: [], issues: ["No fixed match date with a time window and courts is configured."], required, available: 0 };
  const freeAt = (d: TimedDay, t: number) => d.courtIds.filter((c) => !taken.some((b) => b.date === d.date && b.courtId === c && toMin(b.start) < t + step && toMin(b.end) > t));
  let di = 0;
  let t = toMin(days[0].from);
  for (const r of [...o.rounds].sort((a, b) => a.round - b.round)) {
    if (!r.games.length) continue;
    if (!o.waves && r.games.length > maxCourts) { issues.push(`Round ${r.round}: ${r.games.length} games start together at the bell but only ${maxCourts} court${maxCourts === 1 ? " is" : "s are"} selected (${r.games.length} needed).`); continue; }
    if (r.date) {
      const k = days.findIndex((d, i) => i >= di && d.date === r.date);
      if (k < 0) { issues.push(`Round ${r.round}: its date ${r.date} has no time window/courts left in the plan.`); continue; }
      if (k !== di) { di = k; t = toMin(days[k].from); }
    }
    let placed = false;
    while (!placed && di < days.length) {
      const d = days[di];
      const waves: string[][] = [];
      const per = o.waves ? d.courtIds.length : r.games.length;
      // A player is never on two courts at once: each wave holds a player at most once.
      for (const id of r.games) {
        const ps = o.players?.[id] ?? [];
        const w = waves.find((x) => x.length < per && !x.some((y) => (o.players?.[y] ?? []).some((p) => ps.includes(p))));
        if (w) w.push(id); else waves.push([id]);
      }
      if (!o.waves && waves.length > 1) { issues.push(`Round ${r.round}: a player appears in two games of the same round, so they cannot all start at the bell.`); break; }
      let cursor = t; const local: TimedSlot[] = []; let ok = true;
      for (const w of waves) {
        let courts = freeAt(d, cursor);
        while (courts.length < w.length && cursor + step <= toMin(d.to)) { cursor += step; courts = freeAt(d, cursor); }
        if (courts.length < w.length || cursor + step > toMin(d.to)) { ok = false; break; }
        w.forEach((id, j) => local.push({ id, date: d.date, time: toHHMM(cursor), courtId: courts[j], round: r.round }));
        cursor += step;
      }
      if (ok) {
        for (const s of local) { slots.push(s); taken.push({ date: s.date, courtId: s.courtId, start: s.time, end: toHHMM(toMin(s.time) + step) }); }
        t = cursor; placed = true;
      } else if (r.date) { break; } else { di++; if (di < days.length) t = toMin(days[di].from); }
    }
    if (!placed) issues.push(`Round ${r.round}: no room left — ${required} games need ${Math.ceil(required / Math.max(1, maxCourts))} bell slot${required > maxCourts ? "s" : ""} on ${maxCourts} court${maxCourts === 1 ? "" : "s"} but only ${available} court slots fit in the configured time window${days.length > 1 ? "s" : ""}.`);
  }
  if (issues.length && required > available) issues.unshift(`${required} games need ${required} court slots but only ${available} fit (${days.map((d) => `${d.date} ${d.from}–${d.to} on ${d.courtIds.length} court${d.courtIds.length === 1 ? "" : "s"}`).join("; ")}, ${step} min per game).`);
  return { slots: issues.length ? [] : slots, issues, required, available };
}

/**
 * Bells / time-capped packing: a bell slot is a WAVE of up to N games on the N courts free at that
 * time; a logical round may span several waves. Games are taken in round order, skipping any game
 * whose players are already in the wave (no player on two courts at once). Waves advance by the
 * bell slot (cap + changeover) and roll across the configured days. Capacity is reported only after
 * packing into every configured date/window/court. All-or-nothing.
 */
export function planBellsWaves(o: { rounds: TimedRound[]; days: TimedDay[]; minutes: number; bufferMinutes?: number; busy?: Array<Busy & { date: string }>; players?: Record<string, string[]>; standard?: boolean }) {
  const slotWord = o.standard ? "court slot" : "bell slot";
  const step = Math.max(1, Number(o.minutes) || 0) + Math.max(0, o.bufferMinutes ?? 0);
  const days = o.days.map((d) => ({ ...d, courtIds: uniqueCourtIds(d.courtIds) })).filter((d) => d.courtIds.length && toMin(d.to) > toMin(d.from)).sort((a, b) => a.date.localeCompare(b.date) || toMin(a.from) - toMin(b.from));
  const dayDates = new Set(o.days.map((d) => d.date));
  // A round with its own date (from Stages & scheduling) is only played on that date's session.
  const queue = [...o.rounds].sort((a, b) => a.round - b.round).flatMap((r) => r.games.map((id) => ({ id, round: r.round, date: r.date && dayDates.has(r.date) ? r.date : null })));
  const required = queue.length;
  const busy = o.busy ?? [];
  let available = 0;
  const slots: TimedSlot[] = [];
  for (const d of days) {
    for (let t = toMin(d.from); t + step <= toMin(d.to); t += step) {
      const courts = d.courtIds.filter((c) => !busy.some((b) => b.date === d.date && b.courtId === c && toMin(b.start) < t + step && toMin(b.end) > t));
      available += courts.length;
      const inWave = new Set<string>();
      let ci = 0;
      for (let i = 0; i < queue.length && ci < courts.length; ) {
        if (queue[i].date && queue[i].date !== d.date) { i++; continue; }
        const ps = o.players?.[queue[i].id] ?? [];
        if (ps.some((p) => inWave.has(p))) { i++; continue; }
        ps.forEach((p) => inWave.add(p));
        slots.push({ id: queue[i].id, date: d.date, time: toHHMM(t), courtId: courts[ci++], round: queue[i].round });
        queue.splice(i, 1);
      }
    }
  }
  if (!days.length) return { slots: [], issues: ["No fixed match date with a time window and courts is configured."], required, available: 0 };
  const issues = queue.length ? [`${required} games need a ${slotWord} but only ${required - queue.length} could be placed (${available} court slots: ${days.map((d) => `${d.date} ${d.from}–${d.to} on ${d.courtIds.length} court${d.courtIds.length === 1 ? "" : "s"}`).join("; ")}, ${step} min per ${o.standard ? "game" : "bell"}, no player on two courts at once). ${queue.length} game${queue.length === 1 ? "" : "s"} left over.`] : [];
  return { slots: issues.length ? [] : slots, issues, required, available };
}

/** Bells/time-capped slot minutes from the synced plan (play + changeover, else the legacy cap). */
export function bellsSlotMinutes(scoring: any): number | null {
  if (scoring?.mode !== "time_capped_points") return null;
  const play = Number(scoring.timeCapPlay);
  if (Number.isFinite(play) && play > 0) return play + Math.max(0, Number(scoring.timeCapBreak) || 0);
  const cap = Number(scoring.timeCapMinutes);
  return Number.isFinite(cap) && cap > 0 ? cap : null;
}

/** Fixed-date sessions from the plan (`format_plan.days[].windows`, each day's own selected courts). */
export function planDays(formatPlan: any): TimedDay[] {
  const out: TimedDay[] = [];
  for (const d of (formatPlan?.days ?? []) as any[]) {
    const courtIds = uniqueCourtIds(d?.courtIds);
    for (const w of (d?.windows ?? []) as any[]) if (d?.date && w?.from && w?.to) out.push({ date: String(d.date).slice(0, 10), from: String(w.from).slice(0, 5), to: String(w.to).slice(0, 5), courtIds });
  }
  return out;
}

/** One game the timed scheduler places (same shape for the pre-generation preview and live games). */
export type TimedGame = { id: string; round: number; group: number; bracket: number; people: string[]; groups: number[] };

/** Everything the timed scheduler reads from the tournament — loaded once, shared by preview and allocation. */
export type TimedContext = {
  /** Pilot provisional draws use saved day categories, not legacy round-date pins. */
  categoryDays?: EditDay[];
  categoryMinutes?: number;
  days: TimedDay[]; minutes: number; bells: boolean; waves: boolean; roundDates: string[];
  prefs: SchedulingPrefs; labels: Record<string, string>; entryGroup: Map<string, number>;
  /** Rounds (1-based) whose sessions are configured in Stages & scheduling ("Scheduled" rounds). */
  scheduledRounds: number[];
  /** Court occupancy on the plan's dates/courts, excluding this tournament's own games. */
  busyOther: Array<Busy & { date: string }>;
  fixedStages: boolean;
  /** Per round number: its play-by deadline. One round per week — a round's games are placed only on
   *  configured days in the 7 days ending on that deadline (never packed into an earlier round's week). */
  roundDeadlines?: Record<number, string>;
  /** Setup answers (stages per category): a category's play-by round is never given a time. */
  answers?: any;
  /** Categories (game groups) that own a "Scheduled" round in Stages & scheduling; null = every category. */
  scheduledGroups?: number[] | null;
};

export async function loadTimedContext(champId: string): Promise<TimedContext | null> {
  const [{ data: t }, { data: entries }, { data: liveRounds }] = await Promise.all([
    fromExt("tournaments").select("name, club_id, builder_spec, beta_lifecycle, group_labels, match_duration_minutes, rules:tournament_rules(scoring_mode)").eq("id", champId).maybeSingle(),
    fromExt("club_champs_entries").select("club_member_id, partner_member_id, group_number").eq("champ_id", champId),
    fromExt("club_champs_rounds").select("round_number, play_by, round_type").eq("champ_id", champId),
  ]);
  if (!t) return null;
  const roundDeadlines: Record<number, string> = {};
  for (const r of (liveRounds ?? []) as any[]) {
    if (!r.play_by || r.round_type === "knockout") continue;
    const n = Number(r.round_number) || 1, d = String(r.play_by).slice(0, 10);
    if (!roundDeadlines[n] || d < roundDeadlines[n]) roundDeadlines[n] = d;
  }
  const spec: any = (t as any).builder_spec;
  const plan: any = (t as any).beta_lifecycle?.format_plan;
  const fixed = ((spec?.divisions ?? []) as any[]).flatMap((d) => d.stages ?? []).filter((s: any) => s?.schedule?.rule === "fixed" && s.kind !== "knockout");
  // Plan days first; a tournament scheduled through Stages & scheduling ("Scheduled" rounds)
  // stores its sessions in answers.stages instead — those become the days when the plan has none.
  let days = planDays(plan);
  const scheduledRounds: number[] = [];
  const answers: any = (t as any).beta_lifecycle?.answers ?? null;
  let scheduledGroups: Set<number> | null = null, sharedStage = false;
  if (!days.length) {
    const stages: any[] = ((t as any).beta_lifecycle?.answers?.stages ?? []).filter((s: any) => (s.phase ?? "main") === "main");
    for (let i = 0; i < stages.length; i++) {
      const s = stages[i];
      if (s.mode !== "scheduled") continue;
      scheduledRounds.push(stageRound(stages, s));
      const g = stageGroups(answers, s);
      if (!g) sharedStage = true; else { scheduledGroups ??= new Set(); for (const n of g) scheduledGroups.add(n); }
      const courtIds = uniqueCourtIds(s.courtIds);
      for (const d of [s, ...(s.extraDays ?? [])]) if (d?.date && d?.from && d?.to)
        days.push({ date: String(d.date).slice(0, 10), from: String(d.from).slice(0, 5), to: String(d.to).slice(0, 5), courtIds });
    }
  }
  const rulesMode = ([] as any[]).concat((t as any).rules ?? [])[0]?.scoring_mode;
  const fmt = resolveTimedFormat({ plan, labels: ((t as any).group_labels ?? {}) as Record<string, string>, rulesMode, matchMinutes: Number((t as any).match_duration_minutes) || null, structure: (t as any).beta_lifecycle?.answers?.originalStructure });
  const { bells, minutes } = fmt;
  const entryGroup = new Map<string, number>();
  for (const e of (entries ?? []) as any[]) { entryGroup.set(e.club_member_id, Number(e.group_number)); if (e.partner_member_id) entryGroup.set(e.partner_member_id, Number(e.group_number)); }
  const dates = Array.from(new Set(days.map((d) => d.date)));
  const courts = Array.from(new Set(days.flatMap((d) => d.courtIds)));
  let busyOther: Array<Busy & { date: string }> = [];
  if (dates.length && courts.length) {
    const [{ data: dayGames }, { data: bk }] = await Promise.all([
      fromExt("club_champs_matches").select("id, champ_id, court_id, scheduled_date, scheduled_time").in("scheduled_date", dates).in("court_id", courts),
      fromExt("bookings").select("court_id, date, start_time, end_time, external_id, external_booker_name, ops_note, guest_name").in("date", dates).eq("status", "active").in("court_id", courts),
    ]);
    const prefsNow = normaliseSchedulingPrefs((t as any).beta_lifecycle?.scheduling_prefs);
    // Only a booking that sits inside one of the tournament's own sessions can be its reservation.
    const inPlannedWindow = (b: any) => days.some((d) => d.date === String(b.date).slice(0, 10) && d.courtIds.includes(Number(b.court_id)) && String(b.start_time).slice(0, 5) < d.to && String(b.end_time).slice(0, 5) > d.from);
    busyOther = [
      ...((dayGames ?? []) as any[]).filter((m) => m.champ_id !== champId && m.scheduled_time).map((m) => ({ date: String(m.scheduled_date).slice(0, 10), courtId: Number(m.court_id), start: String(m.scheduled_time).slice(0, 5), end: toHHMM(toMin(m.scheduled_time) + minutes) })),
      ...((bk ?? []) as any[]).filter((b) => !(isTournamentReservation(b, (t as any).name, prefsNow.courtsPreBooked) && inPlannedWindow(b))).map((b) => ({ date: String(b.date).slice(0, 10), courtId: Number(b.court_id), start: String(b.start_time).slice(0, 5), end: String(b.end_time).slice(0, 5) })),
    ];
  }
  return {
    ...(dayPlanPilot((t as any).club_id) && plan?.days?.some((d: any) => d.categories?.length || d.everyCategory)
      ? { categoryDays: normaliseDays(plan.days), categoryMinutes: Number((t as any).match_duration_minutes) || 25 } : {}),
    days, minutes, bells, waves: !!plan?.waves, fixedStages: fixed.length > 0,
    scheduledRounds, answers,
    scheduledGroups: sharedStage || !scheduledGroups ? null : [...scheduledGroups],
    roundDates: ((fixed[0]?.schedule?.roundDates ?? []) as string[]).map((x) => String(x).slice(0, 10)),
    prefs: normaliseSchedulingPrefs((t as any).beta_lifecycle?.scheduling_prefs),
    labels: ((t as any).group_labels ?? {}) as Record<string, string>, entryGroup, busyOther, roundDeadlines,
  };
}

/**
 * Play format for the timed planner, from the authoritative plan scoring (category/subcategory
 * override → tournament default). The legacy `tournament_rules.scoring_mode` is only a fallback
 * when the plan carries no scoring at all, so a tournament switched Bells → Standard never keeps
 * stale Bells behaviour. `bells` = EVERY category plays Bells; Standard/mixed never use bell timing
 * for Standard games (they use the Standard estimate / match duration).
 */
export function resolveTimedFormat(o: { plan: any; labels: Record<string, string>; rulesMode?: string | null; matchMinutes?: number | null; structure?: any }) {
  const plan = o.plan ?? {};
  const hasPlanScoring = !!plan.scoring || Object.keys(plan.scoringOverrides ?? {}).length > 0;
  const keys = Object.values(o.labels ?? {}).filter(Boolean);
  const resolve = (k: string) => (plan.scoringOverrides ?? {})[k] ?? (plan.scoringOverrides ?? {})[k.split("::")[0]] ?? plan.scoring ?? null;
  const scorings = hasPlanScoring ? (keys.length ? keys.map(resolve) : [plan.scoring]) : [o.rulesMode === "time_capped_points" ? { mode: "time_capped_points" } : null];
  const bellSlots = scorings.map((x) => bellsSlotMinutes(x));
  const bellsFlags = scorings.map((x) => x?.mode === "time_capped_points");
  const bells = bellsFlags.length > 0 && bellsFlags.every(Boolean);
  const mixed = bellsFlags.some(Boolean) && !bells;
  const sch = plan.scheduling ?? {};
  const stdEst = Math.max(0, Number(sch.singles) || 0, Number(sch.doubles) || 0) || structureMatchMinutes(o.structure) || Number(o.matchMinutes) || 30;
  const bellMax = Math.max(0, ...bellSlots.map((x) => Number(x) || 0));
  const minutes = bells ? (bellMax || Number(o.matchMinutes) || 30) : mixed ? Math.max(stdEst, bellMax) : stdEst;
  return { bells, mixed, minutes };
}

/**
 * "Planned match time" chosen per category on the Tournament structure page (per-pool slot minutes
 * win over the category time; the longest Standard category wins). Bells categories use bell timing.
 */
export function structureMatchMinutes(os: any): number {
  if (!os) return 0;
  const durs = os.group_durations ?? {}, pools = os.pool_durations ?? {}, modes = os.league_scoring_modes ?? {};
  const ids = new Set<string>([...Object.keys(durs), ...Object.keys(pools).map((k) => k.split(":")[0])]);
  const vals = [...ids].filter((id) => modes[id] !== "time_capped_points").map((id) => {
    const poolVals = Object.entries(pools).filter(([k]) => k.split(":")[0] === id).map(([, v]) => Number(v) || 0).filter((n) => n > 0);
    return poolVals.length ? Math.max(...poolVals) : Number(durs[id]) || 0;
  }).filter((n) => n > 0);
  return vals.length ? Math.max(...vals) : 0;
}

/** Preferences apply to every packed schedule (Bells waves and Standard court packing alike). */
export const prefsApplicable = (_ctx: Pick<TimedContext, "bells" | "waves">) => true;

/**
 * THE timed planner used by both the Generate Draw & Fixtures preview and the real allocation.
 * Default preferences (No restriction + Any court) run the exact pre-existing planners unchanged.
 */
export function planTimedSchedule(ctx: Omit<TimedContext, "entryGroup" | "fixedStages">, games: TimedGame[], extraBusy: Array<Busy & { date: string }> = []): ReturnType<typeof planTimedScheduleAll> {
  const dl = ctx.roundDeadlines ?? {};
  const roundsIn = [...new Set(games.map((g) => g.round))].sort((a, b) => a - b);
  // One round per week: when rounds carry play-by deadlines, plan each round only inside its own week.
  if (!roundsIn.some((r) => dl[r])) return planTimedScheduleAll(ctx, games, extraBusy);
  const busy = [...extraBusy];
  const slots: any[] = []; const issues: string[] = []; const notes: string[] = [];
  let required = 0, available = 0, backToBack = 0;
  for (const r of roundsIn) {
    const end = dl[r];
    const start = end ? weekStart(end) : null;
    const days = end ? ctx.days.filter((d) => d.date >= start! && d.date <= end) : ctx.days;
    const rg = games.filter((g) => g.round === r);
    if (!days.length) { issues.push(`Round ${r}: no configured playing night in its week (${start} – ${end}).`); required += rg.length; continue; }
    const res: any = planTimedScheduleAll({ ...ctx, days, roundDates: [] }, rg, busy);
    required += res.required ?? rg.length; available += res.available ?? 0; backToBack += res.backToBack ?? 0;
    issues.push(...(res.issues ?? [])); notes.push(...(res.notes ?? []));
    for (const s of res.slots ?? []) { slots.push(s); busy.push({ date: s.date, courtId: s.courtId, start: s.time, end: toHHMM(toMin(s.time) + Math.max(1, ctx.minutes)) }); }
  }
  return { slots: issues.length ? [] : slots, issues, required, available, notes, backToBack } as any;
}

/** First day of the 7-day week ending on `end` (YYYY-MM-DD). */
function weekStart(end: string) {
  const d = new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 6);
  return d.toISOString().slice(0, 10);
}

function planTimedScheduleAll(ctx: Omit<TimedContext, "entryGroup" | "fixedStages">, games: TimedGame[], extraBusy: Array<Busy & { date: string }> = []) {
  // Rounds with their own planned date (Stages & scheduling) are planned only on that date's sessions.
  const rd = ctx.roundDates.length > 1 ? ctx.roundDates : [];
  const dated = (r: number) => { const x = rd[r - 1]; return x && ctx.days.some((d) => d.date === x) ? x : null; };
  if (games.some((g) => dated(g.round))) {
    const busy = [...extraBusy]; const slots: any[] = []; const issues: string[] = []; const notes: string[] = [];
    let required = 0, available = 0, backToBack = 0;
    const groups = new Map<string, TimedGame[]>();
    for (const g of games) { const k = dated(g.round) ?? ""; groups.set(k, [...(groups.get(k) ?? []), g]); }
    for (const [date, gs] of [...groups.entries()].sort((a, b) => (a[0] || "~").localeCompare(b[0] || "~"))) {
      const days = date ? ctx.days.filter((d) => d.date === date) : ctx.days;
      const res: any = planTimedScheduleAll({ ...ctx, days, roundDates: [] }, gs, busy);
      required += res.required ?? gs.length; available += res.available ?? 0; backToBack += res.backToBack ?? 0;
      issues.push(...(res.issues ?? [])); notes.push(...(res.notes ?? []));
      for (const s of res.slots ?? []) { slots.push(s); busy.push({ date: s.date, courtId: s.courtId, start: s.time, end: toHHMM(toMin(s.time) + Math.max(1, ctx.minutes)) }); }
    }
    return { slots: issues.length ? [] : slots, issues, required, available, notes, backToBack } as any;
  }
  const sorted = [...games].sort((a, b) => a.round - b.round || a.group - b.group || a.bracket - b.bracket);
  const busy = [...ctx.busyOther, ...extraBusy];
  const keyOf = (g: number) => ctx.labels[String(g)];
  if (prefsActive(ctx.prefs) && prefsApplicable(ctx)) {
    return planPrefWaves({ games: sorted.map((g) => ({ id: g.id, round: g.round, people: g.people, groups: g.groups })), days: ctx.days, minutes: ctx.minutes, busy, prefs: ctx.prefs, keyOf });
  }
  const byRound = new Map<number, string[]>();
  for (const g of sorted) byRound.set(g.round, [...(byRound.get(g.round) ?? []), g.id]);
  const rounds: TimedRound[] = [...byRound.entries()].map(([round, ids]) => ({ round, date: ctx.roundDates.length > 1 ? ctx.roundDates[round - 1] ?? null : null, games: ids }));
  const players = Object.fromEntries(sorted.map((g) => [g.id, g.people]));
  // Bells packs rounds into bell waves; Standard packs games onto free courts at its own match
  // length. Neither forces a whole round to start together ("same bell") — that lockstep rule
  // previously leaked into Standard tournaments through planTimedRounds.
  const r = planBellsWaves({ rounds, days: ctx.days, minutes: ctx.minutes, busy, players, standard: !ctx.bells });
  return { ...r, notes: [] as string[], backToBack: 0 };
}

/** Saved game → TimedGame (people include doubles partners; categories from each side's entry group). */
export function timedGameFromRow(m: any, entryGroup: Map<string, number>): TimedGame {
  const people = [m.player_a_member_id, m.partner_a_member_id, m.player_b_member_id, m.partner_b_member_id].filter(Boolean);
  const groups = [...new Set([entryGroup.get(m.player_a_member_id), entryGroup.get(m.player_b_member_id)].filter((g): g is number => g != null))];
  return { id: m.id, round: Number(m.round_number) || 1, group: Number(m.group_number) || 0, bracket: Number(m.bracket_position) || 0, people, groups: groups.length ? groups : [Number(m.group_number) || 0] };
}

/**
 * Games the timed scheduler may place: never a game whose own category chose "Play by a date" for that round
 * (players book their own time, also inside free court blocks), and never a category that owns no scheduled
 * evening when the evenings belong to named categories.
 */
export function timedOwnGames<T extends { group_number?: number | null; round_number?: number | null }>(ctx: Pick<TimedContext, "answers" | "scheduledGroups">, games: T[]): T[] {
  return games.filter((m) => {
    const group = Number(m.group_number) || 1, round = Number(m.round_number) || 1;
    if (ctx.scheduledGroups && !ctx.scheduledGroups.includes(group)) return false;
    return !isPlayByRound(ctx.answers, group, round);
  });
}

/**
 * Schedule every unplayed, unbooked game of the tournament's FIXED-date (non-formal) stages into
 * timed sessions via `planTimedSchedule` (honouring saved scheduling preferences). Writes nothing
 * when the plan does not fit. Played/started/booked games are never moved; they block their slots.
 */
export async function scheduleTimedRounds(champId: string, opts: { dryRun?: boolean } = {}) {
  const ctx = await loadTimedContext(champId);
  if (!ctx || !ctx.days.length) return null;
  const [{ data: rows }, steps] = await Promise.all([
    fromExt("club_champs_matches").select("id, stage, round_number, group_number, bracket_position, status, winner_member_id, booking_id, court_id, scheduled_date, scheduled_time, stage_label, player_a_member_id, player_b_member_id, partner_a_member_id, partner_b_member_id").eq("champ_id", champId),
    loadPlanSteps(champId),
  ]);
  const movable = (m: any) => !m.winner_member_id && !m.booking_id && !TERMINAL.includes(String(m.status ?? "").toLowerCase()) && m.player_a_member_id && m.player_b_member_id;
  const all = (rows ?? []) as any[];
  // Knockout play-off games are placed by scheduleWeekendPlayoffs (after the stage before them), never here.
  let own = all.filter((m) => movable(m) && m.stage !== "ko" && !findStep(steps, String(m.stage_label ?? "")));
  // Rounds scheduled through Stages & scheduling own their games; play-by rounds keep player booking.
  if (!ctx.fixedStages && ctx.scheduledRounds.length) own = own.filter((m) => ctx.scheduledRounds.includes(Number(m.round_number) || 1));
  own = timedOwnGames(ctx, own);
  if (!own.length) return { label: "Round robin", scheduled: 0, overflow: [], required: 0, available: 0, issues: [] as string[], notes: [] as string[] };
  const ownIds = new Set(own.map((m) => m.id));
  // This tournament's fixed (played/booked/other-stage) games keep their slots.
  const keep = all.filter((m) => !ownIds.has(m.id) && m.scheduled_time && m.court_id).map((m) => ({ date: String(m.scheduled_date).slice(0, 10), courtId: Number(m.court_id), start: String(m.scheduled_time).slice(0, 5), end: toHHMM(toMin(m.scheduled_time) + ctx.minutes) }));
  const res = planTimedSchedule(ctx, own.map((m) => timedGameFromRow(m, ctx.entryGroup)), keep);
  for (const s of opts.dryRun ? [] : res.slots) {
    const { error } = await fromExt("club_champs_matches")
      .update({ scheduled_date: s.date, scheduled_time: `${s.time}:00`, court_id: s.courtId, play_by: null } as any)
      .eq("id", s.id).is("winner_member_id", null).is("booking_id", null);
    if (error) throw new Error(error.message);
  }
  return { label: "Round robin", scheduled: res.slots.length, overflow: res.issues.length ? own.map((m) => m.id) : [], required: res.required, available: res.available, issues: res.issues, notes: res.notes };
}
