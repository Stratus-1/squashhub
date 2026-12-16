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
