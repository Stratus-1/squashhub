import { z } from "zod";

// Pure rules for the existing-member registration code, shared with the tests.

const identity = {
  club_id: z.string().uuid(),
  email: z.string().trim().toLowerCase().email().max(254),
  number: z.string().trim().max(20).optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
};

export const sendSchema = z.object({
  action: z.literal("send"),
  ...identity,
  member_id: z.string().uuid().optional().nullable(),
}).refine((b) => !!(b.number || b.phone), { message: "Enter your member number or cell phone number", path: ["number"] });

export const verifySchema = z.object({
  action: z.literal("verify"),
  ...identity,
  member_id: z.string().uuid(),
  code: z.string().regex(/^[0-9]{6}$/, "Enter the 6-digit code"),
  password: z.string().min(6, "Password must be at least 6 characters").max(72),
  accept_terms: z.literal(true, { errorMap: () => ({ message: "Please accept the Terms of Use and Privacy Policy" }) }),
}).refine((b) => !!(b.number || b.phone), { message: "Enter your member number or cell phone number", path: ["number"] });

/** A uniformly random 6-digit code (leading zeros allowed). */
export function newCode(random: (max: number) => number = secureRandom): string {
  return String(random(1_000_000)).padStart(6, "0");
}

function secureRandom(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % max;
}

/** Only the last three digits of the saved number are ever shown. */
export function maskPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length < 4 ? "your saved cell number" : `••• ••• •${digits.slice(-3)}`;
}

export function codeMessage(code: string, clubName: string | null | undefined): string {
  return `${code} is your ${clubName || "club"} SquashHub registration code. It expires in 10 minutes. Never share it with anyone.`;
}

/** Outcomes of the database target check where the app falls back to the confirmation email. */
export const EMAIL_FALLBACK = new Set(["no_phone", "shared_email", "login_exists"]);
