import { expect, it } from "vitest";
import { fitsTab } from "@/lib/club-favicon";
import { clubLogoBack } from "@/lib/club-theme";

it("keeps SquashHub's icon for a logo that can't be read in a tab", () => {
  expect(fitsTab(324, 264)).toBe(true);
  expect(fitsTab(100, 200)).toBe(true);
  expect(fitsTab(300, 90)).toBe(false);
  expect(fitsTab(0, 0)).toBe(false);
});

it("puts white behind a logo, unless the club's theme has its own colour", () => {
  expect(clubLogoBack("d8397b8a-60d3-4c4b-afee-25dab218bf19")).toBe("hsl(155 59% 15%)");
  expect(clubLogoBack("another club")).toBe("hsl(0 0% 100%)");
  expect(clubLogoBack(null)).toBe("hsl(0 0% 100%)");
});
