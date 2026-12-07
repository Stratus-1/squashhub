/**
 * Meeting minutes helpers (pure). The server decides who may edit or sign
 * (`meeting_minutes_save`, `meeting_minutes_sign`); these only shape the wording.
 */
import { agendaNumbers, cleanAgenda, reorderAgenda, standardAgenda, type AgendaItem } from "@/lib/agm/agenda";

export type MeetingKind = "committee" | "agm";
export type MeetingDoc = { name: string; path: string; item?: string };
export type MinutesSection = { id: string; title: string; text: string; fromRecording?: boolean; sub?: boolean };
/** Section numbers follow the agenda: 1, 2, 2.1, 2.2, 3. */
export const minutesNumbers = (sections: { sub?: boolean }[]) => agendaNumbers(sections);
export type MinutesContent = {
  heading: string;
  meetingLine: string;
  attendance: string;
  apologies: string;
  sections: MinutesSection[];
  closing: string;
};
export type RecordingDraftLine = { item_id: string; text: string };

/** Standard order of business for a committee meeting; the club edits, removes or adds points. */
export const COMMITTEE_AGENDA: { title: string; note?: string }[] = [
  { title: "Welcome and apologies" },
  { title: "Approval of the minutes of the previous meeting" },
  { title: "Matters arising from the previous minutes" },
  { title: "Treasurer's report" },
  { title: "General" },
  { title: "Date of the next meeting" },
  { title: "Closure" },
];

export function committeeAgenda(makeId: () => string = () => crypto.randomUUID()): AgendaItem[] {
  return COMMITTEE_AGENDA.map((p) => ({ id: makeId(), ...p }));
}

/**
 * First draft of the minutes: one section per agenda point, in agenda order, with the files
 * tabled under a point listed there. Discussion and decisions are left for the secretary —
 * nothing is invented.
 */
export function prefillMinutes(input: {
  kind: MeetingKind; clubName: string; title: string; meetingLine: string;
  agenda: AgendaItem[] | null | undefined; documents?: MeetingDoc[] | null; makeId?: () => string;
}): MinutesContent {
  let agenda = cleanAgenda(input.agenda);
  if (!agenda.length) agenda = input.kind === "agm" ? standardAgenda(input.makeId) : committeeAgenda(input.makeId);
  const docs = input.documents ?? [];
  return {
    heading: `Minutes of the ${input.title.trim() || (input.kind === "agm" ? "Annual General Meeting" : "committee meeting")}`,
    meetingLine: input.meetingLine.trim(),
    attendance: input.kind === "agm" ? "As per the signed attendance register." : "",
    apologies: "",
    sections: agenda.map((a) => {
      const tabled = docs.filter((d) => d.item === a.id).map((d) => d.name);
      return { id: a.id, title: a.title, text: tabled.length ? `Tabled: ${tabled.join(", ")}.` : "", ...(a.sub ? { sub: true } : {}) };
    }),
    closing: "",
  };
}

/** Shape whatever was saved into a complete MinutesContent (old or partial rows never crash the editor). */
export function normaliseMinutes(raw: unknown): MinutesContent {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<MinutesContent>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    heading: str(c.heading), meetingLine: str(c.meetingLine), attendance: str(c.attendance), apologies: str(c.apologies), closing: str(c.closing),
    sections: (Array.isArray(c.sections) ? c.sections : [])
      .filter((s) => s && typeof s.id === "string")
      .map((s, k) => ({ id: s.id, title: str(s.title), text: str(s.text), ...(s.fromRecording ? { fromRecording: true } : {}), ...(s.sub && k > 0 ? { sub: true } : {}) })),
  };
}

/** Why the minutes cannot go for signature yet, or null when they can. */
export function minutesNotReady(content: MinutesContent): string | null {
  if (!content.heading.trim()) return "Give the minutes a heading";
  if (!content.sections.some((s) => s.text.trim())) return "Write the minutes before sending them for signature";
  return null;
}

/**
 * Brief notes written from a recording go into the draft without touching the secretary's own
 * wording: an empty point is filled, a point that so far only holds recording notes gets the new
 * notes added, and a point the secretary typed is left alone (counted as skipped). A recording made
 * for one specific point (`addToTyped`) is added below that point's typed wording instead, never replacing it.
 */
export function applyRecordingDraft(content: MinutesContent, draft: RecordingDraftLine[] | null | undefined, opts: { addToTyped?: boolean } = {}) {
  let filled = 0, skipped = 0;
  const byId = new Map<string, string>();
  for (const d of draft ?? []) {
    const text = String(d?.text ?? "").trim();
    if (!d?.item_id || !text) continue;
    byId.set(d.item_id, byId.has(d.item_id) ? `${byId.get(d.item_id)}\n${text}` : text);
  }
  const known = new Set(content.sections.map((s) => s.id));
  for (const id of byId.keys()) if (!known.has(id)) skipped++;
  const sections = content.sections.map((s) => {
    const text = byId.get(s.id);
    if (!text) return s;
    if (!s.text.trim()) { filled++; return { ...s, text, fromRecording: true }; }
    if (s.fromRecording) {
      if (s.text.includes(text)) return s;
      filled++; return { ...s, text: `${s.text.trim()}\n${text}` };
    }
    if (opts.addToTyped) {
      if (s.text.includes(text)) return s;
      filled++; return { ...s, text: `${s.text.trim()}\n\n${text}` };
    }
    skipped++; return s;
  });
  return { content: { ...content, sections }, filled, skipped };
}

/** Title of the minutes in the club's Documents. */
export function minutesDocumentTitle(heading: string, draft: boolean): string {
  const base = heading.trim().replace(/\s+/g, " ").slice(0, 180) || "Minutes";
  return draft ? `${base} (draft)` : base;
}

export const DRAFT_AGM_LABEL = "Draft – to be approved at the next AGM";
export const DRAFT_LABEL = "Draft – not signed";

/**
 * A new empty sub-point under the main point that `id` belongs to, placed after that point's
 * existing sub-points — minutes may carry more detail than the agenda did.
 */
export function addSubPoint(sections: MinutesSection[], id: string, newId: string): MinutesSection[] {
  const index = sections.findIndex((s) => s.id === id);
  if (index < 0) return sections;
  let end = index + 1;
  while (end < sections.length && sections[end].sub) end++;
  return [...sections.slice(0, end), { id: newId, title: "", text: "", sub: true }, ...sections.slice(end)];
}

/** Drag a point of the minutes onto another: a main point moves with its sub-points, a sub-point alone. */
export function reorderSections(sections: MinutesSection[], activeId: string, overId: string): MinutesSection[] {
  return reorderAgenda(sections as unknown as AgendaItem[], activeId, overId) as unknown as MinutesSection[];
}

/** Turns a point into a sub-point of the one above it, or back into a main point; the first point stays main. */
export function toggleSectionSub(sections: MinutesSection[], id: string): MinutesSection[] {
  const index = sections.findIndex((s) => s.id === id);
  if (index <= 0) return sections;
  return sections.map((s, k) => {
    if (k !== index) return s;
    const { sub, ...rest } = s;
    return sub ? rest : { ...rest, sub: true };
  });
}
