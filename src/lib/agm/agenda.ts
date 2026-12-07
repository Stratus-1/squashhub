/**
 * AGM agenda helpers (pure). The server (`agm_update_agenda`) decides who may
 * change an agenda; these only shape it for the editor, the invitation and the PDF.
 */
import type { AgmDocument } from "./ballot";

/** `sub` marks a sub-point of the main point above it (shown as 6.1, 6.2 …). */
export type AgendaItem = { id: string; title: string; note?: string; sub?: boolean };

export const AGENDA_MAX_ITEMS = 40;

/** Standard order of business for a club AGM; the club edits, removes or adds points. */
export const STANDARD_AGENDA: { title: string; note?: string }[] = [
  { title: "Welcome and apologies" },
  { title: "Confirmation that the meeting is duly constituted", note: "Notice of the meeting and quorum" },
  { title: "Approval of the minutes of the previous AGM" },
  { title: "Matters arising from the previous minutes" },
  { title: "Chairperson's report" },
  { title: "Treasurer's report and financial statements" },
  { title: "Budget and membership fees for the coming year" },
  { title: "Club Captain's report" },
  { title: "Election of the committee" },
  { title: "General" },
  { title: "Date of the next meeting" },
  { title: "Closure" },
];

const newId = () => crypto.randomUUID();

export function standardAgenda(makeId: () => string = newId): AgendaItem[] {
  return STANDARD_AGENDA.map((p) => ({ id: makeId(), ...p }));
}

/** What gets saved and sent: trimmed points in order, blank points and blank notes dropped. */
export function cleanAgenda(items: AgendaItem[] | null | undefined): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    const title = String(it?.title ?? "").trim();
    if (!it?.id || !title) continue;
    const note = String(it.note ?? "").trim();
    // A sub-point needs a main point above it, so the first point is always a main point.
    out.push({ id: it.id, title, ...(note ? { note } : {}), ...(it.sub && out.length ? { sub: true as const } : {}) });
  }
  return out;
}

/** Numbers as shown everywhere: main points 1, 2, 3 and their sub-points 2.1, 2.2. */
export function agendaNumbers(items: { sub?: boolean }[]): string[] {
  let main = 0, sub = 0;
  return items.map((it) => {
    if (it.sub && main > 0) return `${main}.${++sub}`;
    main++; sub = 0;
    return String(main);
  });
}

const firstIsMain = <T extends { sub?: boolean }>(items: T[]): T[] =>
  items.length && items[0].sub ? [{ ...items[0], sub: undefined }, ...items.slice(1)] : items;

/** A main point travels with its sub-points; a sub-point travels alone. Returns [start, end). */
function blockOf(items: AgendaItem[], index: number): [number, number] {
  let end = index + 1;
  if (!items[index].sub) while (end < items.length && items[end].sub) end++;
  return [index, end];
}

/**
 * Drag-and-drop: the dragged point is dropped on another point.
 * - A main point (with its sub-points) lands before or after the whole main point it is dropped on.
 * - A sub-point dropped on a main point goes under that heading; dropped on a sub-point it lands beside it.
 */
export function reorderAgenda(items: AgendaItem[], activeId: string, overId: string): AgendaItem[] {
  const from = items.findIndex((i) => i.id === activeId);
  const over = items.findIndex((i) => i.id === overId);
  if (from < 0 || over < 0 || from === over) return items;
  const [start, end] = blockOf(items, from);
  if (over >= start && over < end) return items;
  const block = items.slice(start, end);
  const rest = [...items.slice(0, start), ...items.slice(end)];
  let target = rest.findIndex((i) => i.id === overId);
  let at: number;
  if (items[from].sub) {
    at = !rest[target].sub || from < over ? target + 1 : target;
  } else {
    while (rest[target].sub && target > 0) target--;
    at = from < over ? blockOf(rest, target)[1] : target;
  }
  return firstIsMain([...rest.slice(0, at), ...block, ...rest.slice(at)]);
}

/** Turns a main point into a sub-point of the point above it, or back; the first point stays a main point. */
export function toggleAgendaSub(items: AgendaItem[], id: string): AgendaItem[] {
  const index = items.findIndex((i) => i.id === id);
  if (index <= 0) return items;
  return items.map((it, k) => (k === index ? { ...it, sub: it.sub ? undefined : true } : it));
}

/**
 * Moves a point one place up (-1) or down (+1); out-of-range moves change nothing.
 * A main point steps over the neighbouring main point together with its sub-points; a sub-point
 * steps one line, which also carries it under the previous or next heading.
 */
export function moveAgendaItem(items: AgendaItem[], index: number, dir: -1 | 1): AgendaItem[] {
  const to = index + dir;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  if (items[index].sub) {
    if (to === 0) return items;
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    return next;
  }
  let neighbour = to;
  if (dir === 1) neighbour = blockOf(items, index)[1];
  else while (neighbour > 0 && items[neighbour].sub) neighbour--;
  if (neighbour >= items.length) return items;
  return reorderAgenda(items, items[index].id, items[neighbour].id);
}

/** Documents attached to an agenda point, and the rest (incl. documents whose point was removed). */
export function splitAgendaDocuments(items: AgendaItem[], docs: AgmDocument[] | null | undefined) {
  const ids = new Set(items.map((i) => i.id));
  const byItem: Record<string, AgmDocument[]> = {};
  const other: AgmDocument[] = [];
  for (const d of docs ?? []) {
    if (d.item && ids.has(d.item)) (byItem[d.item] ??= []).push(d);
    else other.push(d);
  }
  return { byItem, other };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Numbered agenda for the invitation email; empty string when there is no agenda. */
export function agendaEmailHtml(items: AgendaItem[] | null | undefined): string {
  const list = cleanAgenda(items);
  if (!list.length) return "";
  const line = (i: AgendaItem) => `${esc(i.title)}${i.note ? ` <em>(${esc(i.note)})</em>` : ""}`;
  let html = "";
  list.forEach((i, k) => {
    if (i.sub) return;
    const subs: AgendaItem[] = [];
    for (let j = k + 1; j < list.length && list[j].sub; j++) subs.push(list[j]);
    html += `<li>${line(i)}${subs.length ? `<ol>${subs.map((s) => `<li>${line(s)}</li>`).join("")}</ol>` : ""}</li>`;
  });
  return `<p><strong>Agenda</strong></p><ol>${html}</ol>`;
}
