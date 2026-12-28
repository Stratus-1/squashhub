import { afterEach, describe, expect, it, vi } from "vitest";
import {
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

function stubSystemTheme(dark: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: dark,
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

  it("follows the device when nothing was chosen", () => {
    stubSystemTheme(true);
    expect(shouldUseDarkTheme(storage())).toBe(true);
    stubSystemTheme(false);
    expect(shouldUseDarkTheme(storage())).toBe(false);
  });

  it("keeps the person's choice over the device", () => {
    stubSystemTheme(true);
    expect(shouldUseDarkTheme(storage({ theme: "light" }))).toBe(false);
    stubSystemTheme(false);
    expect(shouldUseDarkTheme(storage({ theme: "dark" }))).toBe(true);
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
