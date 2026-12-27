import { describe, expect, it } from "vitest";
import { initializeDarkDefault } from "./theme-preference";

function storage(values: Record<string, string> = {}) {
  const entries = new Map(Object.entries(values));
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

describe("dark-first theme", () => {
  it("starts a new user in dark mode", () => {
    expect(initializeDarkDefault(storage())).toBe(true);
  });
  it("resets an older light preference once, including users on the previous default", () => {
    const saved = storage({ theme: "light", "theme-dark-default-v2": "1" });
    expect(initializeDarkDefault(saved)).toBe(true);
    saved.setItem("theme", "light");
    expect(initializeDarkDefault(saved)).toBe(false);
  });
  it("keeps light when explicitly selected after the reset", () => {
    expect(initializeDarkDefault(storage({ theme: "light", "theme-dark-default-v3": "1" }))).toBe(false);
  });
  it("defaults to dark for an absent or invalid preference after the reset", () => {
    expect(initializeDarkDefault(storage({ "theme-dark-default-v3": "1" }))).toBe(true);
    expect(initializeDarkDefault(storage({ theme: "system", "theme-dark-default-v3": "1" }))).toBe(true);
  });
});