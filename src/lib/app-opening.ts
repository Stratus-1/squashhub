import { useSyncExternalStore } from "react";

/** Installed on a phone the app is seldom loaded again, only brought back. Away this long, coming back counts as opening it. */
export const AWAY_MS = 5 * 60_000;

let opening = 0, leftAt = 0;
const listeners = new Set<() => void>();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") leftAt = Date.now();
  else if (leftAt && Date.now() - leftAt >= AWAY_MS) {
    opening += 1;
    listeners.forEach((listener) => listener());
  }
});

/** A number that changes every time the app is opened again. A quick look at another app does not count. */
export const useAppOpening = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  () => opening,
);
