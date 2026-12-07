import { describe, expect, it } from "vitest";
import { isUnpaidQrAttempt, paymentOutcome, shopPaymentLink } from "@/lib/shop/order-payment";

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
