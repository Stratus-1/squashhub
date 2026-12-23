import { describe, expect, it } from "vitest";
import { buildTabReceiptHtml, receiptPaymentLabel, type TabReceipt } from "@/lib/bar/tab-receipt";

const base: TabReceipt = {
  clubName: "St John's", tabId: "ab12cd34-0000-0000-0000-000000000000", customer: "Table 4", servedBy: "George",
  method: "cash", total: 22, tip: 2, paidAt: new Date(2026, 11, 23, 19, 5),
  lines: [{ name: "Castle Lager", quantity: 2, total: 8 }, { name: "<Wine>", quantity: 1, total: 12 }],
  money: n => `$${Number(n).toFixed(2)}`,
};

describe("counter tab invoice", () => {
  it("confirms the payment and how it was paid", () => {
    expect(receiptPaymentLabel("cash")).toEqual({ status: "PAID", how: "Cash" });
    expect(receiptPaymentLabel("terminal")).toEqual({ status: "PAID", how: "Card (card machine)" });
    expect(receiptPaymentLabel("member_account", "Piet")).toEqual({ status: "CHARGED TO ACCOUNT", how: "Member account — Piet" });
  });

  it("lists the items, tip and total in the club's currency with the paid stamp", () => {
    const html = buildTabReceiptHtml(base);
    expect(html).toContain("St John&#39;s");
    expect(html).toContain("AB12CD34");
    expect(html).toContain("Castle Lager");
    expect(html).toContain("&lt;Wine&gt;");
    expect(html).toContain("Subtotal</td><td class=\"a\">$20.00");
    expect(html).toContain("Tip</td><td class=\"a\">$2.00");
    expect(html).toContain("<b>PAID</b>Cash · $22.00");
    expect(html).not.toMatch(/R\d/);
  });

  it("leaves out the tip rows when there is no tip", () => {
    const html = buildTabReceiptHtml({ ...base, tip: 0, total: 20, method: "terminal" });
    expect(html).not.toContain("Subtotal");
    expect(html).toContain("<b>PAID</b>Card (card machine) · $20.00");
  });
});
