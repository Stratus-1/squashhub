/** Shared tap-time check for main and registry doors; never grants access.
 *  "disabled" means no usable fence (switched off, or no door position saved). */
export function doorLocationMessage({ enabled, admin, state }: {
  enabled: boolean;
  admin: boolean;
  state: string;
}): string | null {
  if (!enabled || admin) return null;
  if (state === "inside" || state === "disabled") return null;
  if (state === "outside") return "Please move closer to the club to open the door.";
  if (state === "denied") return "SquashHub is not allowed to use your location. Allow location for SquashHub in your phone or browser settings, then try again.";
  return "Your location could not be found. Check that your phone’s Location/GPS is on, wait a few seconds and try again.";
}

/** Tap-time decision: trust a live "inside", otherwise take a fresh fix first. */
export async function checkDoorLocation(
  input: { enabled: boolean; admin: boolean; state: string },
  refresh: () => Promise<string>,
): Promise<string | null> {
  const first = doorLocationMessage(input);
  if (!first) return null;
  return doorLocationMessage({ ...input, state: await refresh() });
}
