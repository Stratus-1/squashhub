/** Club-scoped credentials; blank optional URL must not erase a saved server. */
export function shellyClubSettings(authKey: string, serverUrl: string) {
  return {
    shelly_auth_key: authKey.trim(),
    shelly_server_url: serverUrl.trim() || undefined,
  };
}

/** Legacy court URLs remain usable until the club explicitly saves a shared URL. */
export function sharedShellyServer(clubUrl?: string | null, legacyUrl?: string | null) {
  return clubUrl?.trim() || legacyUrl?.trim() || null;
}

/** A real Shelly Cloud key is one long token; short or spaced values are a mis-pasted password. */
export function shellyKeyProblem(authKey: string): string | null {
  const key = authKey.trim();
  if (!key) return "Paste the Shelly Cloud key.";
  if (/\s/.test(key)) return "The Shelly Cloud key must not contain spaces. Copy it again from the Shelly app.";
  if (key.length < 40) return "That looks too short for a Shelly Cloud key. Copy the long key from the Shelly app (Settings → Authorization cloud key).";
  return null;
}
