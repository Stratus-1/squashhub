/**
 * Shareable day schedule (calendar view): one grid per day, times down the side and a column per court.
 * Export only: built from the saved date, time and court of the games passed in; nothing is saved or moved.
 */
import { format } from "date-fns";
import { deliverFile } from "@/lib/deliver-file";
import { drawPrintBranding, loadPrintLogo, type PrintBranding } from "./print-branding";

export interface CalendarGame { date?: string | null; time?: string | null; court?: string | null; tag?: string | null; a: string; b: string }
export interface CalendarCell { tag: string; a: string; b: string }
export interface CalendarDay { date: string; label: string; courts: string[]; rows: { time: string; cells: (CalendarCell[] | null)[] }[] }

/** Groups placed games (date + time + court) into one court-by-time grid per day; unplaced games are left out. */
export function buildCalendarDays(games: CalendarGame[]): CalendarDay[] {
  const placed = games.filter((g) => g.date && g.time && g.court);
  const dates = [...new Set(placed.map((g) => g.date as string))].sort();
  return dates.map((date) => {
    const day = placed.filter((g) => g.date === date);
    const courts = [...new Set(day.map((g) => g.court as string))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const times = [...new Set(day.map((g) => (g.time as string).slice(0, 5)))].sort();
    return {
      date, label: format(new Date(`${date}T12:00:00`), "EEEE d MMMM yyyy"), courts,
      rows: times.map((time) => ({
        time,
        cells: courts.map((court) => {
          const here = day.filter((g) => (g.time as string).slice(0, 5) === time && g.court === court);
          return here.length ? here.map((g) => ({ tag: g.tag ?? "", a: g.a, b: g.b })) : null;
        }),
      })),
    };
  });
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const NAVY: [number, number, number] = [30, 58, 95];

export async function downloadScheduleCalendarPdf(title: string, games: CalendarGame[], branding: PrintBranding = {}) {
  const days = buildCalendarDays(games);
  if (!days.length) throw new Error("None of these games has a date, time and court yet.");
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const logo = await loadPrintLogo(branding.clubLogoUrl);
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10;
  let y = M + 2;
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...NAVY);
  const titleLines = doc.splitTextToSize(title, W - 2 * M - 68);
  doc.text(titleLines, M, y); y += titleLines.length * 4.5;
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100);
  doc.text(`Schedule as at ${format(new Date(), "d MMM yyyy, HH:mm")}`, M, y); y += 3;
  days.forEach((d, di) => {
    if (di > 0) { // one page per day, easy to share separately
      doc.addPage(); y = 18;
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(100); doc.text(title, M, y);
    }
    y += 5;
    doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...NAVY);
    doc.text(d.label.toUpperCase(), M, y); y += 2;
    const timeW = 13, tagW = Math.min(18, Math.max(13, (W - 2 * M - timeW) / d.courts.length * 0.2));
    const teamW = (W - 2 * M - timeW) / d.courts.length - tagW;
    autoTable(doc, {
      startY: Math.max(23, y), margin: { left: M, right: M, top: 23, bottom: M }, theme: "grid", rowPageBreak: "avoid",
      head: [[{ content: "Time", styles: { halign: "center" } }, ...d.courts.map((c) => ({ content: c, colSpan: 2, styles: { halign: "center" as const } }))]],
      body: d.rows.map((r) => [r.time, ...r.cells.flatMap((cell) => cell
        ? [cell.map((g) => g.tag).join("\n\n"), cell.map((g) => `${g.a}\nv ${g.b}`).join("\n")]
        : ["", ""])]),
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 0.8, bottom: 0.8, left: 1.2, right: 1.2 }, lineColor: 190, lineWidth: 0.1, textColor: 20, overflow: "linebreak", valign: "middle" },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
      columnStyles: { 0: { cellWidth: timeW, halign: "center", fontStyle: "bold" }, ...Object.fromEntries(d.courts.flatMap((_, i) => [
        [1 + i * 2, { cellWidth: tagW, fontSize: 6.5, textColor: 90, fillColor: [245, 247, 250] }],
        [2 + i * 2, { cellWidth: teamW }],
      ])) },
    });
    y = (doc as any).lastAutoTable.finalY + 2;
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); drawPrintBranding(doc, branding, logo); doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(130);
    doc.text("SquashHub", M, H - 4); doc.text(`Page ${i} of ${pages}`, W - M, H - 4, { align: "right" });
  }
  await deliverFile(doc.output("blob"), `${slug(title) || "schedule"}_calendar.pdf`);
}
