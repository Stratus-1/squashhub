import { gameSlotKey, isLocked, players, slotKey, type DailyGame, type Slot } from "./daily-schedule";

export type ImportGame = DailyGame & { group_number?: number | null; pool_number?: number | null };
export type ScheduleRow = { row: number; time: string; court: string; sideA: string; sideB: string; category: string; pool: string; fixtureId: string; date: string; source?: string };
export type ScheduleSheet = { rows: ScheduleRow[]; errors: string[]; weekday?: number };
export type ImportPlacement = { id: string; slot: Slot };
export type ImportChange = { id: string; date: string | null; time: string | null; courtId: number | null; expected: { date: string | null; time: string | null; courtId: number | null } };
const text = (v: unknown) => String(v ?? "").trim();
export const scheduleName = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function scheduleTime(value: unknown): string {
  if (typeof value === "number" && value >= 0 && value < 1) {
    const minutes = Math.round(value * 1440);
    if (minutes < 1440) return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  if (value instanceof Date) return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
  const m = text(value).match(/^(\d{1,2})[:h.](\d{2})(?::\d{2})?$/i);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
}

function dateText(value: unknown) {
  if (value instanceof Date) return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  return text(value);
}

/** Reads either a Court 1..N grid like the No Frills sheets, or a row-per-fixture table. No guesses from seed positions. */
export function parseScheduleSheet(cells: unknown[][]): ScheduleSheet {
  const result: ScheduleSheet = { rows: [], errors: [] };
  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  for (const row of cells.slice(0, 2)) for (const cell of row) {
    const weekday = weekdays.indexOf(text(cell).toLowerCase());
    if (weekday >= 0) result.weekday = weekday;
  }
  const headerIndex = cells.findIndex((r) => r.some((v) => scheduleName(text(v)) === "time") && r.some((v) => scheduleName(text(v)) === "court"));
  if (headerIndex >= 0) {
    const headers = cells[headerIndex].map((v) => scheduleName(text(v)));
    const read = (row: unknown[], keys: string[]) => row[headers.findIndex((h) => keys.includes(h))];
    if (!headers.includes("fixture id") && (!headers.includes("side a") || !headers.includes("side b"))) {
      result.errors.push("The table needs Fixture ID or both Side A and Side B columns."); return result;
    }
    for (let i = headerIndex + 1; i < cells.length; i++) {
      const row = cells[i]; if (!row.some((v) => text(v))) continue;
      result.rows.push({ row: i + 1, time: scheduleTime(read(row, ["time"])), court: text(read(row, ["court"])), sideA: text(read(row, ["side a"])), sideB: text(read(row, ["side b"])), category: text(read(row, ["category"])), pool: text(read(row, ["pool"])), fixtureId: text(read(row, ["fixture id"])), date: dateText(read(row, ["date"])) });
    }
  } else {
    const gridIndex = cells.findIndex((r) => r.filter((v) => /^(court|couret)\s*\d+/i.test(text(v))).length > 0);
    if (gridIndex < 0) { result.errors.push("No court grid or Time / Court table was found."); return result; }
    const courts = cells[gridIndex].flatMap((v, column) => {
      const match = text(v).match(/^(?:court|couret)\s*(\d+)/i);
      return match ? [{ column, court: `Court ${match[1]}` }] : [];
    });
    for (let i = gridIndex + 1; i < cells.length; i++) {
      const row = cells[i];
      for (const court of courts) {
        const [code = "", positions = "", a = "", b = ""] = row.slice(court.column, court.column + 4).map(text);
        if (![code, positions, a, b].some(Boolean)) continue;
        const match = code.match(/^([MLX])([AB])?\s*\d*$/i);
        result.rows.push({ row: i + 1, time: scheduleTime(row[0]), court: court.court, sideA: a, sideB: b, category: match ? ({ M: "Mens", L: "Ladies", X: "Mixed" }[match[1].toUpperCase()] ?? "") : code, pool: match?.[2]?.toUpperCase() ?? "", fixtureId: "", date: "" });
      }
    }
  }
  if (!result.rows.length) result.errors.push("The sheet contains no fixture rows.");
  return result;
}

/** Full-workbook projection: preserve explicit dates; infer a weekday only when exactly one configured date fits. */
export function combineScheduleSheets(sheets: Record<string, unknown[][]>, included: string[], dates: string[]): ScheduleSheet {
  const rows: ScheduleRow[] = [], errors: string[] = [];
  for (const source of included) {
    const parsed = parseScheduleSheet(sheets[source] ?? []);
    errors.push(...parsed.errors.map((error) => `${source}: ${error}`));
    const weekdayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const weekday = parsed.weekday ?? weekdayNames.findIndex((name) => source.toLowerCase().includes(name));
    const matchingDates = dates.filter((date) => date === source || (weekday >= 0 && new Date(date + "T12:00").getDay() === weekday));
    const inferred = matchingDates.length === 1 ? matchingDates[0] : "";
    rows.push(...parsed.rows.map((row) => ({ ...row, source, date: row.date || inferred })));
  }
  if (!included.length) errors.push("Select at least one schedule sheet.");
  return { rows, errors };
}

function sideMatches(input: string, ids: (string | null | undefined)[], names: ReadonlyMap<string, string>) {
  const wanted = input.split(/\s*(?:&|\+)\s*/).map(scheduleName).filter(Boolean);
  const actual = ids.filter((id): id is string => !!id).map((id) => scheduleName(names.get(id) ?? ""));
  if (!wanted.length || wanted.length !== actual.length || actual.some((n) => !n)) return false;
  const fits = (a: string, b: string) => a === b || (!a.includes(" ") && a === b.split(" ")[0]);
  return wanted.length === 1 ? fits(wanted[0], actual[0]) : (fits(wanted[0], actual[0]) && fits(wanted[1], actual[1])) || (fits(wanted[0], actual[1]) && fits(wanted[1], actual[0]));
}

export function matchingScheduleGames(row: ScheduleRow, games: ImportGame[], names: ReadonlyMap<string, string>, categories: ReadonlyMap<number, string>): ImportGame[] {
  if (row.fixtureId) return games.filter((g) => g.id === row.fixtureId);
  const category = scheduleName(row.category).replace(/\b(doubles|singles)\b/g, "").trim();
  const pool = /^[AB]$/i.test(row.pool) ? row.pool.toUpperCase().charCodeAt(0) - 64 : Number(row.pool);
  return games.filter((g) => {
    const label = scheduleName(categories.get(g.group_number ?? 0) ?? "").replace(/\b(doubles|singles)\b/g, "").trim();
    if (category && category !== label && category !== String(g.group_number)) return false;
    if (row.pool && pool !== g.pool_number) return false;
    const a = [g.player_a_member_id, g.partner_a_member_id], b = [g.player_b_member_id, g.partner_b_member_id];
    return (sideMatches(row.sideA, a, names) && sideMatches(row.sideB, b, names)) || (sideMatches(row.sideA, b, names) && sideMatches(row.sideB, a, names));
  });
}

export function importCourtId(court: string, courts: ReadonlyMap<number, string>): number | null {
  const matches = [...courts].filter(([, name]) => scheduleName(name) === scheduleName(court));
  return matches.length === 1 ? matches[0][0] : null;
}

/** Validates the whole final plan, so legitimate simultaneous relocations work without silent swaps or partial writes. */
export function previewScheduleImport(placements: ImportPlacement[], games: ImportGame[], slots: Slot[], minutes: number): { changes: ImportChange[]; errors: string[] } {
  const errors: string[] = [], changes: ImportChange[] = [];
  const ids = new Set<string>(), allowed = new Set(slots.map(slotKey));
  for (const p of placements) {
    const g = games.find((g) => g.id === p.id);
    if (!g) { errors.push("A selected fixture no longer exists."); continue; }
    if (ids.has(p.id)) errors.push("The same fixture appears more than once.");
    ids.add(p.id);
    if (!allowed.has(slotKey(p.slot))) errors.push(`${p.slot.time}: outside the selected day's court slots.`);
    if (gameSlotKey(g) === slotKey(p.slot)) continue;
    if (isLocked(g)) { errors.push("Played or started games cannot be moved."); continue; }
    changes.push({ id: g.id, date: p.slot.date, time: p.slot.time, courtId: p.slot.courtId, expected: { date: g.scheduled_date ?? null, time: g.scheduled_time?.slice(0, 5) ?? null, courtId: g.court_id ?? null } });
  }
  const final = games.map((g) => {
    const p = placements.find((p) => p.id === g.id);
    return p ? { ...g, scheduled_date: p.slot.date, scheduled_time: p.slot.time, court_id: p.slot.courtId } : g;
  });
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  for (const p of placements) {
    const g = final.find((g) => g.id === p.id); if (!g) continue;
    for (const other of final) {
      if (other.id === g.id || other.scheduled_date !== p.slot.date || !other.scheduled_time || other.status === "cancelled") continue;
      if (Math.abs(toMinutes(other.scheduled_time) - toMinutes(p.slot.time)) >= minutes) continue;
      if (other.court_id === p.slot.courtId) errors.push(`${p.slot.time}: court already occupied by another fixture.`);
      if (players(g).some((id) => players(other).includes(id))) errors.push(`${p.slot.time}: a player is already playing in this time slot.`);
    }
  }
  return { changes, errors: [...new Set(errors)] };
}