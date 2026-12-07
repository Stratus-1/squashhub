import { jsPDF } from "jspdf";
import { drawClubHeader, type PdfLogo } from "./pdf-header";
import { minutesNumbers, type MinutesContent } from "./minutes";

/**
 * Minutes as a PDF, under the club logo and name. A draft carries its label at the top and in every page footer; signed
 * minutes end with the Chairman's signature, name and signing date.
 */
export function buildMinutesPdf(input: {
  clubName: string; logo?: PdfLogo | null; content: MinutesContent; draftLabel?: string | null; approvedOn?: string | null;
  signature?: { dataUrl: string; name: string; signedOn: string } | null;
}): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 20;
  const width = W - 2 * M;
  let y = 14;
  const room = (h: number) => { if (y + h > H - 22) { doc.addPage(); y = M; } };
  const para = (text: string, opts: { size?: number; bold?: boolean; indent?: number; gap?: number; colour?: number } = {}) => {
    const size = opts.size ?? 10.5, indent = opts.indent ?? 0, lh = size * 0.47;
    doc.setFont("helvetica", opts.bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(opts.colour ?? 0);
    for (const block of text.split("\n")) {
      const lines = block.trim() ? (doc.splitTextToSize(block, width - indent) as string[]) : [""];
      for (const line of lines) { room(lh); doc.text(line, M + indent, y); y += lh; }
    }
    doc.setTextColor(0);
    y += opts.gap ?? 2;
  };
  const centred = (text: string, size: number, bold: boolean, colour = 0) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(colour);
    for (const line of doc.splitTextToSize(text, width) as string[]) { room(size * 0.5); doc.text(line, W / 2, y, { align: "center" }); y += size * 0.5; }
    doc.setTextColor(0);
  };

  if (input.draftLabel) { centred(input.draftLabel.toUpperCase(), 10, true, 150); y += 1; }
  y = drawClubHeader(doc, { clubName: input.clubName, logo: input.logo, top: y, margin: M });
  centred(input.content.heading, 12.5, true); y += 1;
  if (input.content.meetingLine.trim()) centred(input.content.meetingLine, 10.5, false);
  y += 7;

  if (input.content.attendance.trim()) { para("Present", { bold: true, gap: 0.5 }); para(input.content.attendance, { gap: 3 }); }
  if (input.content.apologies.trim()) { para("Apologies", { bold: true, gap: 0.5 }); para(input.content.apologies, { gap: 3 }); }

  const numbers = minutesNumbers(input.content.sections);
  input.content.sections.forEach((s, k) => {
    room(12);
    const indent = s.sub ? 6 : 0;
    para(`${numbers[k]}${s.sub ? "" : "."} ${s.title}`, { bold: true, gap: 0.8, indent });
    // A heading whose discussion is recorded under its sub-points needs no line of its own.
    if (!s.text.trim() && !s.sub && input.content.sections[k + 1]?.sub) { y += 1.5; return; }
    para(s.text.trim() || "No discussion recorded.", { indent: indent + 6, gap: 3.5, colour: s.text.trim() ? 0 : 120 });
  });
  if (input.content.closing.trim()) para(input.content.closing, { gap: 3 });
  if (input.approvedOn) para(`Approved on ${input.approvedOn}.`, { gap: 3 });

  if (input.signature) {
    room(42);
    y += 6;
    try { doc.addImage(input.signature.dataUrl, "PNG", M, y, 50, 18); } catch { /* an unreadable image must not stop the minutes */ }
    y += 21;
    doc.setDrawColor(120); doc.line(M, y, M + 70, y); y += 5;
    para(`${input.signature.name}, Chairman`, { bold: true, gap: 0.5 });
    para(`Signed electronically on ${input.signature.signedOn}`, { size: 9.5, colour: 90 });
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(120);
    if (input.draftLabel) doc.text(input.draftLabel, M, H - 10);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 10, { align: "right" });
  }
  doc.setTextColor(0);
  return doc;
}
