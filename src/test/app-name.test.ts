import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("has no app name of its own in the page, or an iPhone gives it to every club's app", () => {
  const page = readFileSync("index.html", "utf8");
  expect(page).not.toMatch(/<meta[^>]+name="(application-name|apple-mobile-web-app-title)"/);
  expect(page).toContain('rel="manifest"');
});
