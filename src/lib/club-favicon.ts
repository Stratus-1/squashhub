import { clubLogoColour, logoBackOf } from "@/lib/club-theme";

const SIZE = 64;

/** Whether a logo can still be read in a browser tab. A long one, with the club's name in it, is only a smudge there. */
export const fitsTab = (width: number, height: number) => width > 0 && height > 0 && Math.max(width / height, height / width) <= 2;

/** The club's logo as the icon of the browser tab. Without a logo that fits, SquashHub's own icon stays. */
export async function applyClubFavicon(club: { id: string; logo_url: string | null }): Promise<void> {
  if (!club.logo_url) return;
  const logo = new Image();
  logo.crossOrigin = "anonymous"; // or the canvas may not be read
  logo.src = club.logo_url;
  await logo.decode();
  const { naturalWidth: width, naturalHeight: height } = logo;
  if (!fitsTab(width, height)) return;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = `hsl(${clubLogoColour(club.id, logoBackOf(club.id, club.logo_url))})`;
  draw.roundRect(0, 0, SIZE, SIZE, 10);
  draw.fill();
  const scale = (SIZE - 6) / Math.max(width, height);
  draw.imageSmoothingQuality = "high";
  draw.drawImage(logo, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
  const icon = canvas.toDataURL("image/png");
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => { link.href = icon; });
}
