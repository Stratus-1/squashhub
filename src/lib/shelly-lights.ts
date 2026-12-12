import { supabase } from "@/integrations/supabase/client";
import { enqueueOutbox, type AccessEventPayload } from "@/lib/outbox";
import { pulseShellyBleAuto, isBleFallbackAvailable } from "@/lib/shelly-ble-auto";
import { BleTapNeededError } from "@/lib/shelly-ble";
import { extractFunctionError } from "@/lib/shelly-errors";

export type ShellyLightsOptions = {
  clubId: string;
  bookingId: string;
  courtId: number;
  courtName?: string;
  clubMemberId?: string | null;
  /** Per-court BLE MAC (from courts.relay_ble_mac). */
  courtRelayBleMac?: string | null;
  /** Club-wide BLE fallback settings from club_secrets. */
  ble?: {
    enabled: boolean;
    password?: string | null;
    channel?: number | null;
    pulseMs?: number | null;
  } | null;
  /** Booking end: the relay's own switch-off timer over Bluetooth. */
  bookingEndsAt?: Date | null;
};

export const LIGHTS_BLE_DONE = "Lights on via Bluetooth (offline). Billing will reconcile when you're back online.";

export type ShellyLightsResult = {
  ok: boolean;
  via: "cloud" | "ble_fallback";
  message: string;
};

function isNetworkError(err: any) {
  const msg = String(err?.message || err || "");
  return (
    !navigator.onLine ||
    msg.includes("Failed to fetch") ||
    msg.includes("NetworkError") ||
    msg.includes("Load failed") ||
    msg.includes("Network request failed") ||
    msg.includes("fetch failed")
  );
}

/** The server reached Shelly Cloud but the relay itself did not answer (club Wi-Fi down). */
export async function isRelayUnreachable(err: any): Promise<boolean> {
  try {
    const ctx = err?.context;
    if (!ctx || ctx.status !== 502 || typeof ctx.clone !== "function") return false;
    const body = await ctx.clone().json();
    return body?.code === "relay_unreachable";
  } catch {
    return false;
  }
}

/** Seconds the relay should stay on over Bluetooth: to the booking end, one hour when unknown. */
export function bluetoothLightsMs(endsAt: Date | null | undefined, now = new Date()): number {
  const left = endsAt ? endsAt.getTime() - now.getTime() : NaN;
  if (!Number.isFinite(left)) return 3600_000;
  return Math.min(Math.max(left, 60_000), 4 * 3600_000);
}

/**
 * The phone apps switch booked lights on by themselves over Bluetooth only when
 * every condition holds; the web app never does, because a browser needs a tap.
 */
export function shouldAutoBluetoothLights(c: {
  nativeApp: boolean;
  lightsIntegrationEnabled: boolean;
  bleEnabled: boolean;
  lightsRequested: boolean;
  bookingHasStarted: boolean;
  hasSession: boolean;
  lightsOffline: boolean;
}): boolean {
  return c.nativeApp && c.lightsIntegrationEnabled && c.bleEnabled && c.lightsRequested
    && c.bookingHasStarted && !c.hasSession && c.lightsOffline;
}

function queueAccessEvent(
  opts: ShellyLightsOptions,
  eventType: string,
  raw: Record<string, unknown>,
) {
  return (async () => {
    const userId = (await supabase.auth.getSession()).data.session?.user?.id;
    if (!userId) return;
    const payload: AccessEventPayload = {
      event: {
        club_id: opts.clubId,
        club_member_id: opts.clubMemberId ?? null,
        door_name: `${opts.courtName || `Court ${opts.courtId}`} lights`,
        event_type: eventType,
        occurred_at: new Date().toISOString(),
        raw: { ...raw, booking_id: opts.bookingId, court_id: opts.courtId },
      },
    };
    enqueueOutbox({
      id: crypto.randomUUID(),
      kind: "access_event",
      user_id: userId,
      created_at: new Date().toISOString(),
      payload,
    });
  })();
}

/**
 * Turn on court lights via SquashHub → Shelly Cloud (primary). On network
 * failure, fall back to Web-Bluetooth pulse against the per-court Shelly relay
 * and queue an access_event so the light session is reconciled (and billed)
 * once we're back online.
 */
export async function triggerShellyLights(opts: ShellyLightsOptions): Promise<ShellyLightsResult> {
  // 1) Primary: cloud
  try {
    const { data, error } = await supabase.functions.invoke("court-lights", {
      body: { action: "turn_on", booking_id: opts.bookingId },
    });
    if (error) throw error;
    return {
      ok: true,
      via: "cloud",
      message: `Lights on! ⚡${data?.fee_charged ? ` R${Number(data.fee_charged).toFixed(2)}` : ""}`,
    };
  } catch (cloudErr: any) {
    // Bluetooth takes over in two cases: the phone has no internet, or the
    // phone is online but the relay has lost its connection.
    const phoneOffline = isNetworkError(cloudErr);
    const relayDown = !phoneOffline && await isRelayUnreachable(cloudErr);
    const cloudMessage = async () => new Error(await extractFunctionError(cloudErr, "Failed to turn on lights"));
    if (!phoneOffline && !relayDown) throw await cloudMessage();

    // 2) BLE fallback (per-court MAC + club-wide password)
    const ble = opts.ble;
    if (relayDown && (!ble?.enabled || !opts.courtRelayBleMac || !isBleFallbackAvailable())) throw await cloudMessage();
    if (!ble?.enabled || !opts.courtRelayBleMac) {
      await queueAccessEvent(opts, "shelly_lights_cloud_offline", {
        error: String(cloudErr?.message || cloudErr),
      });
      throw new Error(
        "You're offline and Bluetooth fallback isn't configured for this court. Ask your admin to add a BLE MAC in Court settings.",
      );
    }
    if (!isBleFallbackAvailable()) {
      throw new Error(
        "You're offline. This device can't use Bluetooth fallback — install the SquashHub app (iOS/Android) or open in Chrome on Android/desktop to turn lights on locally.",
      );
    }

    // One Bluetooth attempt plus its audit entry. When the browser refuses the
    // device list because the tap is too old, nothing is logged yet: the error
    // carries a `retry` that the screen runs from a fresh "Use Bluetooth" tap.
    const attempt = async (showAllDevices?: boolean): Promise<void> => {
      let bleErr: any = null;
      try {
        await pulseShellyBleAuto({
          showAllDevices,
          mac: opts.courtRelayBleMac!,
          password: ble.password ?? undefined,
          channel: ble.channel ?? 0,
          pulseMs: opts.bookingEndsAt ? bluetoothLightsMs(opts.bookingEndsAt) : (ble.pulseMs ?? 3600_000),
          turn: "on",
        });
      } catch (e) {
        if (e instanceof BleTapNeededError) {
          e.retry = () => attempt(e.showAll);
          throw e;
        }
        bleErr = e;
      }
      await queueAccessEvent(
        opts,
        bleErr ? "shelly_lights_ble_fallback_failed" : "shelly_lights_ble_fallback",
        { ble_mac: opts.courtRelayBleMac, error: bleErr ? String(bleErr?.message || bleErr) : null },
      );
      if (bleErr) throw bleErr;
      // Phone online: record the session now so the fee and end time follow the
      // normal rules. If that fails the queued entry above remains as the record.
      if (relayDown) {
        const { error } = await supabase.functions.invoke("court-lights", {
          body: { action: "turn_on", booking_id: opts.bookingId, via_bluetooth: true },
        });
        if (error) console.warn("[shelly-lights] Bluetooth switch-on was not recorded", error);
      }
    };
    await attempt();
    return {
      ok: true,
      via: "ble_fallback",
      message: relayDown ? "Lights on! ⚡" : LIGHTS_BLE_DONE,
    };
  }
}
