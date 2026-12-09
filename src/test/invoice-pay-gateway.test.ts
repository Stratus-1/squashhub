import { describe, expect, it } from "vitest";
import { payNowGateway } from "../../supabase/functions/_shared/gateway-creds";

// Owner rule (9 Dec 2026): Pay now uses whichever card provider the club has active.
describe("invoice Pay now provider", () => {
  it("uses Stitch when Stitch is the club's provider", () => {
    expect(payNowGateway({ payment_gateway: "stitch", payment_gateways: [] })).toBe("stitch");
  });
  it("uses PayFast when the club changes back to PayFast", () => {
    expect(payNowGateway({ payment_gateway: "payfast", payment_gateways: [] })).toBe("payfast");
  });
  it("prefers the club's main provider when both are on", () => {
    expect(payNowGateway({ payment_gateway: "stitch", payment_gateways: ["payfast"] })).toBe("stitch");
  });
  it("offers nothing when the club has no card provider", () => {
    expect(payNowGateway({ payment_gateway: null, payment_gateways: [] })).toBeNull();
    expect(payNowGateway({ payment_gateway: "yoco" })).toBeNull();
  });
});
