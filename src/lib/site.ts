const PRODUCTION_SITE_URL = "https://www.squashhub.co.za";
const PRODUCTION_ROOT = "squashhub.co.za";

function normalizeSiteUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return PRODUCTION_SITE_URL;
  return trimmed.replace(/\/+$/, "");
}

/**
 * Marketing/public site URL — never a Lovable preview URL.
 * Always returns the production domain (or VITE_PUBLIC_SITE_URL override).
 */
export function getSiteUrl(): string {
  const fromEnv =
    (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined) ||
    (import.meta.env.VITE_SITE_URL as string | undefined);
  return normalizeSiteUrl(fromEnv || PRODUCTION_SITE_URL);
}

/**
 * Base URL used for auth/email redirects (signup confirmation, password reset,
 * OAuth callback). Prefers the current tenant origin when the user is on a
 * `*.squashhub.co.za` subdomain so confirmation links return them to their
 * club. Falls back to the production root domain — NEVER to a `*.lovable.app`
 * preview URL.
 */
export function getAuthRedirectBase(): string {
  const envOverride = (import.meta.env.VITE_PUBLIC_URL as string | undefined)
    ?.trim()
    ?.replace(/\/+$/, "");
  if (envOverride) return envOverride;

  if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return origin.replace(/\/+$/, "");
    }
    if (
      hostname === PRODUCTION_ROOT ||
      hostname.endsWith(`.${PRODUCTION_ROOT}`)
    ) {
      return origin.replace(/\/+$/, "");
    }
  }
  return PRODUCTION_SITE_URL;
}

/**
 * Builds an auth-email redirect URL that lands on the local dev origin when
 * running on localhost, or on the production root otherwise. The active tenant
 * subdomain is encoded as `?tenant=<sub>` so the bootstrap script in
 * `index.html` can re-route production auth flows back to the club they were
 * using while localhost dev stays on the local origin.
 */
export function getTenantAwareAuthRedirect(path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  let tenant: string | null = null;
  let base = PRODUCTION_SITE_URL;

  const envOverride = (import.meta.env.VITE_PUBLIC_URL as string | undefined)
    ?.trim()
    ?.replace(/\/+$/, "");
  if (envOverride) {
    base = envOverride;
  } else if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      base = origin.replace(/\/+$/, "");
    }
  }

  if (typeof window !== "undefined") {
    const { hostname } = window.location;
    if (hostname.endsWith(`.${PRODUCTION_ROOT}`) && hostname !== `www.${PRODUCTION_ROOT}`) {
      const sub = hostname.slice(0, hostname.length - PRODUCTION_ROOT.length - 1);
      if (sub && !sub.includes(".") && sub !== "www") tenant = sub;
    }
  }

  const url = new URL(`${base}${cleanPath}`);
  if (tenant) url.searchParams.set("tenant", tenant);
  return url.toString();
}

/** Hosts served by Lovable (editor preview, shared preview and published test address). */
export function isLovableHost(hostname: string): boolean {
  const host = (hostname || "").toLowerCase();
  return host.endsWith(".lovable.app") || host.endsWith(".lovableproject.com");
}

/**
 * Where Google sign-in returns to. On a Lovable preview address it comes back
 * to that same address, because a session created on the production domain is
 * not visible to the preview; everywhere else it keeps the production route.
 * Email links keep using getTenantAwareAuthRedirect unchanged.
 */
export function getGoogleSignInCallback(path: string, location?: { hostname: string; origin: string }): string {
  const loc = location ?? (typeof window !== "undefined" ? window.location : undefined);
  if (loc && isLovableHost(loc.hostname)) {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    return `${loc.origin.replace(/\/+$/, "")}${cleanPath}`;
  }
  return getTenantAwareAuthRedirect(path);
}

export function absoluteUrl(pathOrUrl: string): string {
  const value = (pathOrUrl || "").trim();
  if (!value) return getSiteUrl();
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  const base = getSiteUrl();
  const path = value.startsWith("/") ? value : `/${value}`;
  return `${base}${path}`;
}
