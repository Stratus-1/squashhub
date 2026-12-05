import { describe, expect, it } from "vitest";
import { isUnpaidQrAttempt, paymentOutcome } from "@/lib/shop/order-payment";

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
