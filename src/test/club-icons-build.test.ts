import { readFileSync } from "node:fs";
import { loadImage } from "@napi-rs/canvas";
import { afterEach, expect, it, vi } from "vitest";
import { buildClubManifest, drawClubIcons } from "../../vite-plugin-club-manifests";

const STORAGE = "https://files.test", LOGO = `${STORAGE}/storage/v1/object/public/club-logos/c1/logo.png?back=none`;
const answer = (body: BodyInit, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
AbortSignal.timeout ??= () => new AbortController().signal; // the test browser has none, the build does
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("draws a club's logo as icons of exactly the sizes phones ask for", async () => {
  answer(readFileSync("public/favicon.png"));
  const icons = await drawClubIcons({ id: "c1", logo_url: LOGO }, STORAGE);
  for (const [file, size] of [["180", 180], ["192", 192], ["512", 512], ["512-round", 512]] as const) {
    const { width, height } = await loadImage(Buffer.from(icons![file]));
    expect([width, height]).toEqual([size, size]);
  }
});

it("leaves the club on SquashHub's icons when anything is wrong with the logo", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  answer("not a picture");
  expect(await drawClubIcons({ id: "c1", logo_url: LOGO }, STORAGE)).toBeNull();
  answer("gone", 404);
  expect(await drawClubIcons({ id: "c1", logo_url: LOGO }, STORAGE)).toBeNull();
  expect(await drawClubIcons({ id: "c1", logo_url: null }, STORAGE)).toBeNull();
  answer(readFileSync("public/favicon.png"));
  expect(await drawClubIcons({ id: "c1", logo_url: "https://elsewhere.test/logo.png" }, STORAGE)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the full club name but removes Squash Club from its phone label", () => {
  const manifest = JSON.parse(buildClubManifest("Durbanville Squash Club", "dsc"));
  expect(manifest.name).toBe("Durbanville Squash Club");
  expect(manifest.short_name).toBe("Durbanville");
});

it("names the club's icons in its manifest only when they exist", () => {
  const icons = (version?: string) => JSON.parse(buildClubManifest("Test club", "test", version)).icons.map((icon: { src: string }) => icon.src);
  expect(icons("abc")).toEqual(["180", "192", "512", "512-round"].map((file) => `/club-icons/test-${file}.png?v=abc`));
  expect(icons().every((src: string) => src.startsWith("/pwa-"))).toBe(true);
});
