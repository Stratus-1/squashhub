import { describe, expect, it } from "vitest";
import { getGoogleSignInCallback, getTenantAwareAuthRedirect } from "./site";

describe("getGoogleSignInCallback", () => {
  it("returns to the same Lovable preview address", () => {
    expect(getGoogleSignInCallback("/auth/callback", {
      hostname: "preview--squashhub.lovable.app",
      origin: "https://preview--squashhub.lovable.app",
    })).toBe("https://preview--squashhub.lovable.app/auth/callback");
  });

  it("keeps the production route on club addresses", () => {
    expect(getGoogleSignInCallback("/auth/callback", {
      hostname: "riverside.squashhub.co.za",
      origin: "https://riverside.squashhub.co.za",
    })).toBe(getTenantAwareAuthRedirect("/auth/callback"));
  });

  it("does not treat look-alike hosts as Lovable addresses", () => {
    expect(getGoogleSignInCallback("/auth/callback", {
      hostname: "lovable.app.evil.example",
      origin: "https://lovable.app.evil.example",
    })).toBe(getTenantAwareAuthRedirect("/auth/callback"));
  });
});
