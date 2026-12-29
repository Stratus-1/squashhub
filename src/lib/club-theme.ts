/** HSL channels for the colour variables that `.member-pilot` in index.css already reads. */
type Colours = Record<`--${string}`, string>;

/**
 * Club colours for the new member design. Colour only: never layout, permissions or rules.
 * A theme lists only what differs from the SquashHub colours in index.css.
 */
export const CLUB_THEMES = {
  squashhub: { light: {}, dark: {} },
  uitsig: {
    light: {
      "--background": "197 19% 93%",
      "--card": "0 0% 100%",
      "--popover": "0 0% 100%",
      "--primary": "142 58% 26%",
      "--primary-foreground": "0 0% 100%",
      "--secondary": "140 32% 93%",
      "--secondary-foreground": "155 59% 15%",
      "--accent": "139 58% 71%",
      "--accent-foreground": "155 59% 15%",
      "--ring": "354 72% 44%",
      "--member-pilot-navy": "155 59% 15%",
      "--member-pilot-navy-raised": "155 37% 28%",
      "--member-pilot-ivory": "0 0% 100%",
      "--member-pilot-soft": "146 25% 80%",
      "--member-pilot-pink": "354 72% 44%",
      "--member-pilot-mark": "355 100% 85%",
      "--member-pilot-action": "0 0% 100%",
      // The bar's own green: this club's emblem is drawn for a dark bar.
      "--member-pilot-logo-back": "155 59% 15%",
      "--member-pilot-booked-roof": "156 48% 17%",
      "--member-pilot-booked-wall": "154 44% 25%",
      "--member-pilot-booked-left": "153 47% 20%",
      "--member-pilot-booked-right": "152 45% 22%",
      "--member-pilot-booked-floor": "107 21% 31%",
      "--member-pilot-booked-lamp": "152 39% 28%",
      "--member-pilot-booked-line": "5 33% 44%",
      "--member-pilot-booked-players": "145 25% 87%",
    },
    dark: {
      "--background": "199 33% 9%",
      "--foreground": "195 29% 95%",
      "--card": "200 29% 14%",
      "--card-foreground": "195 29% 95%",
      "--popover": "200 29% 14%",
      "--popover-foreground": "195 29% 95%",
      "--primary": "140 46% 66%",
      "--primary-foreground": "142 50% 9%",
      "--secondary": "147 33% 17%",
      "--secondary-foreground": "195 29% 95%",
      "--muted": "200 24% 20%",
      "--muted-foreground": "199 16% 70%",
      "--border": "199 21% 26%",
      "--input": "199 21% 26%",
      "--ring": "355 83% 66%",
      "--member-pilot-pink": "355 83% 66%",
      "--member-pilot-rule": "199 21% 26%",
    },
  },
} satisfies Record<string, { light: Colours; dark: Colours }>;

// shortcut: fixed club ids, until a club can save its own theme.
const THEME_BY_CLUB: Record<string, keyof typeof CLUB_THEMES> = {
  "d8397b8a-60d3-4c4b-afee-25dab218bf19": "uitsig",
};

/** `.member-home` is named too because it sets its own `--primary` in dark mode. */
function block(scope: string, colours: Colours): string {
  const lines = Object.entries(colours).map(([name, value]) => `${name}:${value};`).join("");
  // A club's page before you sign in is the same in light and dark, as in index.css.
  const page = scope && ":where(:not(.club-entry-own, .club-entry-window))";
  return lines && `${scope}.member-pilot${page},${scope}.member-pilot .member-home{${lines}}`;
}

/** The page behind Home, which index.css sets to SquashHub's navy: an iPhone shows it behind the clock. */
function homeBackdrop(colours: Colours): string {
  const colour = colours["--member-pilot-navy"];
  return colour ? `html:has(.member-pilot-home,.member-pilot-bookings,.member-page-title,.club-entry-own),body:has(.member-pilot-home,.member-pilot-bookings,.member-page-title,.club-entry-own){background-color:hsl(${colour});}` : "";
}

/** SquashHub's own bar, the same as `--member-pilot-navy` in index.css. */
const NAVY = "223 74% 12%";

/** What stands behind a club's logo on the dark top bar: a white block, or nothing. */
export type LogoBack = "white" | "none";

const themeOf = (clubId?: string | null): Colours => CLUB_THEMES[THEME_BY_CLUB[clubId ?? ""] ?? "squashhub"].light;

/**
 * The club's own choice, which its logo carries in its address: `logo.png?back=none`. Without one, its theme decides.
 * shortcut: in the address, so it needs no column; give it one when clubs can save their own theme.
 */
export function logoBackOf(clubId?: string | null, logoUrl?: string | null): LogoBack {
  const chosen = /[?&]back=(white|none)$/.exec(logoUrl ?? "")?.[1] as LogoBack | undefined;
  return chosen ?? (themeOf(clubId)["--member-pilot-logo-back"] ? "none" : "white");
}

export function withLogoBack(logoUrl: string, back: LogoBack): string {
  const plain = logoUrl.replace(/[?&]back=\w+$/, "");
  return `${plain}${plain.includes("?") ? "&" : "?"}back=${back}`;
}

/** HSL channels, for `--member-pilot-logo-back`. */
export const clubLogoColour = (clubId: string | null | undefined, back: LogoBack): string =>
  back === "white" ? "0 0% 100%" : themeOf(clubId)["--member-pilot-navy"] ?? NAVY;

/** The club's top bar, as one CSS colour. */
export const clubBarColour = (clubId?: string | null): string => `hsl(${clubLogoColour(clubId, "none").split(" ").join(", ")})`;

/** Styles for a club's theme; empty for SquashHub's own colours. */
export function clubThemeCss(clubId?: string | null, logoUrl?: string | null): string {
  const { light, dark } = CLUB_THEMES[THEME_BY_CLUB[clubId ?? ""] ?? "squashhub"];
  const back = logoBackOf(clubId, logoUrl);
  const logo = back === logoBackOf(clubId) ? "" : block("", { "--member-pilot-logo-back": clubLogoColour(clubId, back) });
  return block("", light) + block(".dark ", dark) + logo + homeBackdrop(light);
}
