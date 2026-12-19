import { sendWhileBusy } from "./shelly-pace.ts";

// Shelly Cloud acknowledges that a command was accepted, not that the relay
// switched. After a switch-on the sweep reads the relay's real output and keeps
// re-sending until the relay itself reports "on"; then it stops checking.

export type RelayState = { online: boolean | null; output: boolean | null };

export type RelayConfirmAction = "confirm" | "resend" | "wait";

/**
 * - confirm: the relay is reachable and reports its output on; stop checking.
 * - resend: the relay is offline (a remembered "on" cannot be trusted) or reports off.
 * - wait: the state could not be read; check again next minute without switching.
 */
export function relayConfirmAction(state: RelayState): RelayConfirmAction {
  if (state.online === false) return "resend";
  if (state.output === true) return "confirm";
  if (state.output === false) return "resend";
  return "wait";
}

/** Pull online/output for one channel out of a Shelly Cloud v2 `devices/api/get` reply. */
export function parseRelayState(raw: string, channel: number): RelayState {
  try {
    const parsed = JSON.parse(raw);
    const state = Array.isArray(parsed) ? parsed[0] : null;
    if (!state) return { online: null, output: null };
    const online = state.online === 1 || state.online === true ? true : state.online === 0 || state.online === false ? false : null;
    const status = state.status ?? {};
    const candidates = [
      status[`switch:${channel}`]?.output,
      status[`light:${channel}`]?.output,
      status.relays?.[channel]?.ison,
      status.lights?.[channel]?.ison,
    ];
    const found = candidates.find((v) => typeof v === "boolean");
    return { online, output: typeof found === "boolean" ? found : null };
  } catch {
    return { online: null, output: null };
  }
}

export async function readRelayState(params: {
  server: string;
  authKey: string;
  deviceId: string;
  channel: number;
  fetchImpl?: typeof fetch;
  pace?: (account: string) => Promise<void>;
}): Promise<RelayState> {
  const doFetch = params.fetchImpl ?? fetch;
  try {
    const res = await sendWhileBusy(async () => {
      await params.pace?.(`${params.server}|${params.authKey}`);
      return doFetch(`${params.server}/v2/devices/api/get?auth_key=${encodeURIComponent(params.authKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [params.deviceId], select: ["status"] }),
        signal: AbortSignal.timeout(8000),
      });
    });
    const raw = await res.text();
    if (!res.ok) return { online: null, output: null };
    return parseRelayState(raw, params.channel);
  } catch {
    return { online: null, output: null };
  }
}

/** When the relay's own switch-off timer fires, for a switch-on sent at `nowMs`. */
export function relayTimerOffAt(nowMs: number, remainingSec: number | null | undefined): string | null {
  if (typeof remainingSec !== "number" || !(remainingSec > 0)) return null;
  return new Date(nowMs + Math.round(remainingSec) * 1000).toISOString();
}

/**
 * True when the booking now ends more than a minute after the relay's timer will
 * switch the lights off: the booking was lengthened after the switch-on (the next
 * slot was added to it). Sessions without a recorded timer are left alone.
 */
export function relayTimerNeedsExtending(
  relayOffAt: string | null | undefined,
  nowMs: number,
  remainingSec: number | null | undefined,
): boolean {
  if (!relayOffAt || typeof remainingSec !== "number" || !(remainingSec > 0)) return false;
  const offMs = Date.parse(relayOffAt);
  if (Number.isNaN(offMs)) return false;
  return nowMs + remainingSec * 1000 - offMs > 60_000;
}
