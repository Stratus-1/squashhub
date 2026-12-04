import { jsPDF } from "jspdf";
import { cleanAgenda, type AgendaItem } from "./agenda";

/** Printable one-page-or-more agenda: title, meeting line, numbered points with their notes. */
export function buildAgmAgendaPdf(input: { title: string; meeting?: string; items: AgendaItem[] }): jsPDF {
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
  cleanAgenda(input.items).forEach((it, k) => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(11);
    const title = doc.splitTextToSize(it.title, W - 2 * M - 10) as string[];
    doc.setFontSize(9.5);
    const note = it.note ? (doc.splitTextToSize(it.note, W - 2 * M - 10) as string[]) : [];
    if (y + title.length * 5.5 + note.length * 4.5 > H - M) { doc.addPage(); y = M; }
    doc.setFontSize(11); doc.setTextColor(0);
    doc.text(`${k + 1}.`, M, y);
    for (const line of title) { doc.text(line, M + 10, y); y += 5.5; }
    if (note.length) {
      doc.setFontSize(9.5); doc.setTextColor(90);
      for (const line of note) { doc.text(line, M + 10, y); y += 4.5; }
      doc.setTextColor(0);
    }
    y += 3;
  });
  return doc;
}
