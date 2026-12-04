/**
 * AGM agenda helpers (pure). The server (`agm_update_agenda`) decides who may
 * change an agenda; these only shape it for the editor, the invitation and the PDF.
 */
import type { AgmDocument } from "./ballot";

export type AgendaItem = { id: string; title: string; note?: string };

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
    out.push(note ? { id: it.id, title, note } : { id: it.id, title });
  }
  return out;
}

/** Moves a point one place up (-1) or down (+1); out-of-range moves change nothing. */
export function moveAgendaItem(items: AgendaItem[], index: number, dir: -1 | 1): AgendaItem[] {
  const to = index + dir;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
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
  return `<p><strong>Agenda</strong></p><ol>${list.map((i) => `<li>${esc(i.title)}${i.note ? ` <em>(${esc(i.note)})</em>` : ""}</li>`).join("")}</ol>`;
}
