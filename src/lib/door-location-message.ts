/** Shared tap-time check for main and registry doors; never grants access. */
export function doorLocationMessage({ enabled, admin, state, allowed }: {
  enabled: boolean;
  admin: boolean;
  state: string;
  allowed: boolean;
}): string | null {
  if (!enabled || admin) return null;
  if (state === "inside" && allowed) return null;
  if (state === "outside") return "Please move closer to the club to open the door.";
  return "Please switch on your phone’s Location/GPS and allow SquashHub to use your location.";
}