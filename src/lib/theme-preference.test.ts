import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isDesktopViewport,
  migrateToFollowDevice,
  readThemeChoice,
  shouldUseDarkTheme,
  setThemeChoice,
  subscribeTheme,
} from "./theme-preference";

function storage(values: Record<string, string> = {}) {
  const entries = new Map(Object.entries(values));
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

let systemDark = false;
let desktop = false;

/** Stand in for a phone or computer with its own light/dark setting. */
function stubView(options: { dark: boolean; desktop: boolean }) {
  systemDark = options.dark;
  desktop = options.desktop;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-color-scheme") ? systemDark : desktop,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe("theme follows the device unless the person chooses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    systemDark = false;
    desktop = false;
  });

  it("has no saved choice for a person who never switched", () => {
    expect(readThemeChoice(storage())).toBeNull();
  });

  it("keeps an explicit choice", () => {
    expect(readThemeChoice(storage({ theme: "light" }))).toBe("light");
    expect(readThemeChoice(storage({ theme: "dark" }))).toBe("dark");
  });

  it("ignores a saved value that is not a real choice", () => {
    expect(readThemeChoice(storage({ theme: "system" }))).toBeNull();
  });

  it("recognises a computer window", () => {
    stubView({ dark: false, desktop: true });
    expect(isDesktopViewport()).toBe(true);
    stubView({ dark: false, desktop: false });
    expect(isDesktopViewport()).toBe(false);
  });

  it("follows the phone's own setting on a phone", () => {
    stubView({ dark: true, desktop: false });
    expect(shouldUseDarkTheme(storage())).toBe(true);
    stubView({ dark: false, desktop: false });
    expect(shouldUseDarkTheme(storage())).toBe(false);
  });

  it("starts light on a computer even when the computer itself is dark", () => {
    stubView({ dark: true, desktop: true });
    expect(shouldUseDarkTheme(storage())).toBe(false);
  });

  it("keeps the person's choice over the device on a computer", () => {
    stubView({ dark: false, desktop: true });
    expect(shouldUseDarkTheme(storage({ theme: "dark" }))).toBe(true);
  });

  it("keeps the person's choice over the device on a phone", () => {
    stubView({ dark: true, desktop: false });
    expect(shouldUseDarkTheme(storage({ theme: "light" }))).toBe(false);
  });

  it("clears the older pinned dark preference once, then keeps new choices", () => {
    const saved = storage({ theme: "dark" });
    migrateToFollowDevice(saved);
    expect(readThemeChoice(saved)).toBeNull();

    saved.setItem("theme", "light");
    migrateToFollowDevice(saved);
    expect(readThemeChoice(saved)).toBe("light");
  });

  it("tells open views when the person switches, and not after they stop listening", () => {
    stubView({ dark: false, desktop: false });
    const seen: boolean[] = [];
    const stop = subscribeTheme(() => seen.push(shouldUseDarkTheme(localStorage)));

    setThemeChoice(true);
    setThemeChoice(false);
    stop();
    setThemeChoice(true);

    expect(seen).toEqual([true, false]);
    expect(localStorage.getItem("theme")).toBe("dark");
  });
});
