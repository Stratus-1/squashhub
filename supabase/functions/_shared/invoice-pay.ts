// "Pay now" links in invoice emails (no sign-in). The signed link proves only receipt of that
// invoice: member, club, amount and the fee settled always come from the saved invoice row.
export { payNowGateway } from "./gateway-creds.ts";
import { verifyInvoicePayToken } from "./invoice-pay-token.ts";

const UUID = /^[0-9a-f-]{36}$/i;
export type InvoicePay =
  | { ok: false; status: number; title: string; error: string }
  | {
    ok: true;
    fee: { id: string; amount: number; description: string };
    member: { id: string; name: string | null; email: string | null; user_id: string | null; club_id: string };
  };

export async function resolveInvoicePay(admin: any, id: string, token: string): Promise<InvoicePay> {
  if (!UUID.test(String(id || "")) || !(await verifyInvoicePayToken(id, String(token || "")))) {
    return { ok: false, status: 400, title: "Link not valid", error: "This payment link is not valid. Please sign in to the app and pay from My Account." };
  }
  const { data: fee } = await admin
    .from("club_member_fee_payments")
    .select("id, amount, paid, fee_label, invoice_number, invoice_issued_at, club_members:club_member_id ( id, name, email, user_id, club_id )")
    .eq("id", id).maybeSingle();
  const cm: any = fee?.club_members;
  if (!fee || !cm) return { ok: false, status: 404, title: "Invoice not found", error: "We could not find this invoice." };
  if (fee.paid) return { ok: false, status: 200, title: "Already paid", error: "Thank you — this invoice has already been paid." };
  if (!fee.invoice_issued_at) return { ok: false, status: 400, title: "Not available", error: "This invoice is not open for payment yet." };
  const amount = Number(fee.amount);
  if (!(amount > 0)) return { ok: false, status: 200, title: "Nothing to pay", error: "There is no amount due on this invoice." };
  return {
    ok: true,
    fee: { id: fee.id, amount, description: `${fee.fee_label}${fee.invoice_number ? ` (${fee.invoice_number})` : ""}` },
    member: { id: cm.id, name: cm.name, email: cm.email, user_id: cm.user_id ?? null, club_id: cm.club_id },
  };
}
