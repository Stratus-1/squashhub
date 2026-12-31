import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { clubShortName, iconProblem, isSvgUrl, placeLogo } from "@/lib/club-icon";
import { clubLogoColour, clubThemeCss, logoBackOf, withLogoBack } from "@/lib/club-theme";

it("keeps SquashHub's icon for a logo that is too long or too small", () => {
  expect(iconProblem(324, 264)).toBeNull();
  expect(iconProblem(150, 300)).toBeNull();
  expect(iconProblem(300, 90)).toBe("long");
  expect(iconProblem(100, 100)).toBe("small");
  expect(iconProblem(100, 100, isSvgUrl("https://x/logo.svg?back=none"))).toBeNull();
  expect(iconProblem(0, 0)).toBe("small");
});

it("keeps every corner of the logo inside the circle Android may cut", () => {
  const { x, y } = placeLogo(512, 300, 300, true);
  expect(Math.hypot(256 - x, 256 - y)).toBeLessThanOrEqual(0.4 * 512 + 0.001);
});

const UITSIG = "d8397b8a-60d3-4c4b-afee-25dab218bf19";

it("puts white behind a logo, unless the club's theme or the club itself says nothing", () => {
  expect(logoBackOf("another club", "https://x/logo.png?t=1")).toBe("white");
  expect(logoBackOf(null)).toBe("white");
  expect(logoBackOf(UITSIG, "https://x/logo.png?t=1")).toBe("none");
  expect(logoBackOf(UITSIG, "https://x/logo.png?back=white")).toBe("white");
  expect(logoBackOf("another club", "https://x/logo.png?t=1&back=none")).toBe("none");
});

it("keeps one choice in the logo's address", () => {
  expect(withLogoBack("https://x/logo.png", "none")).toBe("https://x/logo.png?back=none");
  expect(withLogoBack("https://x/logo.png?back=none", "white")).toBe("https://x/logo.png?back=white");
  expect(withLogoBack("https://x/logo.png?t=1&back=white", "none")).toBe("https://x/logo.png?t=1&back=none");
});

it("gives nothing the colour of the club's own bar, and only then adds a style", () => {
  expect(clubLogoColour(UITSIG, "none")).toBe("155 59% 15%");
  expect(readFileSync("src/index.css", "utf8")).toContain(`--member-pilot-navy: ${clubLogoColour("another club", "none")};`);
  expect(clubThemeCss("another club", "https://x/logo.png?back=white")).toBe("");
  expect(clubThemeCss("another club", "https://x/logo.png?back=none")).toContain("--member-pilot-logo-back:223 74% 12%;");
  expect(clubThemeCss(UITSIG, "https://x/logo.png?back=white")).toContain("{--member-pilot-logo-back:0 0% 100%;}");
});

it("removes Squash Club from active club names so their icon labels fit", () => {
  const activeClubs = [
    ["Akasia Squash Club", "Akasia"],
    ["De Kaap Squash Club", "De Kaap"],
    ["Durbanville Squash Club", "Durbanville"],
    ["Hermanus Squash Club", "Hermanus"],
    ["Meyerton Squash Club", "Meyerton"],
    ["St John's", "St John's"],
    ["Uitsig Squash Club", "Uitsig"],
  ] as const;
  for (const [name, shortName] of activeClubs) {
    expect(clubShortName(name)).toBe(shortName);
    expect(shortName.length).toBeLessThanOrEqual(13);
  }
  expect(clubShortName("Riverside Squash Club")).toBe("Riverside");
  expect(clubShortName("Highveld Sports Club")).toBe("Highveld");
  expect(clubShortName("Riverside")).toBe("Riverside");
  expect(clubShortName("Constantiaberg")).toBe("Constantiaberg");
});
