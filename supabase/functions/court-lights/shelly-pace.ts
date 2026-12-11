// Shelly Cloud allows about one command a second per account. Several courts
// starting in the same second used to be refused ("Too many requests") and fell
// back to the older command, which switches on without the switch-off timer.
// Commands to one account are therefore spaced out, and a refused command is
// tried again before any fallback.

export const SHELLY_COMMAND_GAP_MS = 1100;
export const SHELLY_BUSY_RETRIES = 2;
export const SHELLY_BUSY_WAIT_MS = 1500;

type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Returns a `wait(account)` that resolves once `gapMs` has passed since that account's last command. */
export function createCommandPacer(opts: { gapMs?: number; now?: () => number; sleep?: Sleep } = {}) {
  const gapMs = opts.gapMs ?? SHELLY_COMMAND_GAP_MS;
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? realSleep;
  const nextFree = new Map<string, number>();
  return async (account: string) => {
    const at = Math.max(now(), nextFree.get(account) ?? 0);
    nextFree.set(account, at + gapMs);
    const delay = at - now();
    if (delay > 0) await sleep(delay);
  };
}

/** Sends a command, trying again while Shelly answers "Too many requests" (429). */
export async function sendWhileBusy<T extends { status: number }>(
  send: () => Promise<T>,
  opts: { retries?: number; waitMs?: number; sleep?: Sleep } = {},
): Promise<T> {
  const retries = opts.retries ?? SHELLY_BUSY_RETRIES;
  const waitMs = opts.waitMs ?? SHELLY_BUSY_WAIT_MS;
  const sleep = opts.sleep ?? realSleep;
  let response = await send();
  for (let i = 0; i < retries && response.status === 429; i++) {
    await sleep(waitMs);
    response = await send();
  }
  return response;
}
