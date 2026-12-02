/**
 * Annual Financial Statements — PDF. Renders the document model only; the
 * reviewer's own signed report (a PDF they supply) is slotted in unchanged.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { afsAmount, type AfsDocument, type AfsRow } from "./afs-document";

const M = 20, W = 210, H = 297, TOP = 34, BOTTOM = H - 18;

export interface AfsLogo { dataUrl: string; width: number; height: number }
/** Loads the club logo for the PDF; a logo that cannot be read is simply left out. */
export async function loadAfsLogo(url?: string | null): Promise<AfsLogo | null> {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    const dataUrl = await new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = fail; r.readAsDataURL(blob); });
    const img = await new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = dataUrl; });
    // Re-drawn as PNG so any uploaded image type (WebP, SVG) prints.
    const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  } catch { return null; }
}
const fit = (logo: AfsLogo, maxW: number, maxH: number) => { const k = Math.min(maxW / logo.width, maxH / logo.height); return { w: logo.width * k, h: logo.height * k }; };

function render(model: AfsDocument, indexPages: Record<string, number>, reviewerPages: number, logo: AfsLogo | null) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const starts: Record<string, number> = {};
  const titles: Array<{ from: number; title: string; plain: boolean }> = [];
  let y = TOP;
  const page = () => doc.getNumberOfPages();
  const need = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = TOP; } };
  const para = (text: string, opts: { bold?: boolean; size?: number; gap?: number } = {}) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal").setFontSize(opts.size ?? 9.5);
    for (const line of doc.splitTextToSize(text, W - 2 * M) as string[]) { need(5); doc.text(line, M, y); y += 4.6; }
    y += opts.gap ?? 2.4;
  };

  model.pages.forEach((p, i) => {
    if (i > 0) doc.addPage();
    y = TOP;
    starts[p.id] = page();
    const cover = p.kind === "cover";
    titles.push({ from: page(), title: p.title, plain: cover || (p.kind === "reviewer" && reviewerPages > 0) });
    for (const b of p.blocks) {
      if (b.type === "cover") {
        if (logo) { const s = fit(logo, 70, 45); doc.addImage(logo.dataUrl, "PNG", (W - s.w) / 2, 98 - s.h, s.w, s.h); }
        doc.setFont("helvetica", "bold").setFontSize(22).text(b.club, W / 2, 110, { align: "center", maxWidth: W - 2 * M });
        doc.setFont("helvetica", "normal").setFontSize(14);
        b.lines.forEach((l, n) => doc.text(l, W / 2, 128 + n * 9, { align: "center" }));
      } else if (b.type === "reviewer") {
        if (reviewerPages > 0) for (let n = 1; n < reviewerPages; n++) doc.addPage();
        else para("[The independent reviewer's signed report is inserted here before these statements are published.]");
      } else if (b.type === "para") para(b.text);
      else if (b.type === "heading") { y += 1.5; para(b.text, { bold: true, size: 10, gap: 1.6 }); }
      else if (b.type === "signature") {
        need(24); y += 12;
        doc.setDrawColor(60).line(M, y, M + 70, y); y += 5;
        doc.setFont("helvetica", "normal").setFontSize(9.5).text(`${b.name ? `${b.name} - ` : ""}${b.role}`, M, y); y += 8;
      } else if (b.type === "index") {
        para(b.intro, { gap: 4 });
        const row = (title: string, id: string) => { need(6); doc.setFont("helvetica", "normal").setFontSize(9.5).text(title, M, y); const n = indexPages[id]; if (n) doc.text(String(n), W - M, y, { align: "right" }); y += 5.4; };
        b.entries.filter(e => !e.supplementary).forEach(e => row(e.title, e.id));
        const supp = b.entries.filter(e => e.supplementary);
        if (supp.length) { y += 3; para("Supplementary information:", { bold: true, gap: 1 }); supp.forEach(e => row(e.title, e.id)); }
      } else if (b.type === "kv") {
        autoTable(doc, {
          startY: y, margin: { left: M, right: M, top: TOP, bottom: H - BOTTOM }, theme: "plain",
          styles: { font: "helvetica", fontSize: 9.5, cellPadding: { top: 1.6, bottom: 3.4, left: 0, right: 2 }, textColor: 20 },
          columnStyles: { 0: { cellWidth: 82, fontStyle: "bold" } }, body: b.rows,
        });
        y = (doc as any).lastAutoTable.finalY + 4;
      } else if (b.type === "table") {
        const nVals = b.columns.length - 1;
        const cells = (r: AfsRow) => {
          const vals = Array.from({ length: nVals }, (_, n) => (r.values ? afsAmount(r.values[n]) : ""));
          const label = r.kind === "detail" ? `   ${r.label}` : r.label;
          if (r.kind === "text") return [{ content: label, colSpan: nVals + 1 + (b.noteColumn ? 1 : 0) }];
          return b.noteColumn ? [label, r.note ?? "", ...vals] : [label, ...vals];
        };
        const first = b.noteColumn ? 2 : 1;
        const valueCols: Record<number, any> = {};
        for (let n = 0; n < nVals; n++) valueCols[first + n] = { halign: "right", cellWidth: nVals === 1 ? 40 : 30 };
        autoTable(doc, {
          startY: y, margin: { left: M, right: M, top: TOP, bottom: H - BOTTOM }, theme: "plain",
          styles: { font: "helvetica", fontSize: 9.5, cellPadding: { top: 1.3, bottom: 1.3, left: 0, right: 1 }, textColor: 20, overflow: "linebreak" },
          headStyles: { fontStyle: "bold", lineWidth: { bottom: 0.3 }, lineColor: 60 },
          columnStyles: { ...(b.noteColumn ? { 1: { halign: "center", cellWidth: 16 } } : {}), ...valueCols },
          head: [b.noteColumn ? [b.columns[0], "Notes", ...b.columns.slice(1)] : b.columns],
          body: b.rows.map(cells) as any,
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index >= first) d.cell.styles.halign = "right";
            if (d.section !== "body") return;
            const r = b.rows[d.row.index];
            if (r.kind === "head" || r.kind === "total" || r.kind === "subtotal") d.cell.styles.fontStyle = "bold";
            if (r.kind === "head") d.cell.styles.cellPadding = { top: 3.2, bottom: 1.3, left: 0, right: 1 };
            if ((r.kind === "total" || r.kind === "subtotal") && d.column.index >= first) {
              d.cell.styles.lineColor = 60;
              d.cell.styles.lineWidth = r.kind === "total" ? { top: 0.3, bottom: 0.6 } : { top: 0.3 };
            }
          },
        });
        y = (doc as any).lastAutoTable.finalY + 5;
      }
    }
  });

  // Running header, page numbers and the draft mark, once every page exists.
  const numberFrom = Math.min(...model.pages.filter(p => p.kind !== "cover" && p.kind !== "index").map(p => starts[p.id]), page() + 1);
  for (let n = 1; n <= page(); n++) {
    doc.setPage(n);
    const t = [...titles].reverse().find(x => x.from <= n)!;
    if (!t.plain) {
      doc.setTextColor(20).setFont("helvetica", "bold").setFontSize(11).text(model.club, M, 14);
      doc.setFont("helvetica", "normal").setFontSize(8.5).text(model.subtitle, M, 19);
      doc.setFont("helvetica", "bold").setFontSize(12).text(t.title, M, 26.5);
      doc.setDrawColor(60).setLineWidth(0.3).line(M, 29, W - M, 29);
      if (logo) { const s = fit(logo, 32, 16); doc.addImage(logo.dataUrl, "PNG", W - M - s.w, 10.5 + (16 - s.h) / 2, s.w, s.h); }
      if (n >= numberFrom) doc.setFont("helvetica", "normal").setFontSize(8.5).text(String(n - numberFrom + 1), W / 2, H - 9, { align: "center" });
    }
    if (model.draft) {
      // Faint, so the figures underneath stay readable.
      doc.saveGraphicsState();
      doc.setGState(new (doc as any).GState({ opacity: 0.12 }));
      doc.setTextColor(60).setFont("helvetica", "bold").setFontSize(90);
      doc.text("DRAFT", W / 2, H / 2 + 20, { align: "center", angle: 45 });
      doc.restoreGraphicsState();
      doc.setTextColor(20);
    }
  }
  const numbers: Record<string, number> = {};
  for (const [id, n] of Object.entries(starts)) if (n >= numberFrom) numbers[id] = n - numberFrom + 1;
  return { doc, starts, numbers };
}

/** PDF bytes for the statements; `reviewerReport` is the accountant's signed PDF, placed in the reviewer's section as supplied. */
export async function buildAfsPdf(model: AfsDocument, reviewerReport?: ArrayBuffer | null, logo: AfsLogo | null = null): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const report = reviewerReport && model.pages.some(p => p.kind === "reviewer") ? await PDFDocument.load(reviewerReport) : null;
  const n = report?.getPageCount() ?? 0;
  const first = render(model, {}, n, logo);
  const { doc, starts } = render(model, first.numbers, n, logo);
  const bytes = doc.output("arraybuffer");
  if (!report) return new Uint8Array(bytes);
  const out = await PDFDocument.load(bytes);
  const at = starts[model.pages.find(p => p.kind === "reviewer")!.id] - 1;
  for (let i = 0; i < n; i++) out.removePage(at);
  (await out.copyPages(report, report.getPageIndices())).forEach((pg, i) => out.insertPage(at + i, pg));
  return out.save();
}
