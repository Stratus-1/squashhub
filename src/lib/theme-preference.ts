const CHOICE_KEY = "theme";
const FOLLOW_DEVICE_KEY = "theme-follows-device-v4";

export type ThemeChoice = "dark" | "light" | null;

type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * One-time reset. The previous build pinned every user to dark, including people
 * who never chose it, so clear that saved value and let everyone start following
 * their own phone or computer. A choice made from now on is kept.
 */
export function migrateToFollowDevice(storage: ThemeStorage): void {
  if (!storage.getItem(FOLLOW_DEVICE_KEY)) {
    storage.removeItem(CHOICE_KEY);
    storage.setItem(FOLLOW_DEVICE_KEY, "1");
  }
}

/** The person's own switch, or null when they have not chosen and follow the device. */
export function readThemeChoice(storage: Pick<Storage, "getItem">): ThemeChoice {
  const saved = storage.getItem(CHOICE_KEY);
  return saved === "light" || saved === "dark" ? saved : null;
}

/** The phone or computer's own light/dark setting. */
export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Dark when the person chose dark, or chose nothing and the device is dark. */
export function shouldUseDarkTheme(storage: Pick<Storage, "getItem">): boolean {
  const choice = readThemeChoice(storage);
  return choice === null ? systemPrefersDark() : choice === "dark";
}

const listeners = new Set<() => void>();

function notifyTheme() {
  for (const listener of listeners) listener();
}

function systemQuery() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia("(prefers-color-scheme: dark)");
}

/**
 * Re-run a listener whenever the person switches or the device changes its own
 * light/dark setting. Returns a function that stops listening again.
 */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const query = systemQuery();
  query?.addEventListener("change", notifyTheme);
  return () => {
    listeners.delete(listener);
    query?.removeEventListener("change", notifyTheme);
  };
}

/** Remember an explicit choice and tell every open view to apply it. */
export function setThemeChoice(dark: boolean): void {
  localStorage.setItem(CHOICE_KEY, dark ? "dark" : "light");
  notifyTheme();
}
