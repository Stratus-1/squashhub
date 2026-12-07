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

type TabRef = { tab_id: string; token: string };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const tabKeyFor = (code: string) => `sh.scanpay.tab.${code}`;
const orderKeyFor = (code: string) => `sh.scanpay.shoporder.${code}`;

/**
 * Keep an unpaid QR order on this phone so scanning the code again reopens it with Pay now.
 * A bar tab already open on the phone is never replaced; the order waits behind it.
 */
export function rememberUnpaidOrder(store: Store, code: string, tab: TabRef) {
  if (!tab?.tab_id || !tab?.token) return;
  store.setItem(store.getItem(tabKeyFor(code)) ? orderKeyFor(code) : tabKeyFor(code), JSON.stringify(tab));
}

/** The tab to reopen on this phone: the open bar tab first, otherwise a waiting unpaid order. */
export function rememberedTab(store: Store, code: string): string | null {
  const current = store.getItem(tabKeyFor(code));
  if (current) return current;
  const waiting = store.getItem(orderKeyFor(code));
  if (!waiting) return null;
  store.setItem(tabKeyFor(code), waiting);
  store.removeItem(orderKeyFor(code));
  return waiting;
}
