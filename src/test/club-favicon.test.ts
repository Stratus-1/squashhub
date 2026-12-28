import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { fitsTab } from "@/lib/club-favicon";
import { clubLogoColour, clubThemeCss, logoBackOf, withLogoBack } from "@/lib/club-theme";

it("keeps SquashHub's icon for a logo that can't be read in a tab", () => {
  expect(fitsTab(324, 264)).toBe(true);
  expect(fitsTab(100, 200)).toBe(true);
  expect(fitsTab(300, 90)).toBe(false);
  expect(fitsTab(0, 0)).toBe(false);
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
