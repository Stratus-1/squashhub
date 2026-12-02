/**
 * Tournament "Dates, courts & times" (pure). One saved record — `beta_lifecycle.format_plan.days` — is read by
 * every screen; this module works out what an edit to it means (games left outside the hours, released days
 * touched, hours to extend, per-day category placement). Nothing here writes.
 */
import { RIVERSIDE_CLUB_ID } from "./swiss-riverside-aabb-charts";
import { daySlots, fillDay, gameSlot, isLocked, type DailyGame, type DayPlan, type RestRule, type Slot } from "./daily-schedule";

export type Window = { from: string; to: string };
export type EditDay = Omit<DayPlan, "windows" | "courtIds"> & { windows: Window[]; courtIds: string[]; venue?: string; courts?: string; categories?: string[] };

/** Pilot gate: Riverside first, then rolled out to every club. */
export const dayPlanPilot = (clubId?: string | null) => clubId === RIVERSIDE_CLUB_ID;

const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(":").map(Number); return h * 60 + (m || 0); };
const toTime = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const validTime = (t?: string) => /^\d{2}:\d{2}/.test(t ?? "");

/** One clean, date-ordered copy of the record (string court ids, HH:MM times). */
export function normaliseDays(days: readonly Partial<EditDay>[] | null | undefined): EditDay[] {
  return (days ?? []).map((d) => {
    const courtIds = [...new Set((d.courtIds ?? []).map(String))];
    const categories = [...new Set((d.categories ?? []).map(String))];
    return {
      ...d, date: d.date ?? "", venue: d.venue ?? "", courtIds, courts: String(courtIds.length || d.courts || ""),
      windows: (d.windows ?? []).map((w) => ({ from: (w.from ?? "").slice(0, 5), to: (w.to ?? "").slice(0, 5) })),
      ...(categories.length ? { categories } : { categories: undefined }),
    } as EditDay;
  }).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
}

/** Why the record cannot be saved yet (empty = fine). */
export function dayProblems(days: readonly EditDay[]): string[] {
  const out: string[] = [], seen = new Set<string>();
  days.forEach((d, i) => {
    const name = d.date || `Day ${i + 1}`;
    if (!d.date) out.push(`Day ${i + 1}: choose a date.`);
    else if (seen.has(d.date)) out.push(`${name}: this date is listed twice.`);
    seen.add(d.date);
    if (!d.courtIds.length) out.push(`${name}: tick at least one court.`);
    if (!d.windows.length) out.push(`${name}: add the times courts are free.`);
    for (const w of d.windows) {
      if (!validTime(w.from) || !validTime(w.to)) out.push(`${name}: complete the from and to times.`);
      else if (toMin(w.from) >= toMin(w.to)) out.push(`${name}: ${w.from} to ${w.to} ends before it starts.`);
    }
  });
  return [...new Set(out)];
}

/** A game of `minutes` at this court and time fits inside the day's hours. */
export function slotAllowed(day: DayPlan | undefined, time: string, courtId: number, minutes: number): boolean {
  if (!day || !(day.courtIds ?? []).map(String).includes(String(courtId))) return false;
  const t = toMin(time);
  return (day.windows ?? []).some((w) => validTime(w.from) && validTime(w.to) && t >= toMin(w.from) && t + minutes <= toMin(w.to));
}

/**
 * Games the edit would leave outside the saved hours: placed on a tournament day before the edit, no longer allowed after it.
 * `move` can go back to the unassigned list; `locked` (played or started) always stay exactly where they are.
 */
export function displacedGames<T extends DailyGame>(prev: readonly DayPlan[], next: readonly DayPlan[], games: readonly T[], minutes: number): { move: T[]; locked: T[] } {
  const before = new Map(prev.map((d) => [d.date, d])), after = new Map(next.map((d) => [d.date, d]));
  const move: T[] = [], locked: T[] = [];
  for (const g of games) {
    const s = gameSlot(g);
    if (!s || !before.has(s.date)) continue;
    if (!slotAllowed(before.get(s.date), s.time, s.courtId, minutes)) continue; // already outside before this edit: not caused by it
    if (slotAllowed(after.get(s.date), s.time, s.courtId, minutes)) continue;
    (isLocked(g) ? locked : move).push(g);
  }
  return { move, locked };
}

const dayKey = (d?: DayPlan) => d ? JSON.stringify([[...(d.courtIds ?? []).map(String)].sort(), (d.windows ?? []).map((w) => [w.from.slice(0, 5), w.to.slice(0, 5)]).sort()]) : "";
/** Dates whose courts or hours differ (added and removed days included). */
export function changedDates(prev: readonly DayPlan[], next: readonly DayPlan[]): string[] {
  const before = new Map(prev.map((d) => [d.date, d])), after = new Map(next.map((d) => [d.date, d]));
  return [...new Set([...before.keys(), ...after.keys()])].filter((date) => dayKey(before.get(date)) !== dayKey(after.get(date))).sort();
}
/** Changed dates that players can already see — these need the organiser's confirmation. */
export const releasedDatesChanged = (prev: readonly DayPlan[], next: readonly DayPlan[], released: Record<string, string | null | undefined> | undefined) =>
  changedDates(prev, next).filter((date) => !!released?.[date]);

/**
 * The smallest change of hours that lets a game start at `time`: null when it already fits. Hours already used keep
 * their slot times — an earlier or later start that does not line up with them becomes its own time slot.
 */
export function extendToFit(day: { windows?: Window[] }, time: string, minutes: number): Window[] | null {
  if (!validTime(time) || !(minutes > 0)) return null;
  const t = toMin(time), end = t + minutes;
  const windows = (day.windows ?? []).filter((w) => validTime(w.from) && validTime(w.to)).map((w) => ({ from: w.from.slice(0, 5), to: w.to.slice(0, 5) }));
  const lines = (w: Window) => (((t - toMin(w.from)) % minutes) + minutes) % minutes === 0;
  if (windows.some((w) => lines(w) && t >= toMin(w.from) && end <= toMin(w.to))) return null;
  const earlier = windows.find((w) => lines(w) && t < toMin(w.from));
  if (earlier) return windows.map((w) => (w === earlier ? { ...w, from: toTime(t) } : w));
  const later = [...windows].reverse().find((w) => lines(w) && end > toMin(w.to));
  if (later) return windows.map((w) => (w === later ? { ...w, to: toTime(end) } : w));
  return [...windows, { from: toTime(t), to: toTime(end) }].sort((a, b) => a.from.localeCompare(b.from));
}

type CategoryGame = DailyGame & { group_number?: number | null };
/**
 * Provisional draw: each day that names primary categories takes those categories' unplaced games, earliest day first,
 * into its free, clash-free slots. Days without categories are left for the organiser; games that do not fit stay unassigned.
 */
export function placeByDayCategories<T extends CategoryGame>(days: readonly EditDay[], games: readonly T[], minutes: number, busy: Set<string> = new Set(), rest?: RestRule["pref"]): { placed: { id: string; slot: Slot }[]; unplaced: string[] } {
  const state = games.map((g) => ({ ...g }));
  const placed: { id: string; slot: Slot }[] = [];
  const wanted = new Set<string>();
  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const cats = day.categories ?? [];
    if (!cats.length) continue;
    const pool = state.filter((g) => !isLocked(g) && !gameSlot(g) && g.player_a_member_id && g.player_b_member_id && cats.includes(String(g.group_number ?? "")));
    pool.forEach((g) => wanted.add(g.id));
    // Players with the most games still to place go first, so nobody is left with only clashing slots.
    const left = new Map<string, number>();
    for (const g of pool) for (const p of [g.player_a_member_id, g.player_b_member_id]) if (p) left.set(p, (left.get(p) ?? 0) + 1);
    const load = (g: T) => (left.get(g.player_a_member_id ?? "") ?? 0) + (left.get(g.player_b_member_id ?? "") ?? 0);
    const r = fillDay([...pool].sort((a, b) => load(b) - load(a)), daySlots(day, minutes), state, busy, { pref: rest, minutes });
    for (const p of r.placed) {
      const g = state.find((x) => x.id === p.id);
      if (g) { g.scheduled_date = p.slot.date; g.scheduled_time = p.slot.time; g.court_id = p.slot.courtId; }
      placed.push(p);
    }
  }
  const done = new Set(placed.map((p) => p.id));
  return { placed, unplaced: [...wanted].filter((id) => !done.has(id)) };
}

/** The setup answers' copy of the days, rewritten from the saved record so the two can never differ. */
export function mirrorAnswerDays(answerDays: readonly any[] | null | undefined, days: readonly EditDay[]): any[] {
  const old = new Map((answerDays ?? []).map((d: any) => [d?.date, d]));
  return days.map((d) => ({ ...(old.get(d.date) ?? {}), date: d.date, venue: d.venue || old.get(d.date)?.venue || "", courts: String(d.courtIds.length), courtIds: [...d.courtIds], windows: d.windows.map((w) => ({ ...w })) }));
}
