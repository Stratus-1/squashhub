// Also read by the build (vite-plugin-club-manifests.ts), which doesn't know the "@/" shortcut: keep the imports relative.
import { clubLogoColour, logoBackOf, type ThemedClub } from "./club-theme";

/** An iPhone's icon is 180 pixels and the logo fills 0.85 of it: a smaller logo would be blown up and blurred. */
export const SMALLEST_LOGO = 153;

/** Why a logo can't be an app or browser tab icon; null when it can. SquashHub's own icon then stays. */
export function iconProblem(width: number, height: number, isSvg = false): "long" | "small" | null {
  if (!width || !height) return "small";
  if (Math.max(width / height, height / width) > 2) return "long";
  return !isSvg && Math.max(width, height) < SMALLEST_LOGO ? "small" : null;
}

export const isSvgUrl = (url: string) => /\.svg($|[?#])/i.test(url);

export const clubIconColour = (club: ThemedClub, logoUrl: string) => `hsl(${clubLogoColour(club, logoBackOf(club, logoUrl))})`;

/** Where a logo stands in a square icon. Android may cut an icon to a circle, 0.8 of it wide: `round` keeps every corner inside. */
export function placeLogo(size: number, width: number, height: number, round = false) {
  const scale = round ? (size * 0.8) / Math.hypot(width, height) : (size * 0.85) / Math.max(width, height);
  const [w, h] = [width * scale, height * scale];
  return { x: (size - w) / 2, y: (size - h) / 2, w, h };
}

/** The name under the icon: the club's own, without the general "Squash Club" suffix. */
export function clubShortName(name: string): string {
  const full = name.trim();
  const withoutSquashClub = full.replace(/\s+squash\s+club$/i, "").trim();
  if (withoutSquashClub && withoutSquashClub !== full) return withoutSquashClub;

  // Other general words at the end may still go. A name that is still too long, the phone shortens itself, with dots.
  const shorter = [
    full,
    full.replace(/(\ssquash)\s+(club|centre|center)$/i, "$1"),
    full.replace(/\s+(squash\s+)?(racketball\s+)?(sports?\s+)?(club|centre|center)$/i, "").replace(/\s+squash$/i, "").trim() || full,
  ];
  return shorter.find((short) => short.length <= 13) ?? shorter[2];
}
