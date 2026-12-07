/** A QR order only counts as an order once its card payment is confirmed. */
export type ShopOrderLike = { status: string; source?: string | null };

/** A QR checkout that was started but whose payment was never confirmed: not an order. */
export const isUnpaidQrAttempt = (o: ShopOrderLike) => o.source === "qr" && o.status === "awaiting_payment";

export type PaymentOutcome = "verifying" | "paid" | "failed" | "unconfirmed";

/** What the customer is told after the card page: only a confirmed payment reads as paid. */
export function paymentOutcome(verifyStatus: string | null | undefined, timedOut: boolean): PaymentOutcome {
  if (verifyStatus === "paid") return "paid";
  if (verifyStatus === "failed") return "failed";
  return timedOut ? "unconfirmed" : "verifying";
}

/** Private link that reopens one unpaid QR order on the customer's phone so it can be paid. */
export function shopPaymentLink(origin: string, link: { code: string; tab_id: string; token: string }): string {
  return `${origin.replace(/\/+$/, "")}/s/${encodeURIComponent(link.code)}?tab=${encodeURIComponent(link.tab_id)}&t=${encodeURIComponent(link.token)}`;
}
