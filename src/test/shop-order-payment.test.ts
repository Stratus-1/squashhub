import { describe, expect, it } from "vitest";
import { isUnpaidQrAttempt, paymentOutcome, rememberUnpaidOrder, rememberedTab, shopPaymentLink } from "@/lib/shop/order-payment";

describe("QR orders need a confirmed payment", () => {
  it("does not count an unpaid QR checkout as an order", () => {
    expect(isUnpaidQrAttempt({ source: "qr", status: "awaiting_payment" })).toBe(true);
    expect(isUnpaidQrAttempt({ source: "qr", status: "ordered" })).toBe(false);
    expect(isUnpaidQrAttempt({ source: "member", status: "awaiting_payment" })).toBe(false);
  });

  it("confirms the order to the customer only when the payment is confirmed", () => {
    expect(paymentOutcome("paid", false)).toBe("paid");
    expect(paymentOutcome("failed", false)).toBe("failed");
    expect(paymentOutcome("pending", false)).toBe("verifying");
    expect(paymentOutcome("pending", true)).toBe("unconfirmed");
    expect(paymentOutcome(undefined, true)).toBe("unconfirmed");
  });
});

describe("payment link for an unpaid QR order", () => {
  it("opens the club's QR page on that customer's own order", () => {
    expect(shopPaymentLink("https://nsc.squashhub.co.za/", { code: "abc1", tab_id: "tab-1", token: "tok-1" }))
      .toBe("https://nsc.squashhub.co.za/s/abc1?tab=tab-1&t=tok-1");
  });
});

describe("unpaid QR order kept on the phone", () => {
  const store = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  };
  const order = { tab_id: "order-tab", token: "order-tok" };

  it("reopens the unpaid order when the code is scanned again", () => {
    const s = store();
    rememberUnpaidOrder(s, "abc1", order);
    expect(JSON.parse(rememberedTab(s, "abc1")!)).toEqual(order);
  });
  it("never replaces a bar tab already open on the phone", () => {
    const s = store();
    s.setItem("sh.scanpay.tab.abc1", JSON.stringify({ tab_id: "bar-tab", token: "bar-tok" }));
    rememberUnpaidOrder(s, "abc1", order);
    expect(JSON.parse(rememberedTab(s, "abc1")!).tab_id).toBe("bar-tab");
  });
  it("shows the waiting order once the bar tab is gone", () => {
    const s = store();
    s.setItem("sh.scanpay.tab.abc1", JSON.stringify({ tab_id: "bar-tab", token: "bar-tok" }));
    rememberUnpaidOrder(s, "abc1", order);
    s.removeItem("sh.scanpay.tab.abc1");
    expect(JSON.parse(rememberedTab(s, "abc1")!)).toEqual(order);
    expect(s.getItem("sh.scanpay.shoporder.abc1")).toBeNull();
  });
  it("keeps orders apart per QR code and remembers nothing without an order", () => {
    const s = store();
    rememberUnpaidOrder(s, "abc1", order);
    expect(rememberedTab(s, "zzz9")).toBeNull();
  });
});
