import { jsPDF } from "jspdf";
import { agendaNumbers, cleanAgenda, type AgendaItem } from "./agenda";

/** Printable one-page-or-more agenda: title, meeting line, numbered points with their notes. */
export function buildAgmAgendaPdf(input: { title: string; meeting?: string; items: AgendaItem[]; documents?: { name: string; item?: string }[] }): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 20;
  let y = 24;
  doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  for (const line of doc.splitTextToSize(input.title, W - 2 * M)) { doc.text(line, W / 2, y, { align: "center" }); y += 7; }
  if (input.meeting) {
    doc.setFont("helvetica", "normal"); doc.setFontSize(11);
    for (const line of doc.splitTextToSize(input.meeting, W - 2 * M)) { doc.text(line, W / 2, y, { align: "center" }); y += 5.5; }
  }
  y += 6;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text("AGENDA", W / 2, y, { align: "center" });
  y += 10;
  const list = cleanAgenda(input.items);
  const numbers = agendaNumbers(list);
  list.forEach((it, k) => {
    const indent = it.sub ? 8 : 0;
    doc.setFont("helvetica", "normal"); doc.setFontSize(11);
    const title = doc.splitTextToSize(it.title, W - 2 * M - 10 - indent) as string[];
    doc.setFontSize(9.5);
    // Files uploaded on a point form part of the agenda and are listed under it.
    const files = (input.documents ?? []).filter((d) => d.item === it.id).map((d) => `Attached: ${d.name}`);
    const note = [it.note, ...files].filter(Boolean).flatMap((t) => doc.splitTextToSize(t as string, W - 2 * M - 10 - indent) as string[]);
    if (y + title.length * 5.5 + note.length * 4.5 > H - M) { doc.addPage(); y = M; }
    doc.setFontSize(11); doc.setTextColor(0);
    doc.text(it.sub ? numbers[k] : `${numbers[k]}.`, M + indent, y);
    for (const line of title) { doc.text(line, M + 10 + indent, y); y += 5.5; }
    if (note.length) {
      doc.setFontSize(9.5); doc.setTextColor(90);
      for (const line of note) { doc.text(line, M + 10 + indent, y); y += 4.5; }
      doc.setTextColor(0);
    }
    y += 3;
  });
  return doc;
}
