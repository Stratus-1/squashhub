/** Saved device states that no longer belong to any installed device (e.g. a replaced relay). */
export function staleDeviceIds(savedIds: string[], installedIds: string[]): string[] {
  const installed = new Set(installedIds);
  return [...new Set(savedIds)].filter((id) => !!id && !installed.has(id));
}
