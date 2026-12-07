import type { jsPDF } from "jspdf";

export type PdfLogo = { url: string; w: number; h: number };

/** Club logo as an embeddable image (scaled down so PDFs stay small); null when it cannot be read. */
export async function loadPdfLogo(src?: string | null): Promise<PdfLogo | null> {
  if (!src) return null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return { url: c.toDataURL("image/png"), w: c.width, h: c.height };
  } catch { return null; }
}

/**
 * Shared letterhead for agendas and minutes: club logo on top, club name under it, then a rule.
 * Returns the y position where the document's own heading starts.
 */
export function drawClubHeader(doc: jsPDF, input: { clubName: string; logo?: PdfLogo | null; top?: number; margin?: number }): number {
  const W = doc.internal.pageSize.getWidth();
  const M = input.margin ?? 20;
  let y = input.top ?? 14;
  if (input.logo) {
    const h = Math.min(22, (60 * input.logo.h) / input.logo.w);
    const w = (h * input.logo.w) / input.logo.h;
    try { doc.addImage(input.logo.url, "PNG", (W - w) / 2, y, w, h); y += h + 6; } catch { /* a logo that cannot be drawn must not stop the document */ }
  } else y += 4;
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(0);
  for (const line of doc.splitTextToSize(input.clubName, W - 2 * M) as string[]) { doc.text(line, W / 2, y, { align: "center" }); y += 6.5; }
  doc.setDrawColor(150); doc.setLineWidth(0.3); doc.line(M, y - 2.5, W - M, y - 2.5);
  return y + 6;
}

/** "Agenda for the …" heading; a title that already says agenda is left as typed. */
export function agendaHeading(title: string): string {
  const t = title.trim() || "meeting";
  return /^agenda\b/i.test(t) ? t : `Agenda for the ${t}`;
}
