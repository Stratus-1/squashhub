/**
 * Direct-Bluetooth fallback for Shelly relays.
 *
 * Used only when the primary cloud path (SquashHub → Shelly Cloud API) fails
 * because the phone or router is offline. The pulse is sent over the phone's
 * Web Bluetooth stack directly to the Shelly's local GATT service; the
 * corresponding access/light event is then queued in the offline outbox so it
 * still gets attributed to the member once connectivity returns.
 *
 * Shelly Gen2/Gen3 devices expose an RPC-over-BLE characteristic:
 *   Service         5f6d4f53-5f52-5043-5f53-56435f49445f  ("_mOS_RPC_SVC_ID_")
 *   Data (write)    5f6d4f53-5f52-5043-5f64-6174615f5f5f
 *   Data (notify)   5f6d4f53-5f52-5043-5f64-6174615f5f5f  (same char)
 *   Tx-CTL          5f6d4f53-5f52-5043-5f74-785f63746c5f
 *   Rx-CTL          5f6d4f53-5f52-5043-5f72-785f63746c5f
 *
 * A `Switch.Set` RPC uses `toggle_after` so the relay auto-releases (door
 * strike / lights kill-switch). The response is required: a completed GATT
 * write is not proof that the relay accepted the command.
 */

import {
  executeShellyRpc,
  SHELLY_RPC_DATA,
  SHELLY_RPC_RXCTL,
  SHELLY_RPC_SERVICE,
  SHELLY_RPC_TXCTL,
  type ShellyRpcRequest,
} from "./shelly-ble-rpc";
import {
  BLE_CONNECT_TIMEOUT_MS,
  BLE_EXCHANGE_TIMEOUT_MS,
  BLE_OP_TIMEOUT_MS,
  BLE_POST_CONNECT_SETTLE_MS,
  BLE_PRE_COMMAND_ATTEMPTS,
  BLE_RECONNECT_PAUSE_MS,
  BLE_SETTLE_MS,
  chunkPayload,
  connectWithRetry,
  delay,
  encodeFrameLength,
  pollResponseLength,
  readResponseBody,
  withBleTimeout,
} from "./shelly-ble-transport";


/** Allterco Robotics (Shelly) Bluetooth SIG company identifier. */
export const SHELLY_COMPANY_ID = 0x0ba9;

export type BlePulseParams = {
  /** Skip the Shelly-name filter and list every nearby device. */
  showAllDevices?: boolean;
  /** Advertised MAC (or last 6 hex) — used as a name filter. */
  mac: string;
  /** BLE control password if the device requires one (Shelly RPC auth). */
  password?: string | null;
  channel?: number;
  pulseMs?: number;
  /** "on" (default) or "off" for lights-off scenarios. */
  turn?: "on" | "off";
};

export function isWebBluetoothAvailable() {
  return typeof navigator !== "undefined"
    && typeof (navigator as any).bluetooth?.requestDevice === "function";
}

/** Browser methods exist even when the relay does not advertise that write mode. */
function writeCharacteristic(characteristic: any, value: Uint8Array): Promise<void> {
  if (characteristic.properties?.writeWithoutResponse === true
      && characteristic.writeValueWithoutResponse) {
    return characteristic.writeValueWithoutResponse(value);
  }
  if (characteristic.writeValueWithResponse) return characteristic.writeValueWithResponse(value);
  return characteristic.writeValue(value);
}

/**
 * Web Bluetooth is blocked inside cross-origin iframes unless the parent sets
 * `allow="bluetooth"`. The Lovable preview iframe does not, so requestDevice
 * either throws SecurityError or shows an empty chooser. Detect it so we can
 * tell the admin to open the app in its own tab instead of chasing hardware.
 */
export function isInBlockedIframe() {
  if (typeof window === "undefined") return false;
  try {
    if (window.self === window.top) return false;
  } catch {
    return true; // cross-origin access threw → we're framed
  }
  const fp: any = (document as any).featurePolicy || (document as any).permissionsPolicy;
  try {
    if (fp?.allowsFeature) return !fp.allowsFeature("bluetooth");
  } catch { /* ignore */ }
  return true;
}

export function describeBleError(err: any): string {
  const name = err?.name || "";
  const msg = String(err?.message || err || "");
  if (name === "NotFoundError" && /cancelled|chooser/i.test(msg)) {
    return "No device was picked. If the chooser was empty: the Shelly must be powered, within ~5 m, and have Bluetooth enabled in the Shelly app (Settings → Bluetooth). Note a Shelly only advertises BLE when it is not already connected to another phone.";
  }
  if (name === "NotFoundError") {
    return "No Shelly found over Bluetooth. Enable Bluetooth on the Shelly (Shelly app → Settings → Bluetooth), stand within ~5 m, and make sure no other phone is connected to it.";
  }
  if (name === "SecurityError") {
    return "Bluetooth is blocked here. Open SquashHub in its own browser tab (not inside the preview frame) over HTTPS, or use the installed app.";
  }
  if (name === "NotAllowedError") {
    return "Bluetooth permission was denied for this site. Allow Bluetooth in the browser/OS settings and try again.";
  }
  return msg || "Bluetooth pulse failed";
}

/**
 * The browser only opens its Bluetooth list straight after a tap. The internet
 * attempt that comes first can outlast that, so the list is refused; the
 * caller then offers a button and the fresh tap opens it.
 */
export class BleTapNeededError extends Error {
  showAll: boolean;
  retry?: () => Promise<void>;
  constructor(showAll: boolean) {
    super("The internet route failed. Tap “Use Bluetooth” to connect to the door directly.");
    this.name = "BleTapNeededError";
    this.showAll = showAll;
  }
}

export function toBleError(err: any, showAll: boolean, inIframe = isInBlockedIframe()): Error {
  if (err?.name === "SecurityError" && !inIframe) return new BleTapNeededError(showAll);
  return new Error(describeBleError(err));
}

/**
 * Best-effort direct BLE pulse.
 *
 * Throws with a friendly message if the browser doesn't support Web
 * Bluetooth or the user cancels the device chooser. Callers should catch
 * and surface a toast; the outbox entry is written separately so we still
 * record the intent even if the BLE pulse itself fails.
 */
export async function pulseShellyBle(params: BlePulseParams): Promise<void> {
  if (!isWebBluetoothAvailable()) {
    throw new Error(
      "This device can't use Bluetooth fallback (Web Bluetooth not supported). Try Chrome on Android or the SquashHub app.",
    );
  }
  if (isInBlockedIframe()) {
    throw new Error(
      "Bluetooth can't be used inside the preview frame. Open SquashHub in its own browser tab (or the installed app) and test again.",
    );
  }

  const bluetooth = (navigator as any).bluetooth as {
    requestDevice: (opts: any) => Promise<any>;
  };

  // Shelly BLE ads name themselves like "ShellyPlus1-<macTail>".
  const tail = params.mac.replace(/[^0-9a-f]/gi, "").slice(-6).toUpperCase();
  let device: any;
  const showAll = () => bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [SHELLY_RPC_SERVICE],
  });
  try {
    device = params.showAllDevices
      ? await showAll()
      : await bluetooth.requestDevice({
          // Name first; a relay that advertises without a name is still
          // recognised by Shelly's (Allterco) Bluetooth company number.
          filters: [
            { namePrefix: "Shelly" },
            { namePrefix: "shelly" },
            { manufacturerData: [{ companyIdentifier: SHELLY_COMPANY_ID }] },
          ],
          optionalServices: [SHELLY_RPC_SERVICE],
        });
  } catch (err: any) {
    if (err?.name === "NotFoundError" && !params.showAllDevices) {
      // Chooser was empty or cancelled — retry showing every nearby device so
      // the admin can pick a Shelly that advertises under a custom name.
      try {
        device = await showAll();
      } catch (err2: any) {
        throw toBleError(err2, true);
      }
    } else {
      throw toBleError(err, !!params.showAllDevices);
    }
  }

  // Best-effort name check — user may pick another Shelly by mistake.
  if (tail && device.name && !device.name.toUpperCase().includes(tail)) {
    // Not a hard failure — some Gen3 devices don't include the tail in name.
    console.warn(`[shelly-ble] connected device ${device.name} does not match tail ${tail}`);
  }

  const rpc: ShellyRpcRequest = {
    id: 1,
    src: "squashhub",
    method: "Switch.Set",
    params: {
      id: params.channel ?? 0,
      on: (params.turn ?? "on") === "on",
      // pulseMs 0 = stay switched (lights on/off); otherwise auto-release.
      ...(params.pulseMs === 0 ? {} : { toggle_after: Math.max(1, Math.round((params.pulseMs ?? 3000) / 1000)) }),
    },
  };

  // A phone often refuses the first write on a fresh connection. While no
  // byte of the command has left the phone the relay cannot have acted, so the
  // session is reopened and tried again. Once a command byte is sent, a
  // failure is final: the command is never replayed.
  for (let attempt = 1; ; attempt += 1) {
    let commandStarted = false;
    const server: any = await connectWithRetry(
      () => device.gatt.connect(),
      () => device.gatt.disconnect(),
    );
    try {
      const { dataChar, txCtl, rxCtl } = await withBleTimeout(async () => {
        const service = await server.getPrimaryService(SHELLY_RPC_SERVICE);
        return {
          dataChar: await service.getCharacteristic(SHELLY_RPC_DATA),
          txCtl: await service.getCharacteristic(SHELLY_RPC_TXCTL),
          rxCtl: await service.getCharacteristic(SHELLY_RPC_RXCTL),
        };
      }, BLE_CONNECT_TIMEOUT_MS, "reading the Shelly's Bluetooth services");
      await delay(BLE_POST_CONNECT_SETTLE_MS);

      const exchange = async (encoded: Uint8Array): Promise<Uint8Array> => {
        const run = async () => {
          await withBleTimeout(
            () => writeCharacteristic(txCtl, encodeFrameLength(encoded.byteLength)),
            BLE_OP_TIMEOUT_MS,
            "sending frame length",
          );
          // Give the device a moment to latch the length register.
          await delay(BLE_SETTLE_MS);

          for (const chunk of chunkPayload(encoded)) {
            commandStarted = true;
            await withBleTimeout(
              () => writeCharacteristic(dataChar, chunk),
              BLE_OP_TIMEOUT_MS,
              "sending command",
            );
            await delay(5);
          }
          await delay(BLE_SETTLE_MS);

          const responseLength = await pollResponseLength(async () => {
            const value = await withBleTimeout<DataView>(() => rxCtl.readValue(), BLE_OP_TIMEOUT_MS, "reading reply length");
            return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
          });

          return readResponseBody(responseLength, async () => {
            const chunk = await withBleTimeout<DataView>(() => dataChar.readValue(), BLE_OP_TIMEOUT_MS, "reading reply");
            return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
          });
        };
        return withBleTimeout(run, BLE_EXCHANGE_TIMEOUT_MS, "waiting for the Shelly to answer");
      };

      await executeShellyRpc(rpc, params.password, exchange);
      return;
    } catch (err) {
      if (commandStarted || attempt >= BLE_PRE_COMMAND_ATTEMPTS) throw err;
    } finally {
      try { server.disconnect(); } catch { /* ignore */ }
    }
    await delay(BLE_RECONNECT_PAUSE_MS);
  }
}
