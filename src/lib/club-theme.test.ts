import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLUB_THEME_NAMES, CLUB_THEMES, PREVIEW, clubBarColour, clubThemeCss, clubThemeName } from "@/lib/club-theme";
import { RIVERSIDE_MEMBER_PILOT_CLUB_ID } from "@/lib/member-pilot";

const css = readFileSync("src/index.css", "utf8");
/** The colour variables index.css sets for one exact selector. */
const defaults = (selector: string): Record<string, string> => {
  const body = css.split(`\n${selector} {\n`)[1].split("\n}")[0];
  return Object.fromEntries([...body.matchAll(/(--[\w-]+): (\d+ \d+% \d+%);/g)].map((match) => [match[1], match[2]]));
};
const base = defaults(".member-pilot");
const baseDark = defaults(".dark .member-pilot:where(:not(.club-entry-own, .club-entry-window))");

function luminance(channels: string): number {
  const [h, s, l] = channels.match(/\d+/g)!.map(Number);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

describe("club themes", () => {
  it("leaves Riverside and unknown clubs on SquashHub's own colours", () => {
    expect(clubThemeCss(RIVERSIDE_MEMBER_PILOT_CLUB_ID)).toBe("");
    expect(clubThemeCss("another-club")).toBe("");
    expect(clubThemeCss(null)).toBe("");
    expect(clubBarColour(null)).toBe("hsl(223, 74%, 12%)");
  });

  it("gives Uitsig its green in light and dark", () => {
    const uitsig = clubThemeCss("d8397b8a-60d3-4c4b-afee-25dab218bf19");
    expect(uitsig).toMatch(/^\.member-pilot,\.member-pilot \.member-home\{[^}]*--primary:142 58% 26%;/);
    expect(uitsig).toMatch(/body:has\(\.member-pilot-home,\.member-pilot-bookings,\.member-page-title,\.club-entry-own\)\{background-color:hsl\(155 59% 15%\);\}$/);
    expect(uitsig).toMatch(/\}\.dark \.member-pilot:where\(:not\(\.club-entry-own, \.club-entry-window\)\),\.dark \.member-pilot \.member-home\{[^}]*--primary:140 46% 66%;/);
  });

  it("follows what the club saved, and only a theme that exists", () => {
    const uitsig = "d8397b8a-60d3-4c4b-afee-25dab218bf19";
    expect(clubThemeName({ id: "another-club", theme: "wine" })).toBe("wine");
    expect(clubThemeName({ id: uitsig, theme: "squashhub" })).toBe("squashhub");
    expect(clubThemeCss({ id: uitsig, theme: "squashhub" })).toBe("");
    for (const theme of [null, undefined, "", "constructor", "}body{display:none"]) {
      expect(clubThemeName({ id: uitsig, theme })).toBe("uitsig");
      expect(clubThemeName({ id: "another-club", theme })).toBe("squashhub");
    }
    expect(CLUB_THEME_NAMES.map(([name]) => name).sort()).toEqual(Object.keys(CLUB_THEMES).sort());
  });

  it("previews SquashHub's colours as index.css has them", () => {
    for (const [name, colour] of Object.entries(PREVIEW)) expect(base[name], name).toBe(colour);
  });

  describe.each(Object.entries(CLUB_THEMES))("%s", (_name, theme) => {
    const light: Record<string, string> = theme.light;
    const dark: Record<string, string> = theme.dark;

    it("sets only colours the design reads, and never loses a dark colour to a light one", () => {
      for (const name of Object.keys({ ...light, ...dark })) expect(base).toHaveProperty([name]);
      for (const name of Object.keys(light)) if (name in baseDark) expect(dark).toHaveProperty([name]);
    });

    it.each([
      ["light", { ...base, ...light }],
      ["dark", { ...base, ...baseDark, ...light, ...dark }],
    ])("keeps words readable in %s", (_mode, colours: Record<string, string>) => {
      for (const [words, behind] of [
        ["--foreground", "--background"],
        ["--foreground", "--card"],
        ["--muted-foreground", "--background"],
        ["--primary", "--background"],
        ["--primary-foreground", "--primary"],
        ["--secondary-foreground", "--secondary"],
        ["--accent-foreground", "--accent"],
        ["--accent-foreground", "--member-pilot-action"],
        ["--member-pilot-ivory", "--member-pilot-navy"],
        ["--member-pilot-soft", "--member-pilot-navy"],
        ["--accent", "--member-pilot-navy"],
      ]) expect(contrast(colours[words], colours[behind]), `${words} on ${behind}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours["--member-pilot-mark"], colours["--member-pilot-navy"])).toBeGreaterThanOrEqual(3);
    });
  });
});
