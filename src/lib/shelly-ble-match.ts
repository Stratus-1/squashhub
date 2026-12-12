/**
 * Decides whether a Bluetooth device seen while scanning is the one relay we
 * were asked to switch. Used by the phone apps, which connect without showing
 * a device list, so a wrong match would switch another court or the door.
 */
const hex = (v?: string | null) => String(v ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();

export type SeenBleDevice = { deviceId?: string | null; name?: string | null; localName?: string | null };

export function isRequestedShelly(seen: SeenBleDevice, mac: string): boolean {
  const wanted = hex(mac);
  if (wanted.length < 6) return false;
  // Android reports the Bluetooth address itself as the device id.
  if (wanted.length === 12 && /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(String(seen.deviceId ?? "").trim())
      && hex(seen.deviceId) === wanted) return true;
  // iPhone hides the address: Shelly names end in it ("ShellyPlus2PM-DCB4D9CEAA04").
  const tail = wanted.slice(-6);
  return [seen.name, seen.localName].some((n) => {
    const name = String(n ?? "").toUpperCase();
    if (!/SHELLY/.test(name)) return false;
    const suffix = name.split(/[-_\s]/).pop() ?? "";
    return suffix.length >= 6 && /^[0-9A-F]+$/.test(suffix) && (suffix === wanted || suffix.endsWith(tail));
  });
}
