/** One device the connection watcher currently reports as offline. */
export interface OfflineDevice {
  label: string;
  is_main_door: boolean;
  offline_since: string;
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", hour12: false });

/** Plain warning lines for the home page; empty when everything is connected. */
export function offlineDeviceWarnings(devices: OfflineDevice[] | null | undefined, bleFallback = false): string[] {
  return (devices ?? []).map((d) => {
    const since = `offline since ${timeOf(d.offline_since)}`;
    if (d.is_main_door) {
      return `Main door is not connected (${since}). The Open button will not reach it${bleFallback ? " over the internet — use Bluetooth at the door" : ""}.`;
    }
    if (/lights/i.test(d.label)) {
      return `${d.label} not connected (${since}). These lights will not switch on from bookings until the connection is back.`;
    }
    return `${d.label} is not connected (${since}).`;
  });
}

export const mainDoorOffline = (devices: OfflineDevice[] | null | undefined) =>
  (devices ?? []).some((d) => d.is_main_door);
