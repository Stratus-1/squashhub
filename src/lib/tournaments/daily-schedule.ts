/**
 * Day-by-day fixture allocation (pure). The organiser picks which games play on a day and drops
 * them into that day's court slots (Courts & Dates windows ÷ slot length). Nothing here writes.
 */
export type DayPlan = { date: string; windows?: { from: string; to: string }[]; courtIds?: (string | number)[] };
export type Slot = { date: string; time: string; courtId: number };
export type DailyGame = {
  id: string; status?: string | null; winner_member_id?: string | null; is_bye?: boolean | null;
  scheduled_date?: string | null; scheduled_time?: string | null; court_id?: number | null;
  player_a_member_id?: string | null; partner_a_member_id?: string | null;
  player_b_member_id?: string | null; partner_b_member_id?: string | null;
};

const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(":").map(Number); return h * 60 + (m || 0); };
const toTime = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** Every whole slot of a day, ordered by time then court. */
export function daySlots(day: DayPlan, slotMinutes: number): Slot[] {
  if (!(slotMinutes > 0)) return [];
  const courts = (day.courtIds ?? []).map(Number).filter(Number.isFinite);
  const out: Slot[] = [];
  for (const w of day.windows ?? []) {
    for (let t = toMin(w.from); t + slotMinutes <= toMin(w.to); t += slotMinutes)
      for (const c of courts) out.push({ date: day.date, time: toTime(t), courtId: c });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.courtId - b.courtId);
}

export const isLocked = (g: DailyGame) =>
  !!g.is_bye || !!g.winner_member_id || ["completed", "in_progress", "walkover", "forfeit", "void", "walkover_void", "cancelled"].includes(String(g.status ?? ""));
export const players = (g: DailyGame) =>
  [g.player_a_member_id, g.partner_a_member_id, g.player_b_member_id, g.partner_b_member_id].filter(Boolean) as string[];
export const slotKey = (s: { date: string; time: string; courtId: number }) => `${s.date}|${s.time.slice(0, 5)}|${s.courtId}`;
export const gameSlotKey = (g: DailyGame) =>
  g.scheduled_date && g.scheduled_time && g.court_id != null ? slotKey({ date: g.scheduled_date, time: g.scheduled_time, courtId: g.court_id }) : null;

export const gameSlot = (g: DailyGame): Slot | null =>
  g.scheduled_date && g.scheduled_time && g.court_id != null
    ? { date: g.scheduled_date, time: g.scheduled_time.slice(0, 5), courtId: g.court_id } : null;

/** Not placed yet: no full slot (date + time + court). A draw can stamp a game with its round's date only; that is not a placement. */
export const isUnplaced = (g: DailyGame) => !gameSlot(g);

/** Preview both sides of a move/swap; the server checks again before committing. */
export function moveProblem(game: DailyGame, target: Slot, all: DailyGame[]): string | null {
  const other = all.find((g) => gameSlotKey(g) === slotKey(target));
  if (isLocked(game) || (other && isLocked(other))) return "Played or started games cannot be moved";
  if (other?.id === game.id) return "This game already occupies that slot";
  const rest = all.filter((g) => g.id !== game.id && g.id !== other?.id);
  if (clashAt(game, target.date, target.time, rest)) return "A player already plays at the destination time";
  const origin = gameSlot(game);
  if (other && origin && clashAt(other, origin.date, origin.time, rest)) return "A replacement player already plays at the original time";
  return null;
}

/** A player clash: someone in `g` already plays at that date+time in another game. */
export function clashAt(g: DailyGame, date: string, time: string, all: DailyGame[]): boolean {
  const mine = new Set(players(g));
  return all.some((o) => o.id !== g.id && o.scheduled_date === date && o.scheduled_time?.slice(0, 5) === time.slice(0, 5) && players(o).some((p) => mine.has(p)));
}

/** Manage → Draw generation "Rest between games" (`scheduling_prefs.rest`) as the day allocator reads it; `minutes` = one slot. */
export type RestRule = { pref?: "none" | "avoid" | "one" | "two" | null; minutes: number };

/** Someone in `g` starts another game on that date within `gap` minutes of `time` (gap = slots of rest × slot length). */
export function tooClose(g: DailyGame, date: string, time: string, all: DailyGame[], gap: number): boolean {
  if (!(gap > 0)) return false;
  const mine = new Set(players(g)), at = toMin(time);
  return all.some((o) => o.id !== g.id && o.scheduled_date === date && !!o.scheduled_time && Math.abs(toMin(o.scheduled_time) - at) <= gap && players(o).some((p) => mine.has(p)));
}

/** A time a player said they cannot play (minutes from midnight). */
export type AwayTime = { memberId: string; date: string; start: number; end: number };
/** Someone in `g` said they cannot play during a game of `minutes` starting at `time` on `date`. */
export function awayAt(g: DailyGame, date: string, time: string, away: readonly AwayTime[] | undefined, minutes: number): boolean {
  if (!away?.length) return false;
  const mine = new Set(players(g)), at = toMin(time);
  return away.some((a) => a.date === date && mine.has(a.memberId) && a.start < at + Math.max(minutes, 1) && a.end > at);
}

/**
 * Places games into the earliest free, clash-free slots of the day. Returns assignments + games that did not fit.
 * `rest`: "one"/"two" never place a player within that many slots of another of their games (the game stays
 * unplaced instead); "avoid" prefers a slot that is not back-to-back and falls back to any clash-free slot.
 * `away`: a game is never placed inside a time one of its players said they cannot play (hard, like a clash).
 */
export function fillDay(picked: DailyGame[], slots: Slot[], all: DailyGame[], busy: Set<string> = new Set(), rest?: RestRule, away?: { times: readonly AwayTime[]; minutes: number }) {
  const step = rest && rest.minutes > 0 ? rest.minutes : 0;
  const hard = step * (rest?.pref === "one" ? 1 : rest?.pref === "two" ? 2 : 0), soft = rest?.pref === "avoid" ? step : 0;
  const state = all.map((g) => ({ ...g }));
  const taken = new Set([...busy, ...state.map(gameSlotKey).filter(Boolean) as string[]]);
  const placed: { id: string; slot: Slot }[] = [], unplaced: string[] = [];
  for (const p of picked) {
    const g = state.find((x) => x.id === p.id) ?? { ...p };
    if (isLocked(g)) { unplaced.push(p.id); continue; }
    const open = slots.filter((s) => !taken.has(slotKey(s)) && !clashAt(g, s.date, s.time, state) && !tooClose(g, s.date, s.time, state, hard) && !awayAt(g, s.date, s.time, away?.times, away?.minutes ?? step));
    const s = (soft ? open.find((s) => !tooClose(g, s.date, s.time, state, soft)) : undefined) ?? open[0];
    if (!s) { unplaced.push(p.id); continue; }
    taken.add(slotKey(s));
    g.scheduled_date = s.date; g.scheduled_time = s.time; g.court_id = s.courtId;
    if (!state.includes(g)) state.push(g);
    placed.push({ id: p.id, slot: s });
  }
  return { placed, unplaced };
}

/** Daily-mode games on a day that has not been released stay hidden from players. */
export function hiddenFromPlayers(g: { scheduled_date?: string | null; scheduled_time?: string | null }, daily: boolean, released: Record<string, string | null | undefined>) {
  if (!daily) return false;
  // A date without a time is only the draw's round date, not a placement on a released day.
  return !g.scheduled_date || g.scheduled_time === null || !released[g.scheduled_date];
}

/** Organiser list order: placed games by day, time then court; unscheduled games last. */
export function chronological<T extends DailyGame>(games: T[]): T[] {
  const key = (g: T) => (g.scheduled_date ? `${g.scheduled_date}|${(g.scheduled_time ?? "99:99").slice(0, 5)}|${String(g.court_id ?? 0).padStart(6, "0")}` : "9999");
  return [...games].sort((a, b) => key(a).localeCompare(key(b)));
}

/** Organiser list filter: "all", a category ("2") or one pool of it ("2:1"). */
export function inCategory(g: { group_number?: number | null; pool_number?: number | null }, filter: string): boolean {
  if (filter === "all") return true;
  const [group, pool] = filter.split(":");
  return String(g.group_number ?? "") === group && (pool === undefined || String(g.pool_number ?? "") === pool);
}

/** Case-insensitive player or partner search; an empty search keeps every game. */
export function matchesPlayerName(g: DailyGame, query: string, names: ReadonlyMap<string, string>): boolean {
  const search = query.trim().toLocaleLowerCase();
  if (!search) return true;
  return players(g).some((id) => (names.get(id) ?? "").toLocaleLowerCase().includes(search));
}

/** "Primary categories for the day": Auto-fill uses only the ticked categories; none ticked means every category. */
export function inPrimaryCategories(g: { group_number?: number | null }, primary: readonly string[]): boolean {
  return !primary.length || primary.includes(String(g.group_number ?? ""));
}

export type DefaultSlot = { id: string; date: string | null; time: string | null; courtId: number | null };
/**
 * "Restore default for the day": only the chosen day changes. Games whose default slot is on that day go back to it;
 * any other movable game sitting on that day returns to the unassigned list. Other days are never touched.
 */
export function restoreDayPlan(defaults: DefaultSlot[], games: DailyGame[], day: string): { id: string; target: Slot | null }[] {
  const out: { id: string; target: Slot | null }[] = [];
  const byId = new Map(defaults.map((d) => [d.id, d]));
  for (const g of games) {
    if (isLocked(g)) continue;
    const d = byId.get(g.id);
    const target = d && d.date === day && d.time && d.courtId != null ? { date: d.date, time: d.time.slice(0, 5), courtId: d.courtId } : null;
    if (target) { if (gameSlotKey(g) !== slotKey(target)) out.push({ id: g.id, target }); }
    else if (g.scheduled_date === day && gameSlot(g)) out.push({ id: g.id, target: null });
  }
  return out;
}

type Placement = { date: string | null; time: string | null; courtId: number | null };
/** Step-by-step undo: the exact reverse of one saved step (each game back where it was, stale-checked against where the step put it). */
export function undoChanges<T extends Placement & { id: string; expected: Placement }>(changes: T[]): (Placement & { id: string; expected: Placement })[] {
  return changes.map((c) => ({ id: c.id, ...c.expected, expected: { date: c.date, time: c.time, courtId: c.courtId } }));
}
