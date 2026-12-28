import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";

const page = readFileSync("index.html", "utf8");
const script = page.match(/<script>([\s\S]*?)<\/script>/)![1];
const start = window.location.href;

afterEach(() => { window.history.replaceState(null, "", start); document.querySelectorAll('link[rel="manifest"]').forEach((link) => link.remove()); });

it("writes no app name or manifest in the page, or an iPhone gives it to every club's app", () => {
  expect(page).not.toMatch(/<meta[^>]+name="(application-name|apple-mobile-web-app-title)"/);
  expect(page).not.toMatch(/<link[^>]+rel="manifest"/);
});

it.each([
  ["/", "/manifest.webmanifest"],
  ["/?club=uit", "/club-manifests/uit.webmanifest"],
  ["/?club=www", "/manifest.webmanifest"],
  ["/?club=../x", "/manifest.webmanifest"],
])("gives %s one manifest: %s", (address, manifest) => {
  window.history.replaceState(null, "", address);
  new Function(script)();
  expect([...document.querySelectorAll('link[rel="manifest"]')].map((link) => link.getAttribute("href"))).toEqual([manifest]);
});
