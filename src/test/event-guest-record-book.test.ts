import { describe, expect, it } from "vitest";
import { guestBalanceLabel, guestBookRunning, guestBookSummary, guestPayAmount, guestPayUrl, guestPaymentMethodLabel, suggestedGuestPayAmount, type GuestBookLine } from "@/lib/events/guest-record-book";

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
  it("keeps Martin Banda's older R15.69 and newer R15.75 visitor shares together", () => {
    const lines = [line("share", 15.69, "2026-12-11"), line("share", 15.75, "2026-12-16")];
    expect(guestBookSummary(lines)).toEqual({ paid: 0, used: 31.44, balance: -31.44 });
    expect(guestBalanceLabel(guestBookSummary(lines).balance, money)).toBe("Owes R31.44");
  });
  it("shows an exactly used-up payment as settled", () => {
    expect(guestBalanceLabel(guestBookSummary([line("payment", 15.75, "2026-12-15"), line("share", 15.75, "2026-12-16")]).balance, money)).toBe("Settled");
  });
  it("accepts an online payment only between R10 and R2,000", () => {
    expect(guestPayAmount(15.75)).toBe(15.75);
    expect(guestPayAmount("100,50")).toBe(100.5);
    expect(guestPayAmount(9.99)).toBeNull();
    expect(guestPayAmount(2000.01)).toBeNull();
    expect(guestPayAmount("abc")).toBeNull();
  });
  it("offers what the player owes, but never less than the R10 minimum", () => {
    expect(suggestedGuestPayAmount(-25.85)).toBe(25.85);
    expect(suggestedGuestPayAmount(-4.5)).toBe(10);
    expect(suggestedGuestPayAmount(84.25)).toBe(10);
  });
  it("builds the private link on the club's own address and labels online payments", () => {
    expect(guestPayUrl("uit", "a".repeat(64))).toBe(`https://uit.squashhub.co.za/event-pay/${"a".repeat(64)}`);
    expect(() => guestPayUrl("uit", "short")).toThrow();
    expect(guestPaymentMethodLabel("card")).toBe("Online");
    expect(guestPaymentMethodLabel("cash")).toBe("Cash");
  });
});
