/**
 * Visiting players' record book (organiser's private record, never a member account).
 * A payment the organiser received adds to the player's balance; each light-fee share takes from it.
 */
export interface GuestBookLine {
  id: string;
  kind: "payment" | "share";
  date: string;
  amount: number;
  label?: string | null;
  method?: string | null;
  note?: string | null;
}

export interface GuestBookSummary { paid: number; used: number; balance: number }

const cents = (n: number) => Math.round((Number(n) || 0) * 100);

export function guestBookSummary(lines: GuestBookLine[]): GuestBookSummary {
  let paid = 0;
  let used = 0;
  for (const l of lines) {
    if (l.kind === "payment") paid += cents(l.amount);
    else used += cents(l.amount);
  }
  return { paid: paid / 100, used: used / 100, balance: (paid - used) / 100 };
}

/** Lines in the saved order, each with the balance after it. */
export function guestBookRunning(lines: GuestBookLine[]): Array<GuestBookLine & { balance: number }> {
  let run = 0;
  return lines.map((l) => {
    run += l.kind === "payment" ? cents(l.amount) : -cents(l.amount);
    return { ...l, balance: run / 100 };
  });
}

export function guestBalanceLabel(balance: number, money: (n: number) => string): string {
  if (cents(balance) > 0) return `${money(balance)} in credit`;
  if (cents(balance) < 0) return `Owes ${money(Math.abs(balance))}`;
  return "Settled";
}

export const GUEST_PAYMENT_METHODS: Array<{ value: "cash" | "eft" | "other"; label: string }> = [
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT" },
  { value: "other", label: "Other" },
];

/** How a saved payment line is described; "card" is an online payment into the organiser's account. */
export function guestPaymentMethodLabel(method?: string | null): string {
  if (method === "card") return "Online";
  return GUEST_PAYMENT_METHODS.find((m) => m.value === method)?.label || "Other";
}

export { GUEST_PAY_MAX, GUEST_PAY_MIN, guestPayAmount } from "../../../supabase/functions/_shared/event-guest-pay";

/** Amount offered on the visiting player's page: what he owes, never below the minimum payment. */
export function suggestedGuestPayAmount(balance: number, min = 10): number {
  const owed = cents(balance) < 0 ? Math.abs(cents(balance)) / 100 : 0;
  return Math.max(owed, min);
}

export function guestPayUrl(subdomain: string | null | undefined, token: string): string {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid payment link");
  if (subdomain && !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(subdomain)) throw new Error("Invalid club website");
  return `https://${subdomain ? `${subdomain}.` : ""}squashhub.co.za/event-pay/${token}`;
}
