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
