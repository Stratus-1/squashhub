// Signed, unguessable token for a public "pay this invoice" link.
// HMAC-SHA256 of the fee payment id, keyed with a server-only secret.
async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`invoice-pay:${msg}`));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

function secret(): string {
  const s = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!s) throw new Error("server secret missing");
  return s;
}

export function invoicePayToken(feePaymentId: string) {
  return hmacHex(secret(), feePaymentId);
}

export async function verifyInvoicePayToken(feePaymentId: string, token: string) {
  const expected = await invoicePayToken(feePaymentId);
  if (!token || token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

// Email links point at the club's own squashhub.co.za page (not the raw backend URL),
// because corporate link scanners (e.g. Mimecast) block/blank auto-redirecting backend links.
// That page shows a "Continue to secure payment" button that opens the function below.
export async function invoicePayUrl(feePaymentId: string, subdomain?: string | null) {
  const origin = subdomain ? `https://${subdomain}.squashhub.co.za` : "https://squashhub.co.za";
  return `${origin}/pay-invoice?i=${feePaymentId}&t=${await invoicePayToken(feePaymentId)}`;
}

// "Set up recurring payment" link: its own signed purpose, with an expiry inside the signature,
// so a pay-now token can never be used to start a monthly arrangement and old links stop working.
export const RECURRING_LINK_DAYS = 60;

export function invoiceRecurringToken(feePaymentId: string, expiresEpochSeconds: number) {
  return hmacHex(secret(), `recurring:${feePaymentId}:${expiresEpochSeconds}`);
}

export async function verifyInvoiceRecurringToken(feePaymentId: string, expiresEpochSeconds: number, token: string) {
  const expected = await invoiceRecurringToken(feePaymentId, expiresEpochSeconds);
  if (!token || token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

export async function invoiceRecurringUrl(feePaymentId: string, subdomain?: string | null, nowMs = Date.now()) {
  const origin = subdomain ? `https://${subdomain}.squashhub.co.za` : "https://squashhub.co.za";
  const exp = Math.floor(nowMs / 1000) + RECURRING_LINK_DAYS * 86400;
  return `${origin}/setup-recurring?i=${feePaymentId}&e=${exp}&t=${await invoiceRecurringToken(feePaymentId, exp)}`;
}
