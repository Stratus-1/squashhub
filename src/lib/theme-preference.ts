const CHOICE_KEY = "theme";
const FOLLOW_DEVICE_KEY = "theme-follows-device-v4";
const DESKTOP_QUERY = "(min-width: 768px)";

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

function mediaQuery(query: string): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(query);
}

/** The phone or computer's own light/dark setting. */
export function systemPrefersDark(): boolean {
  return mediaQuery("(prefers-color-scheme: dark)")?.matches ?? true;
}

/** A computer or large tablet rather than a phone. */
export function isDesktopViewport(): boolean {
  return mediaQuery(DESKTOP_QUERY)?.matches ?? false;
}

/**
 * Dark when the person chose dark. With no choice of their own, a computer
 * starts light and a phone follows the light or dark setting saved on it.
 */
export function shouldUseDarkTheme(storage: Pick<Storage, "getItem">): boolean {
  const choice = readThemeChoice(storage);
  if (choice !== null) return choice === "dark";
  return isDesktopViewport() ? false : systemPrefersDark();
}

const listeners = new Set<() => void>();

function notifyTheme() {
  for (const listener of listeners) listener();
}

/**
 * Re-run a listener whenever the person switches, the device changes its own
 * light/dark setting, or the window moves between phone and computer sizes.
 * Returns a function that stops listening again.
 */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const queries = [mediaQuery("(prefers-color-scheme: dark)"), mediaQuery(DESKTOP_QUERY)].filter(
    (query): query is MediaQueryList => query !== null,
  );
  for (const query of queries) query.addEventListener("change", notifyTheme);
  return () => {
    listeners.delete(listener);
    for (const query of queries) query.removeEventListener("change", notifyTheme);
  };
}

/** Remember an explicit choice and tell every open view to apply it. */
export function setThemeChoice(dark: boolean): void {
  localStorage.setItem(CHOICE_KEY, dark ? "dark" : "light");
  notifyTheme();
}
