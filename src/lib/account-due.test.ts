import { describe, expect, it } from "vitest";
import { accountDue, shortDate } from "./account-due";

const fee = (id: string, amount: number) => ({ id, fee_label: id, amount, invoice_due_date: "2027-01-31" });

describe("what is still to pay", () => {
  it("adds up to exactly what the account says you owe", () => {
    const { lines, total } = accountDue(-780, [fee("membership", 650)]);
    expect(lines.map((l) => [l.id, l.amount])).toEqual([["membership", 650], ["rest", 130]]);
    expect(total).toBe(780);
  });
  it("takes off what was already paid in", () => {
    expect(accountDue(-600, [fee("membership", 650)])).toMatchObject({ total: 600, lines: [{ amount: 650 }, { id: "have", amount: -50 }] });
  });
  it("shows a fee that is not due yet, less the money in the account", () => {
    expect(accountDue(120, [], [fee("membership", 650)]).total).toBe(530);
  });
  it("names the invoice, with the date that is on it", () => {
    const sent = { ...fee("membership", 650), invoice_issued_at: "2026-12-29T09:00:00Z" };
    expect(accountDue(-650, [{ ...sent, invoice_number: "INV-1", invoice_renewal_date: "2027-01-01" }]).lines[0]).toMatchObject({ due: "2027-01-31", invoice: "INV-1, 1 Jan 2027" });
    expect(accountDue(-650, [sent]).lines[0].invoice).toBe("29 Dec 2026");
    expect(accountDue(-650, [fee("membership", 650)]).lines[0].invoice).toBe("");
    expect(["2027-05-01", "2027-09-30", null].map(shortDate)).toEqual(["1 May 2027", "30 Sep 2027", ""]);
  });
  it("shows nothing once the account covers it", () => {
    expect(accountDue(700, [], [fee("membership", 650)])).toEqual({ lines: [], total: 0 });
    expect(accountDue(0, [])).toEqual({ lines: [], total: 0 });
  });
  it("does not lose a cent to rounding", () => {
    expect(accountDue(-0.3, [fee("a", 0.1), fee("b", 0.2)])).toMatchObject({ total: 0.3, lines: [{ id: "a" }, { id: "b" }] });
  });
});
