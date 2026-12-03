/**
 * Log-only downloads for tournament standings (compact PDF, formatted Excel).
 * Display/export only: rows are the standings already shown on screen; nothing is recalculated or saved.
 */
import { deliverFile } from "@/lib/deliver-file";
import { drawPrintBranding, loadPrintLogo, type PrintBranding } from "./print-branding";

export interface LogPool { title: string; columns: string[]; rows: (string | number)[][]; complete: boolean }
export interface LogHonour { label: string; value: string }
export interface LogCategory { title: string; format?: string | null; honours?: LogHonour[]; pools: LogPool[] }
export interface StandingsLog extends PrintBranding { tournament: string; asAt: string; categories: LogCategory[] }

/** Badge for the top row of a log: "Winner" only once every game of that log is finished. */
export function topRowLabel(o: { complete: boolean; historical?: boolean }): string {
  if (!o.complete) return "Top position";
  return o.historical ? "Pool winner" : "Winner";
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const standingsLogFilename = (log: StandingsLog, ext: "pdf" | "xlsx") =>
  `${slug(log.tournament) || "tournament"}_${log.categories.length === 1 ? slug(log.categories[0].title) + "_" : ""}log.${ext}`;

const poolNote = (p: LogPool) => (p.complete ? "Final" : "In progress");
const NAVY: [number, number, number] = [30, 58, 95];

export async function downloadStandingsLogPdf(log: StandingsLog) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadPrintLogo(log.clubLogoUrl);
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10;
  let y = M + 2;
  const room = (need: number) => { if (y + need > H - M) { doc.addPage(); y = 23; } };
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...NAVY);
  const titleLines = doc.splitTextToSize(log.tournament, W - 2 * M - 68);
  doc.text(titleLines, M, y); y += titleLines.length * 5;
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(90);
  doc.text(`Log as at ${log.asAt}`, M, y); y = Math.max(23, y + 4);
  for (const c of log.categories) {
    const first = c.pools[0];
    room(12 + (c.honours?.length ? 4 : 0) + (first ? 6 + Math.min(first.rows.length, 4) * 4 : 0));
    y += 2;
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...NAVY);
    doc.text(c.title, M, y);
    if (c.format) { const w = doc.getTextWidth(c.title); doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(110); doc.text(c.format, M + w + 2, y); }
    y += 4;
    if (c.honours?.length) {
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(40);
      doc.text(doc.splitTextToSize(c.honours.map((h) => `${h.label}: ${h.value}`).join("    "), W - 2 * M), M, y);
      y += 4 * Math.ceil(doc.getTextWidth(c.honours.map((h) => `${h.label}: ${h.value}`).join("    ")) / (W - 2 * M));
    }
    for (const p of c.pools) {
      room(8 + Math.min(p.rows.length, 3) * 4);
      doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(40);
      doc.text(`${p.title}  ·  ${poolNote(p)}`, M, y + 2.5); y += 4;
      const stat = p.columns.length - 2;
      const statW = Math.min(10, (W - 2 * M - 7 - 70) / Math.max(stat, 1));
      autoTable(doc, {
        startY: y, margin: { left: M, right: M, top: 23, bottom: M }, theme: "grid",
        head: [p.columns], body: p.rows.map((r) => r.map((v) => String(v))),
        styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 0.7, bottom: 0.7, left: 1.2, right: 1.2 }, lineColor: 200, lineWidth: 0.1, textColor: 20, overflow: "linebreak" },
        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", halign: "center" },
        alternateRowStyles: { fillColor: [245, 247, 250] },
        columnStyles: { 0: { cellWidth: 7, halign: "center" }, 1: { cellWidth: "auto", halign: "left", fontStyle: "bold" }, ...Object.fromEntries(Array.from({ length: stat }, (_, i) => [i + 2, { cellWidth: statW, halign: "center" }])) },
        didParseCell: (d) => { if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "left"; },
      });
      y = (doc as any).lastAutoTable.finalY + 3;
    }
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); drawPrintBranding(doc, log, logo); doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(130);
    doc.text(`SquashHub · ${log.tournament}`, M, H - 5); doc.text(`Page ${i} of ${pages}`, W - M, H - 5, { align: "right" });
  }
  await deliverFile(doc.output("blob"), standingsLogFilename(log, "pdf"));
}

/** Excel sheet names: max 31 characters, none of []:*?/\ and unique within the workbook. */
export function sheetNames(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((t, i) => {
    const base = (t.replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || `Category ${i + 1}`).slice(0, 31);
    let name = base, n = 2;
    while (used.has(name.toLowerCase())) { const suffix = ` (${n++})`; name = base.slice(0, 31 - suffix.length) + suffix; }
    used.add(name.toLowerCase());
    return name;
  });
}

export async function downloadStandingsLogExcel(log: StandingsLog) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "SquashHub";
  const logo = await loadPrintLogo(log.clubLogoUrl);
  const imageId = logo ? wb.addImage({ base64: logo.dataUrl, extension: "png" }) : null;
  const names = sheetNames(log.categories.map((c) => c.title));
  const thin = { style: "thin" as const, color: { argb: "FFD0D5DD" } };
  const border = { top: thin, bottom: thin, left: thin, right: thin };
  log.categories.forEach((c, ci) => {
    const ws = wb.addWorksheet(names[ci], { pageSetup: { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    const maxCols = Math.max(2, ...c.pools.map((p) => p.columns.length));
    ws.getColumn(1).width = 5; ws.getColumn(2).width = 40;
    for (let i = 3; i <= maxCols; i++) ws.getColumn(i).width = 7;
    const brandRow = ws.addRow([log.clubName ?? ""]);
    brandRow.height = 28;
    if (maxCols > 2) ws.mergeCells(1, 1, 1, maxCols - 1);
    brandRow.getCell(1).font = { name: "Arial", size: 8, color: { argb: "FF667085" } };
    brandRow.getCell(1).alignment = { horizontal: "right", vertical: "middle", wrapText: true };
    if (logo && imageId !== null) {
      const scale = Math.min(32 / logo.width, 32 / logo.height);
      ws.addImage(imageId, { tl: { col: maxCols - 1, row: 0 }, ext: { width: logo.width * scale, height: logo.height * scale } });
    }
    ws.pageSetup.printTitlesRow = "1:1";
    const line = (text: string, font: Record<string, unknown>) => { const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, maxCols); r.getCell(1).font = { name: "Arial", ...font }; return r; };
    line(log.tournament, { bold: true, size: 14, color: { argb: "FF1E3A5F" } });
    line([c.title, c.format].filter(Boolean).join(" · "), { bold: true, size: 11 });
    line(`Log as at ${log.asAt}`, { size: 9, color: { argb: "FF667085" } });
    (c.honours ?? []).forEach((h) => line(`${h.label}: ${h.value}`, { size: 10, bold: true }));
    c.pools.forEach((p) => {
      ws.addRow([]);
      line(`${p.title} · ${poolNote(p)}`, { bold: true, size: 10 });
      const head = ws.addRow(p.columns);
      head.eachCell((cell, col) => {
        cell.font = { name: "Arial", bold: true, size: 10, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
        cell.alignment = { horizontal: col === 2 ? "left" : "center" }; cell.border = border;
      });
      p.rows.forEach((r, ri) => {
        const row = ws.addRow(r);
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (col > p.columns.length) return;
          cell.font = { name: "Arial", size: 10, bold: col === 2 };
          cell.alignment = { horizontal: col === 2 ? "left" : "center" }; cell.border = border;
          if (ri % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FA" } };
        });
      });
    });
  });
  const buf = await wb.xlsx.writeBuffer();
  await deliverFile(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), standingsLogFilename(log, "xlsx"));
}
