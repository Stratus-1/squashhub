// Also read by the build (vite-plugin-club-manifests.ts), which doesn't know the "@/" shortcut: keep the imports relative.
import { clubLogoColour, logoBackOf } from "./club-theme";

/** An iPhone's icon is 180 pixels and the logo fills 0.85 of it: a smaller logo would be blown up and blurred. */
export const SMALLEST_LOGO = 153;

/** Why a logo can't be an app or browser tab icon; null when it can. SquashHub's own icon then stays. */
export function iconProblem(width: number, height: number, isSvg = false): "long" | "small" | null {
  if (!width || !height) return "small";
  if (Math.max(width / height, height / width) > 2) return "long";
  return !isSvg && Math.max(width, height) < SMALLEST_LOGO ? "small" : null;
}

export const isSvgUrl = (url: string) => /\.svg($|[?#])/i.test(url);

export const clubIconColour = (clubId: string, logoUrl: string) => `hsl(${clubLogoColour(clubId, logoBackOf(clubId, logoUrl))})`;

/** Where a logo stands in a square icon. Android may cut an icon to a circle, 0.8 of it wide: `round` keeps every corner inside. */
export function placeLogo(size: number, width: number, height: number, round = false) {
  const scale = round ? (size * 0.8) / Math.hypot(width, height) : (size * 0.85) / Math.max(width, height);
  const [w, h] = [width * scale, height * scale];
  return { x: (size - w) / 2, y: (size - h) / 2, w, h };
}

/** The name under the icon, where a phone shows about 12 letters. */
export function clubShortName(name: string): string {
  let trimmed = name.trim();
  if (trimmed.length > 12) {
    // Prefer dropping generic suffixes over chopping mid-word
    // ("Uitsig Squash Club" -> "Uitsig", not "Uitsig Squas").
    const stripped = trimmed
      .replace(/\s+(squash\s+)?(racketball\s+)?(sports?\s+)?(club|centre|center)$/i, "")
      .replace(/\s+squash$/i, "")
      .trim();
    if (stripped) trimmed = stripped;
  }
  return trimmed.length > 12 ? trimmed.slice(0, 12).trim() : trimmed;
}
