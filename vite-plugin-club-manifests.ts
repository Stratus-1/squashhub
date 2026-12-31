import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { clubIconColour, clubShortName, iconProblem, isSvgUrl, placeLogo } from "./src/lib/club-icon";

/**
 * Emits a real, same-origin manifest file per club subdomain:
 *   /club-manifests/<subdomain>.webmanifest
 *
 * Chrome only treats a page as installable when <link rel="manifest"> points
 * at a fetchable static http(s) file, so we generate them at build time from
 * the list of public clubs instead of injecting a blob: manifest at runtime.
 *
 * The icons are drawn here from the club's logo, as PNGs of exactly 180/192/512 px:
 *   /club-icons/<subdomain>-<size>.png
 * An odd-sized logo itself would break installability. Whatever goes wrong with a
 * logo, that club keeps the SquashHub icons and the build carries on.
 */

interface ClubRow {
  id: string;
  logo_url: string | null;
  theme?: string | null;
  name: string | null;
  subdomain: string | null;
}

const BASE = {
  description: "Court bookings, ladders, leagues and challenges for your squash club.",
  scope: "/",
  display: "standalone",
  display_override: ["standalone", "minimal-ui"],
  orientation: "any",
  background_color: "#1e3a5f",
  theme_color: "#1e3a5f",
  lang: "en-ZA",
  dir: "ltr",
  prefer_related_applications: false,
  categories: ["sports", "lifestyle", "productivity"],
  icons: [
    { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/pwa-512x512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

/** Changes when the logo does, so phones fetch the new icon. */
const iconVersion = (club: Pick<ClubRow, "logo_url" | "theme">) => createHash("sha1").update(`${club.logo_url}${club.theme ?? ""}`).digest("hex").slice(0, 8);

const clubIconEntries = (subdomain: string, version: string) => {
  const src = (file: string) => `/club-icons/${subdomain}-${file}.png?v=${version}`;
  return [
    { src: src("180"), sizes: "180x180", type: "image/png", purpose: "any" }, // iPhone, see dynamic-manifest.ts
    { src: src("192"), sizes: "192x192", type: "image/png", purpose: "any" },
    { src: src("512"), sizes: "512x512", type: "image/png", purpose: "any" },
    { src: src("512-round"), sizes: "512x512", type: "image/png", purpose: "maskable" },
  ];
};

/** A busy build machine or a slow answer must not cost a club its icon: try three times before giving up. */
async function fetchLogo(url: string): Promise<Buffer> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`the logo answered ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      last = err;
    }
  }
  throw last;
}

/** The club's icons by file name, or null when its logo can't be used. */
export async function drawClubIcons(club: Pick<ClubRow, "id" | "logo_url" | "theme">, storage: string): Promise<Record<string, Uint8Array> | null> {
  const url = club.logo_url;
  if (!url?.startsWith(`${storage}/storage/v1/object/public/`)) return null; // only our own files
  try {
    // shortcut: comes with pdfjs-dist, so it is no dependency of ours; make it one if club icons ever go missing.
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const logo = await loadImage(await fetchLogo(url));
    const { width, height } = logo;
    if (iconProblem(width, height, isSvgUrl(url))) return null;
    const icon = (size: number, round = false) => {
      const canvas = createCanvas(size, size);
      const draw = canvas.getContext("2d");
      draw.fillStyle = clubIconColour(club, url);
      draw.fillRect(0, 0, size, size); // a see-through icon turns black on an iPhone
      draw.imageSmoothingQuality = "high";
      const { x, y, w, h } = placeLogo(size, width, height, round);
      draw.drawImage(logo, x, y, w, h);
      return canvas.toBuffer("image/png");
    };
    return { "180": icon(180), "192": icon(192), "512": icon(512), "512-round": icon(512, true) };
  } catch (err) {
    console.warn(`club icons: SquashHub's icon stays for club ${club.id}:`, (err as Error).message);
    return null;
  }
}

export function buildClubManifest(name: string, subdomain?: string, iconsVersion?: string): string {
  const tag = subdomain ? `&club=${subdomain}` : "";
  return JSON.stringify(
    {
      name,
      short_name: clubShortName(name),
      // Distinct id per club so a phone that already saw the generic
      // SquashHub manifest does not reuse its cached identity/name.
      id: `/?source=pwa${tag}`,
      start_url: `/?source=pwa${tag}`,
      ...BASE,
      ...(subdomain && iconsVersion ? { icons: clubIconEntries(subdomain, iconsVersion) } : {}),
    },
    null,
    2,
  );
}

async function fetchClubs(env: Record<string, string>): Promise<ClubRow[]> {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/rpc/list_public_clubs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: "{}",
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as ClubRow[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function clubManifestsPlugin(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: "squashhub-club-manifests",
    apply: () => true,
    configResolved(config) {
      env = config.env as unknown as Record<string, string>;
    },
    // Dev: serve the manifests on the fly so subdomain previews behave the same.
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url?.match(/^\/club-manifests\/([a-z0-9-]+)\.webmanifest/i);
        const picture = req.url?.match(/^\/club-icons\/([a-z0-9-]+?)-(180|192|512|512-round)\.png/i);
        if (picture) {
          const club = (await fetchClubs(env)).find((c) => (c.subdomain || "").toLowerCase() === picture[1].toLowerCase());
          const icons = club && (await drawClubIcons(club, env.VITE_SUPABASE_URL));
          if (!icons) return next();
          res.setHeader("Content-Type", "image/png");
          return res.end(icons[picture[2]]);
        }
        if (!match) return next();
        const clubs = await fetchClubs(env);
        const club = clubs.find((c) => (c.subdomain || "").toLowerCase() === match[1].toLowerCase());
        res.setHeader("Content-Type", "application/manifest+json");
        const icons = club && (await drawClubIcons(club, env.VITE_SUPABASE_URL));
        res.end(buildClubManifest(club?.name?.trim() || "SquashHub", match[1].toLowerCase(), icons ? iconVersion(club) : undefined));
      });
    },
    async generateBundle() {
      const clubs = await fetchClubs(env);
      await Promise.all(clubs.map(async (club) => {
        const sub = (club.subdomain || "").trim().toLowerCase();
        const name = (club.name || "").trim();
        if (!sub || !name || !/^[a-z0-9-]+$/.test(sub)) return;
        const icons = await drawClubIcons(club, env.VITE_SUPABASE_URL);
        for (const [file, source] of Object.entries(icons ?? {})) {
          this.emitFile({ type: "asset", fileName: `club-icons/${sub}-${file}.png`, source });
        }
        this.emitFile({
          type: "asset",
          fileName: `club-manifests/${sub}.webmanifest`,
          source: buildClubManifest(name, sub, icons ? iconVersion(club) : undefined),
        });
      }));
    },
  };
}
