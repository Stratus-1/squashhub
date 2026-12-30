/** HSL channels for the colour variables that `.member-pilot` in index.css already reads. */
type Colours = Record<`--${string}`, string>;

/** One colour for a whole club: its bar, buttons and booked courts. The page, the cards and the words stay as calm as they are. */
function tinted(hue: number, strong: number, mark = "44 91% 66%"): { light: Colours; dark: Colours } {
  const at = (saturation: number, light: number) => `${hue} ${Math.round(saturation)}% ${light}%`;
  return {
    light: {
      "--primary": at(strong, 28),
      "--primary-foreground": "0 0% 100%",
      "--secondary": at(strong / 2, 93),
      "--secondary-foreground": at(strong, 18),
      "--accent": at(strong, 84),
      "--accent-foreground": at(strong, 15),
      "--ring": at(strong, 40),
      "--member-pilot-navy": at(strong, 15),
      "--member-pilot-navy-raised": at(strong * 0.7, 26),
      "--member-pilot-ivory": "0 0% 100%",
      "--member-pilot-soft": at(strong / 3, 82),
      "--member-pilot-mark": mark,
      "--member-pilot-action": "0 0% 100%",
      "--member-pilot-booked-roof": at(strong * 0.7, 17),
      "--member-pilot-booked-wall": at(strong * 0.7, 25),
      "--member-pilot-booked-left": at(strong * 0.7, 20),
      "--member-pilot-booked-right": at(strong * 0.7, 22),
      "--member-pilot-booked-floor": at(strong / 3, 31),
      "--member-pilot-booked-lamp": at(strong / 2, 28),
      "--member-pilot-booked-players": at(strong / 3, 85),
    },
    dark: {
      "--primary": at(strong, 78),
      "--primary-foreground": at(strong, 12),
      "--secondary": at(strong / 3, 22),
      "--secondary-foreground": "42 40% 94%",
      "--background": at(strong / 3, 9),
      "--card": at(strong / 4, 15),
      "--popover": at(strong / 4, 15),
      "--muted": at(strong / 4, 20),
      "--muted-foreground": at(strong / 5, 74),
      "--border": at(strong / 4, 28),
      "--input": at(strong / 4, 28),
      "--member-pilot-rule": at(strong / 4, 28),
      "--ring": at(strong, 70),
    },
  };
}

/**
 * Club colours for the new member design. Colour only: never layout, permissions or rules.
 * A theme lists only what differs from the SquashHub colours in index.css.
 * A club saves the name of one in `clubs.theme`: add or adjust themes, but never rename or remove one.
 */
export const CLUB_THEMES = {
  squashhub: { light: {}, dark: {} },
  blue: tinted(205, 80),
  wine: tinted(340, 60),
  purple: tinted(272, 45),
  charcoal: tinted(210, 12),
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

export type ClubThemeName = keyof typeof CLUB_THEMES;

/** What an admin chooses from. */
export const CLUB_THEME_NAMES: [ClubThemeName, string][] = [
  ["squashhub", "Navy"], ["blue", "Blue"], ["uitsig", "Green"], ["wine", "Wine red"], ["purple", "Purple"], ["charcoal", "Charcoal"],
];

/** A club by its id, or with the theme it saved. */
export type ThemedClub = string | { id?: string | null; theme?: string | null } | null | undefined;

/** For a club that has not chosen yet. */
const THEME_BY_CLUB: Record<string, ClubThemeName> = {
  "d8397b8a-60d3-4c4b-afee-25dab218bf19": "uitsig",
};

export function clubThemeName(club: ThemedClub): ClubThemeName {
  const { id, theme } = typeof club === "string" ? { id: club, theme: null } : club ?? {};
  return theme && Object.prototype.hasOwnProperty.call(CLUB_THEMES, theme) ? theme as ClubThemeName : THEME_BY_CLUB[id ?? ""] ?? "squashhub";
}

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

/** SquashHub's own, the same as in index.css: what a preview of a theme shows where that theme says nothing. */
export const PREVIEW: Colours = {
  "--primary": "217 62% 25%", "--primary-foreground": "42 50% 97%", "--card": "42 33% 98%", "--background": "200 22% 94%", "--accent": "44 91% 58%",
  "--member-pilot-navy": NAVY, "--member-pilot-ivory": "42 50% 97%", "--member-pilot-mark": "342 75% 57%",
};

/** What stands behind a club's logo on the dark top bar: a white block, or nothing. */
export type LogoBack = "white" | "none";

const themeOf = (club: ThemedClub): Colours => CLUB_THEMES[clubThemeName(club)].light;

/**
 * The club's own choice, which its logo carries in its address: `logo.png?back=none`. Without one, its theme decides.
 */
export function logoBackOf(club?: ThemedClub, logoUrl?: string | null): LogoBack {
  const chosen = /[?&]back=(white|none)$/.exec(logoUrl ?? "")?.[1] as LogoBack | undefined;
  return chosen ?? (themeOf(club)["--member-pilot-logo-back"] ? "none" : "white");
}

export function withLogoBack(logoUrl: string, back: LogoBack): string {
  const plain = logoUrl.replace(/[?&]back=\w+$/, "");
  return `${plain}${plain.includes("?") ? "&" : "?"}back=${back}`;
}

/** HSL channels, for `--member-pilot-logo-back`. */
export const clubLogoColour = (club: ThemedClub, back: LogoBack): string =>
  back === "white" ? "0 0% 100%" : themeOf(club)["--member-pilot-navy"] ?? NAVY;

/** The club's top bar, as one CSS colour. */
export const clubBarColour = (club?: ThemedClub): string => `hsl(${clubLogoColour(club, "none").split(" ").join(", ")})`;

/** The bar and a button of a theme, for its preview: also when the page itself is in another club's colours. */
export const themePreview = (theme: ClubThemeName): Colours => ({ ...PREVIEW, ...CLUB_THEMES[theme].light });

/** Styles for a club's theme; empty for SquashHub's own colours. */
export function clubThemeCss(club?: ThemedClub, logoUrl?: string | null): string {
  const { light, dark } = CLUB_THEMES[clubThemeName(club)];
  const back = logoBackOf(club, logoUrl);
  const logo = back === logoBackOf(club) ? "" : block("", { "--member-pilot-logo-back": clubLogoColour(club, back) });
  return block("", light) + block(".dark ", dark) + logo + homeBackdrop(light);
}
