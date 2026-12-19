import { describe, expect, it } from "vitest";
import { CURRENCY_CODES, internationalClubSchema, internationalSignupSchema } from "../../supabase/functions/create-club/registration";
const valid = { clubName: "Example Squash Club", subdomain: "example-squash", country: "GB", currency: "GBP", userName: "Example Owner", consent: true };
describe("international club self-registration", () => {
  it.each(CURRENCY_CODES)("accepts worldwide currency %s", currency => {
    expect(internationalClubSchema.parse({ ...valid, currency }).currency).toBe(currency);
  });
  it.each(["XXX", "ZZZ", "usd", "US", "USD<script>", ""])("rejects invalid currency %s", currency => {
    expect(internationalClubSchema.safeParse({ ...valid, currency }).success).toBe(false);
  });
  it("accepts international club details", () => expect(internationalClubSchema.parse(valid).country).toBe("GB"));
  it("directs South African clubs to their existing listing", () => expect(internationalClubSchema.safeParse({ ...valid, country: "ZA" }).success).toBe(false));
  it("rejects invalid countries", () => expect(internationalClubSchema.safeParse({ ...valid, country: "XX" }).success).toBe(false));
  it("rejects unsafe club addresses", () => expect(internationalClubSchema.safeParse({ ...valid, subdomain: "//other.example" }).success).toBe(false));
  it("rejects reserved addresses", () => expect(internationalClubSchema.safeParse({ ...valid, subdomain: "admin" }).success).toBe(false));
  it("requires signup consent", () => expect(internationalSignupSchema.safeParse({ ...valid, email: "test@example.invalid", password: "Example123", consent: false }).success).toBe(false));
  it("requires a valid email", () => expect(internationalSignupSchema.safeParse({ ...valid, email: "invalid", password: "Example123", consent: true }).success).toBe(false));
  it("accepts explicit signup consent", () => expect(internationalSignupSchema.safeParse({ ...valid, email: "test@example.invalid", password: "Example123", consent: true }).success).toBe(true));
});
