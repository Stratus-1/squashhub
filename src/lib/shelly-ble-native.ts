/**
 * Native (Capacitor / CoreBluetooth on iOS, Android BLE on Android) fallback
 * for Shelly relays. Mirrors the Web Bluetooth flow in `shelly-ble.ts` but
 * runs through `@capacitor-community/bluetooth-le` so it works on iPhone —
 * which has no Web Bluetooth support at all.
 *
 * Only invoked from `triggerShelly*` helpers when `Capacitor.isNativePlatform()`
 * is true and the primary cloud path failed.
 */

import { BleClient, numbersToDataView } from "@capacitor-community/bluetooth-le";
import type { BlePulseParams } from "./shelly-ble";
import { isRequestedShelly } from "./shelly-ble-match";
import {
  executeShellyRpc,
  SHELLY_RPC_DATA,
  SHELLY_RPC_RXCTL,
  SHELLY_RPC_SERVICE,
  SHELLY_RPC_TXCTL,
  type ShellyRpcRequest,
} from "./shelly-ble-rpc";
import {
  BLE_EXCHANGE_TIMEOUT_MS,
  BLE_OP_TIMEOUT_MS,
  BLE_POST_CONNECT_SETTLE_MS,
  BLE_PRE_COMMAND_ATTEMPTS,
  BLE_RECONNECT_PAUSE_MS,
  BLE_SETTLE_MS,
  chunkPayload,
  delay,
  encodeFrameLength,
  pollResponseLength,
  readResponseBody,
  withBleTimeout,
  BLE_CONNECT_TIMEOUT_MS,
  connectWithRetry,
} from "./shelly-ble-transport";


/** How long the app looks for the relay before giving up. */
export const BLE_SCAN_TIMEOUT_MS = 12_000;

async function findShellyNative(mac: string): Promise<{ deviceId: string; name?: string }> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      BleClient.stopLEScan().catch(() => { /* ignore */ }).finally(fn);
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error("The court's switch was not found over Bluetooth. Stand within a few metres of it with Bluetooth on and try again."))),
      BLE_SCAN_TIMEOUT_MS,
    );
    BleClient.requestLEScan({}, (result) => {
      if (isRequestedShelly({ deviceId: result.device?.deviceId, name: result.device?.name, localName: result.localName }, mac)) {
        finish(() => resolve(result.device));
      }
    }).catch((err) => finish(() => reject(err)));
  });
}

function bytesToDv(bytes: Uint8Array): DataView {
  return numbersToDataView(Array.from(bytes));
}

function dataViewToBytes(value: DataView): Uint8Array {
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

export async function pulseShellyBleNative(params: BlePulseParams): Promise<void> {
  await BleClient.initialize({ androidNeverForLocation: true });

  // No device list: the app looks for the one relay it was asked to switch and
  // connects on its own. A relay that is not seen is never replaced by another.
  const device = await findShellyNative(params.mac);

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

  // Same rule as the web route: the session is reopened only while no command
  // byte has been sent; once one is sent a failure is final, never replayed.
  for (let attempt = 1; ; attempt += 1) {
    let commandStarted = false;
    await connectWithRetry(
      () => BleClient.connect(device.deviceId, undefined, { timeout: BLE_CONNECT_TIMEOUT_MS }),
      () => BleClient.disconnect(device.deviceId),
    );
    try {
      await delay(BLE_POST_CONNECT_SETTLE_MS);
      const exchange = async (encoded: Uint8Array): Promise<Uint8Array> => {
        const run = async () => {
          await withBleTimeout(
            () => BleClient.write(
              device.deviceId,
              SHELLY_RPC_SERVICE,
              SHELLY_RPC_TXCTL,
              bytesToDv(encodeFrameLength(encoded.byteLength)),
            ),
            BLE_OP_TIMEOUT_MS,
            "sending frame length",
          );
          await delay(BLE_SETTLE_MS);

          for (const chunk of chunkPayload(encoded)) {
            commandStarted = true;
            await withBleTimeout(
              () => BleClient.writeWithoutResponse(
                device.deviceId,
                SHELLY_RPC_SERVICE,
                SHELLY_RPC_DATA,
                bytesToDv(chunk),
              ),
              BLE_OP_TIMEOUT_MS,
              "sending command",
            );
            await delay(5);
          }
          await delay(BLE_SETTLE_MS);

          const responseLength = await pollResponseLength(async () => {
            const value = await withBleTimeout(
              () => BleClient.read(device.deviceId, SHELLY_RPC_SERVICE, SHELLY_RPC_RXCTL),
              BLE_OP_TIMEOUT_MS,
              "reading reply length",
            );
            return dataViewToBytes(value);
          });

          return readResponseBody(responseLength, async () => {
            const value = await withBleTimeout(
              () => BleClient.read(device.deviceId, SHELLY_RPC_SERVICE, SHELLY_RPC_DATA),
              BLE_OP_TIMEOUT_MS,
              "reading reply",
            );
            return dataViewToBytes(value);
          });
        };
        return withBleTimeout(run, BLE_EXCHANGE_TIMEOUT_MS, "waiting for the Shelly to answer");
      };

      await executeShellyRpc(rpc, params.password, exchange);
      return;
    } catch (err) {
      if (commandStarted || attempt >= BLE_PRE_COMMAND_ATTEMPTS) throw err;
    } finally {
      try { await BleClient.disconnect(device.deviceId); } catch { /* ignore */ }
    }
    await delay(BLE_RECONNECT_PAUSE_MS);
  }
}
