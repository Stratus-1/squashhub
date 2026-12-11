/**
 * Shared BLE transport hardening helpers for the Shelly fallback path.
 *
 * These exist because a Shelly's GATT RPC channel is timing-sensitive:
 *  - the device needs a few ms to latch the frame length written to Tx-CTL
 *    before the payload chunks arrive;
 *  - the Rx-CTL length register reads back 0 until the device has finished
 *    building its reply, so the first read must be retried, not trusted;
 *  - a GATT operation that never resolves (device drifted out of range mid
 *    exchange) would otherwise hang the unlock UI forever.
 *
 * Kept transport-agnostic (no Web Bluetooth / Capacitor imports) so both
 * `shelly-ble.ts` and `shelly-ble-native.ts` share identical behaviour and the
 * logic stays unit-testable.
 */

/** ms to let the device latch a control-register write before the next op. */
export const BLE_SETTLE_MS = 30;
/** ms budget for a single GATT read/write. */
export const BLE_OP_TIMEOUT_MS = 6000;
/** ms budget for one full request→response RPC exchange. */
export const BLE_EXCHANGE_TIMEOUT_MS = 15000;
/** How many times to poll Rx-CTL before giving up on a reply. */
export const BLE_RX_POLL_ATTEMPTS = 25;
/** Delay between Rx-CTL polls. */
export const BLE_RX_POLL_INTERVAL_MS = 60;

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Rejects with a readable message if `op` does not settle in time. */
export async function withBleTimeout<T>(
  op: () => Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      op(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Bluetooth timed out (${label}). Stay within a few metres of the Shelly and try again.`)),
          ms,
        );
      }),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // An inner step already named itself; wrapping it again only repeats the advice.
    if (/^Bluetooth (failed|timed out) \(/.test(message)) throw err;
    if (/GATT/i.test(message)) {
      throw new Error(`Bluetooth failed (${label}): ${message} Close other apps connected to the Shelly and try again nearby. The relay action was not confirmed.`);
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** ms to let a fresh connection settle before the first write; phones often refuse a write sent straight after connecting. */
export const BLE_POST_CONNECT_SETTLE_MS = 300;
/** Whole-session tries allowed while no command byte has been sent yet. */
export const BLE_PRE_COMMAND_ATTEMPTS = 3;
/** Pause before reconnecting after a refused pre-command step. */
export const BLE_RECONNECT_PAUSE_MS = 700;

/** ms budget for opening the Bluetooth connection or listing its services. */
export const BLE_CONNECT_TIMEOUT_MS = 12000;

/**
 * Open a connection that can neither hang nor fail on one bad attempt: each
 * try is time-limited, and a failed try is cleaned up and repeated once,
 * because a phone's first connection to a relay often drops.
 */
export async function connectWithRetry<T>(
  connect: () => Promise<T>,
  cleanup: () => void | Promise<void>,
  opts: { timeoutMs?: number; attempts?: number; pauseMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const attempts = opts.attempts ?? 2;
  const sleep = opts.sleep ?? delay;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await withBleTimeout(connect, opts.timeoutMs ?? BLE_CONNECT_TIMEOUT_MS, "connecting to the Shelly");
    } catch (err) {
      lastErr = err;
      try { await cleanup(); } catch { /* ignore */ }
      if (i < attempts - 1) await sleep(opts.pauseMs ?? 500);
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr ?? "");
  throw new Error(
    /timed out/i.test(msg)
      ? "Bluetooth could not connect to the Shelly. Close the Shelly app on every nearby phone, stand next to the relay and try again."
      : `Bluetooth could not connect to the Shelly (${msg || "unknown error"}). Close the Shelly app on every nearby phone, stand next to the relay and try again.`,
  );
}

/** Big-endian 4-byte frame length used by the Shelly RPC control registers. */
export function encodeFrameLength(byteLength: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, byteLength, false);
  return buf;
}

export function parseFrameLength(bytes: Uint8Array): number {
  if (bytes.byteLength < 4) {
    throw new Error("Shelly returned an invalid response length.");
  }
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
}

export function assertResponseLength(length: number): number {
  if (!Number.isFinite(length) || length < 1 || length > 64 * 1024) {
    throw new Error(`Shelly returned an invalid response length (${length}).`);
  }
  return length;
}

/**
 * Poll Rx-CTL until the device reports a non-zero reply length.
 * A zero length simply means "not ready yet" — the old code treated that first
 * read as authoritative and failed the unlock for a device that was fine.
 */
export async function pollResponseLength(
  readRxCtl: () => Promise<Uint8Array>,
  opts: { attempts?: number; intervalMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<number> {
  const attempts = opts.attempts ?? BLE_RX_POLL_ATTEMPTS;
  const intervalMs = opts.intervalMs ?? BLE_RX_POLL_INTERVAL_MS;
  const sleep = opts.sleep ?? delay;

  for (let i = 0; i < attempts; i += 1) {
    const raw = await readRxCtl();
    const length = raw.byteLength >= 4 ? parseFrameLength(raw) : 0;
    if (length > 0) return assertResponseLength(length);
    if (i < attempts - 1) await sleep(intervalMs);
  }
  throw new Error("The Shelly did not answer over Bluetooth. Move closer, make sure no other phone is connected to it, and try again.");
}

/**
 * Read the reply payload chunk by chunk. Empty reads are tolerated (the device
 * may still be filling its buffer) up to a bounded number of retries.
 */
export async function readResponseBody(
  responseLength: number,
  readData: () => Promise<Uint8Array>,
  opts: { emptyReadLimit?: number; intervalMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<Uint8Array> {
  const emptyReadLimit = opts.emptyReadLimit ?? 10;
  const intervalMs = opts.intervalMs ?? BLE_RX_POLL_INTERVAL_MS;
  const sleep = opts.sleep ?? delay;

  const response = new Uint8Array(responseLength);
  let offset = 0;
  let emptyReads = 0;

  while (offset < responseLength) {
    const bytes = await readData();
    if (!bytes.byteLength) {
      emptyReads += 1;
      if (emptyReads > emptyReadLimit) {
        throw new Error("Shelly returned an incomplete Bluetooth response.");
      }
      await sleep(intervalMs);
      continue;
    }
    emptyReads = 0;
    const remaining = responseLength - offset;
    response.set(bytes.subarray(0, remaining), offset);
    offset += Math.min(bytes.byteLength, remaining);
  }
  return response;
}

/** Split an encoded RPC payload into MTU-safe write chunks. */
export function chunkPayload(payload: Uint8Array, chunkSize = 20): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < payload.byteLength; i += chunkSize) {
    chunks.push(payload.slice(i, i + chunkSize));
  }
  return chunks;
}
