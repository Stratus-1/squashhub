import { describe, expect, it } from "vitest";
import { isAllowedWhileSuspended } from "@/lib/suspended-access";

describe("suspended member access", () => {
  it("keeps the account and paying it available", () => {
    for (const p of ["/my-account", "/my-account/", "/pay/stitch", "/pay/return", "/pay-invoice", "/share-lights/abc", "/mobile-checkout"]) {
      expect(isAllowedWhileSuspended(p)).toBe(true);
    }
  });

  it("blocks court bookings and every other club function", () => {
    for (const p of ["/", "/bookings", "/tournaments", "/events", "/feed", "/bar", "/club-admin", "/players/abc", "/payments-admin", "/my-accounting"]) {
      expect(isAllowedWhileSuspended(p)).toBe(false);
    }
  });
});
