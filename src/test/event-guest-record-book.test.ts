import { describe, expect, it } from "vitest";
import { guestBalanceLabel, guestBookRunning, guestBookSummary, type GuestBookLine } from "@/lib/events/guest-record-book";

const money = (n: number) => `R${n.toFixed(2)}`;
const line = (kind: "payment" | "share", amount: number, date: string): GuestBookLine => ({ id: `${kind}-${date}-${amount}`, kind, amount, date });

describe("visiting players' record book", () => {
  it("holds a payment as credit and takes each light-fee share off it", () => {
    // Martin Rolfe: R100 paid to the organiser, R15.75 share on 16 Dec.
    const lines = [line("payment", 100, "2026-12-15"), line("share", 15.75, "2026-12-16")];
    expect(guestBookSummary(lines)).toEqual({ paid: 100, used: 15.75, balance: 84.25 });
    expect(guestBookRunning(lines).map((l) => l.balance)).toEqual([100, 84.25]);
    expect(guestBalanceLabel(84.25, money)).toBe("R84.25 in credit");
  });
  it("shows a player with shares and no payment as owing", () => {
    const s = guestBookSummary([line("share", 15.75, "2026-12-16"), line("share", 10.1, "2026-12-23")]);
    expect(s.balance).toBe(-25.85);
    expect(guestBalanceLabel(s.balance, money)).toBe("Owes R25.85");
  });
  it("shows an exactly used-up payment as settled", () => {
    expect(guestBalanceLabel(guestBookSummary([line("payment", 15.75, "2026-12-15"), line("share", 15.75, "2026-12-16")]).balance, money)).toBe("Settled");
  });
});
