import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { EMAIL_FALLBACK, codeMessage, maskPhone, newCode, sendSchema, verifySchema } from "../../supabase/functions/existing-member-code/logic";

const club = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";

describe("existing-member registration code: request rules", () => {
  it("needs an email plus a member number or cell number", () => {
    expect(sendSchema.safeParse({ action: "send", club_id: club, email: "A@Example.invalid ", phone: "082 123 4567" }).success).toBe(true);
    expect(sendSchema.safeParse({ action: "send", club_id: club, email: "a@example.invalid", number: "WSC001" }).success).toBe(true);
    expect(sendSchema.safeParse({ action: "send", club_id: club, email: "a@example.invalid" }).success).toBe(false);
    expect(sendSchema.safeParse({ action: "send", club_id: club, email: "not-an-email", phone: "0821234567" }).success).toBe(false);
    expect(sendSchema.safeParse({ action: "send", club_id: "x", email: "a@example.invalid", phone: "0821234567" }).success).toBe(false);
  });
  it("finishing needs the member, a 6-digit code, a password and accepted terms", () => {
    const ok = { action: "verify", club_id: club, email: "a@example.invalid", phone: "0821234567", member_id: member, code: "012345", password: "secret1", accept_terms: true };
    expect(verifySchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ code: "12345" }, { code: "12345a" }, { password: "12345" }, { accept_terms: false }, { member_id: undefined }, { phone: undefined }]) {
      expect(verifySchema.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
  });
  it("codes are always six digits, including leading zeros", () => {
    expect(newCode(() => 42)).toBe("000042");
    expect(newCode(() => 999999)).toBe("999999");
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[0-9]{6}$/);
  });
  it("shows only the last three digits of the saved number", () => {
    expect(maskPhone("+27 82 123 4567")).toBe("••• ••• •567");
    expect(maskPhone("+27 82 123 4567")).not.toMatch(/82|123|4567/);
    expect(maskPhone("")).toBe("your saved cell number");
  });
  it("the message carries the code, the club and the no-sharing warning", () => {
    const m = codeMessage("123456", "CSIR Squash");
    expect(m).toMatch(/^123456 is your CSIR Squash SquashHub registration code\./);
    expect(m).toMatch(/expires in 10 minutes/);
    expect(m).toMatch(/Never share it/);
  });
  it("no saved number, a shared email or an existing login fall back to the confirmation email", () => {
    expect([...EMAIL_FALLBACK].sort()).toEqual(["login_exists", "no_phone", "shared_email"]);
  });
});

describe("existing-member registration code: server and screen wiring", () => {
  const fn = readFileSync("supabase/functions/existing-member-code/index.ts", "utf8");
  const page = readFileSync("src/pages/ClubAuth.tsx", "utf8");
  it("the code is sent to the saved number only, never one the browser supplies", () => {
    expect(fn).toMatch(/const phone = String\(\(t as any\)\.phone\)/);
    expect(fn).not.toMatch(/phone: b\.phone \}/);
  });
  it("the login is created only after the database accepted the code, and removed if linking fails", () => {
    expect(fn.indexOf("existing_member_code_check")).toBeLessThan(fn.indexOf("createUser"));
    expect(fn.indexOf("createUser")).toBeLessThan(fn.indexOf("existing_member_code_finish"));
    expect(fn).toMatch(/deleteUser\(created\.user\.id\)/);
  });
  it("the new login carries no club or phone details that could link other members", () => {
    const meta = fn.slice(fn.indexOf("user_metadata"), fn.indexOf("verified_by"));
    expect(meta).not.toMatch(/club_subdomain|club_registration_type|phone/);
  });
  it("associations keep the confirmation email; clubs ask for the code first", () => {
    const h = page.slice(page.indexOf("const handleExistingMemberSignup"), page.indexOf("const requestSignupCode"));
    expect(h).toMatch(/if \(!isAssociation\) \{\s*const sent = await requestSignupCode/);
    expect(h.indexOf("verifyCaptchaToken")).toBeLessThan(h.indexOf("requestSignupCode"));
    expect(h).toMatch(/await registerExistingByEmail\(matchedNumber, phone\)/);
  });
  it("the code screen offers a new code and the email link", () => {
    expect(page).toMatch(/Send a new code/);
    expect(page).toMatch(/Email me a confirmation link instead/);
  });
});
