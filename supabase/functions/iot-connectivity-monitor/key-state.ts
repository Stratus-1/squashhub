/** Shelly Cloud refuses the club's key (e.g. after the Shelly app password was changed). */
export function isKeyRejected(httpStatus: number, body: string): boolean {
  if (httpStatus === 401) return true;
  return /invalid_token|"error"\s*:\s*"UNAUTHORIZED"/i.test(body || "");
}

/** One club's answer across its Shelly servers: any good read wins; only refusals = rejected; else unknown. */
export function combineKeyChecks(checks: Array<"ok" | "rejected" | "unknown">): boolean | null {
  if (checks.includes("ok")) return false;
  if (checks.includes("rejected")) return true;
  return null;
}

export type KeyState = { rejectedSince: string | null; alertSentAt: string | null };
export type KeyStep = KeyState & { action: "alert" | "restored" | null };

/**
 * rejected: true = key refused, false = key accepted, null = unknown (Shelly Cloud unreachable) → nothing changes.
 * One alert once the refusal has lasted the grace period; one "working again" notice only if that alert went out.
 */
export function nextKeyState(prev: KeyState, rejected: boolean | null, nowIso: string, graceMs: number): KeyStep {
  if (rejected === null) return { ...prev, action: null };
  if (!rejected) return { rejectedSince: null, alertSentAt: null, action: prev.alertSentAt ? "restored" : null };
  if (!prev.rejectedSince) return { rejectedSince: nowIso, alertSentAt: null, action: null };
  if (!prev.alertSentAt && new Date(nowIso).getTime() - new Date(prev.rejectedSince).getTime() >= graceMs) {
    return { rejectedSince: prev.rejectedSince, alertSentAt: nowIso, action: "alert" };
  }
  return { ...prev, action: null };
}
