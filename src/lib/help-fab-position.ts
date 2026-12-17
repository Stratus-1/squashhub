/** Where the user parked the Help & support bubble, per device. */
export const HELP_FAB_POSITION_KEY = "sh.help-fab.position";
/** Movement below this is a tap that opens help, not a drag. */
export const HELP_FAB_DRAG_THRESHOLD = 6;

export interface FabPoint { x: number; y: number }
export interface FabBox { width: number; height: number }

/** Keep the whole bubble on screen, clear of the edges and the bottom menu. */
export function clampFabPosition(point: FabPoint, bubble: FabBox, viewport: FabBox, bottomReserve = 8, margin = 8): FabPoint {
  const maxX = Math.max(margin, viewport.width - bubble.width - margin);
  const maxY = Math.max(margin, viewport.height - bubble.height - bottomReserve);
  return {
    x: Math.round(Math.min(Math.max(point.x, margin), maxX)),
    y: Math.round(Math.min(Math.max(point.y, margin), maxY)),
  };
}

export function isFabDrag(start: FabPoint, now: FabPoint): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= HELP_FAB_DRAG_THRESHOLD;
}

/** A saved position is used only when it is two real numbers; anything else falls back to the usual corner. */
export function parseFabPosition(raw: string | null | undefined): FabPoint | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return Number.isFinite(v?.x) && Number.isFinite(v?.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}
