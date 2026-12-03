import type jsPDF from "jspdf";
import { fromExt } from "@/lib/supabase-ext";

export interface PrintBranding { clubName?: string | null; clubLogoUrl?: string | null }
export interface PrintLogo { dataUrl: string; width: number; height: number }

/** Read only public branding for the owning club, never the signed-in member's other club. */
export async function getPrintBranding(clubId?: string | null): Promise<PrintBranding> {
  if (!clubId) return {};
  const { data, error } = await fromExt("clubs").select("name,logo_url").eq("id", clubId).maybeSingle();
  if (error) throw error;
  return { clubName: data?.name, clubLogoUrl: data?.logo_url };
}

/** Normalize uploaded image formats to PNG; an unavailable logo must not prevent printing. */
export async function loadPrintLogo(url?: string | null): Promise<PrintLogo | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const scale = Math.min(1, 400 / Math.max(image.naturalWidth, image.naturalHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
    } finally { URL.revokeObjectURL(objectUrl); }
  } catch { return null; }
}

export function drawPrintBranding(doc: jsPDF, branding: PrintBranding, logo: PrintLogo | null) {
  const right = doc.internal.pageSize.getWidth() - 10;
  doc.saveGraphicsState();
  let nameRight = right;
  if (logo) {
    const scale = Math.min(9 / logo.width, 9 / logo.height);
    const w = logo.width * scale, h = logo.height * scale;
    doc.addImage(logo.dataUrl, "PNG", right - w, 9, w, h);
    nameRight -= w + 2;
  }
  if (branding.clubName) {
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(75);
    doc.text(doc.splitTextToSize(branding.clubName, 52), nameRight, 12, { align: "right" });
  }
  doc.restoreGraphicsState();
}

export const escapePrintHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));

export async function printBrandingHtml(branding: PrintBranding): Promise<string> {
  const logo = await loadPrintLogo(branding.clubLogoUrl);
  return `<div style="float:right;display:flex;align-items:center;justify-content:flex-end;gap:6px;max-width:35%;font-size:10px;text-align:right;min-height:34px;margin-left:12px"><span>${escapePrintHtml(branding.clubName ?? "")}</span>${logo ? `<img src="${logo.dataUrl}" alt="" style="width:34px;height:34px;object-fit:contain">` : ""}</div>`;
}