import { clubIconColour, iconProblem, isSvgUrl, placeLogo } from "@/lib/club-icon";

const SIZE = 64;

/** The club's logo as the icon of the browser tab. Without a logo that fits, SquashHub's own icon stays. */
export async function applyClubFavicon(club: { id: string; logo_url: string | null; theme?: string | null }): Promise<void> {
  if (!club.logo_url) return;
  const logo = new Image();
  logo.crossOrigin = "anonymous"; // or the canvas may not be read
  logo.src = club.logo_url;
  await logo.decode();
  if (iconProblem(logo.naturalWidth, logo.naturalHeight, isSvgUrl(club.logo_url))) return;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = clubIconColour(club, club.logo_url);
  draw.roundRect(0, 0, SIZE, SIZE, 10);
  draw.fill();
  draw.imageSmoothingQuality = "high";
  const { x, y, w, h } = placeLogo(SIZE, logo.naturalWidth, logo.naturalHeight);
  draw.drawImage(logo, x, y, w, h);
  const icon = canvas.toDataURL("image/png");
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => { link.href = icon; });
}
