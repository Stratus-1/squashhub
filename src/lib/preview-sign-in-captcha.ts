/** Temporary UI exception authorised by Willem while Turnstile is configured.
 * This never authenticates a user or changes server-side CAPTCHA verification.
 */
export function skipPreviewCaptcha(hostname: string, purpose: "sign-in" | "registration"): boolean {
  if (purpose !== "sign-in") return false;
  const host = hostname.toLowerCase();
  const suffix = /\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/;
  if (!suffix.test(host)) return false;
  const labels = host.replace(suffix, "").split(".");
  if (labels.length < 1 || labels.length > 2) return false;
  const first = labels[0];
  return /^(?:id-preview|preview)(?:-[a-z0-9]+)?--[a-z0-9-]+$/.test(first)
    || /^project--[a-z0-9-]+-dev$/.test(first)
    || (labels.length === 2 && /^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first));
}