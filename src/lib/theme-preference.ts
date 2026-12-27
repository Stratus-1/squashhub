/** Reset older preferences once; subsequent explicit light selections survive reloads. */
export function initializeDarkDefault(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): boolean {
  if (!storage.getItem("theme-dark-default-v3")) {
    storage.removeItem("theme");
    storage.setItem("theme-dark-default-v3", "1");
  }
  return storage.getItem("theme") !== "light";
}