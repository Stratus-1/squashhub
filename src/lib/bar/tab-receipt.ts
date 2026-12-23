/**
 * Small printed invoice for a bar tab paid at the counter.
 * Display only: it restates what the counter already settled and never writes a sale or payment.
 */
export type ReceiptMethod = "cash" | "terminal" | "member_account";

export interface TabReceipt {
  clubName: string;
  tabId: string;
  customer: string;
  servedBy?: string | null;
  method: ReceiptMethod;
  memberName?: string | null;
  lines: { name: string | null; quantity: number; total: number }[];
  total: number;
  tip?: number | null;
  paidAt: Date;
  money: (n: number) => string;
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export const receiptNumber = (tabId: string) => tabId.replace(/-/g, "").slice(0, 8).toUpperCase();

/** How the tab was paid, in the words printed on the invoice. */
export function receiptPaymentLabel(method: ReceiptMethod, memberName?: string | null): { status: string; how: string } {
  if (method === "cash") return { status: "PAID", how: "Cash" };
  if (method === "terminal") return { status: "PAID", how: "Card (card machine)" };
  return { status: "CHARGED TO ACCOUNT", how: `Member account${memberName ? ` — ${memberName}` : ""}` };
}

export function buildTabReceiptHtml(r: TabReceipt): string {
  const pay = receiptPaymentLabel(r.method, r.memberName);
  const tip = Math.max(0, Number(r.tip || 0));
  const subtotal = Math.round((Number(r.total || 0) - tip) * 100) / 100;
  const when = r.paidAt.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const rows = r.lines.map(l => `<tr><td class="q">${esc(l.quantity)}</td><td>${esc(l.name ?? "Item")}</td><td class="a">${esc(r.money(l.total))}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(receiptNumber(r.tabId))}</title><style>
@page { size: 80mm auto; margin: 4mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; width: 72mm; max-width: 100%; font: 12px/1.35 "Helvetica Neue", Arial, sans-serif; color: #000; }
h1 { font-size: 16px; margin: 0; text-align: center; }
.sub { text-align: center; font-size: 11px; letter-spacing: .12em; margin: 2px 0 6px; }
.rule { border-top: 1px dashed #000; margin: 6px 0; }
.meta div { display: flex; justify-content: space-between; gap: 8px; }
table { width: 100%; border-collapse: collapse; }
td { padding: 1px 0; vertical-align: top; }
.q { width: 8mm; }
.a { text-align: right; white-space: nowrap; padding-left: 6px; }
.tot td { font-weight: 700; font-size: 14px; padding-top: 3px; }
.paid { border: 2px solid #000; border-radius: 4px; text-align: center; padding: 5px; margin-top: 8px; }
.paid b { display: block; font-size: 15px; letter-spacing: .08em; }
.thanks { text-align: center; margin-top: 8px; font-size: 11px; }
</style></head><body>
<h1>${esc(r.clubName)}</h1>
<div class="sub">INVOICE</div>
<div class="meta">
<div><span>Invoice no.</span><span>${esc(receiptNumber(r.tabId))}</span></div>
<div><span>Date</span><span>${esc(when)}</span></div>
<div><span>Customer</span><span>${esc(r.customer)}</span></div>
${r.servedBy ? `<div><span>Served by</span><span>${esc(r.servedBy)}</span></div>` : ""}
</div>
<div class="rule"></div>
<table>${rows}</table>
<div class="rule"></div>
<table>
${tip > 0 ? `<tr><td>Subtotal</td><td class="a">${esc(r.money(subtotal))}</td></tr><tr><td>Tip</td><td class="a">${esc(r.money(tip))}</td></tr>` : ""}
<tr class="tot"><td>Total</td><td class="a">${esc(r.money(r.total))}</td></tr>
</table>
<div class="paid"><b>${esc(pay.status)}</b>${esc(pay.how)} · ${esc(r.money(r.total))}</div>
<div class="thanks">Thank you!</div>
</body></html>`;
}

/** Opens the device's print dialog with the invoice only, leaving the counter screen as it is. */
export function printTabReceipt(r: TabReceipt): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.onafterprint = () => frame.remove();
    win.focus();
    win.print();
    // Browsers without afterprint still must not pile up hidden frames.
    window.setTimeout(() => frame.remove(), 60_000);
  };
  frame.srcdoc = buildTabReceiptHtml(r);
  document.body.appendChild(frame);
}
