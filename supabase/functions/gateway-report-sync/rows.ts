// Keeps only the fields the Treasurer needs from a Stitch report row.
// Payer email and phone number are deliberately left behind.

export type FeeRow = { id: string; amount_cents: number; payment_id: string | null; type: string; statement_id: string | null; created_at: string };
export type PaymentRow = { id: string; payment_id: string | null; amount_cents: number; paid_at: string; reference: string | null; payer_name: string | null };

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const wholeCents = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);
const when = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

export function feeRow(raw: any): FeeRow | null {
  const id = text(raw?.id), amount = wholeCents(raw?.amount), at = when(raw?.createdAt);
  if (!id || amount === null || !at) return null;
  return { id, amount_cents: amount, payment_id: text(raw?.paymentId), type: (text(raw?.type) || "OTHER").toUpperCase(), statement_id: text(raw?.statementId), created_at: at };
}

/** Only payments Stitch marks as paid, with the moment they were paid. */
export function paymentRow(raw: any): PaymentRow | null {
  const id = text(raw?.id), amount = wholeCents(raw?.amount), at = when(raw?.paidAt);
  if (!id || amount === null || !at || !["PAID", "SETTLED"].includes(String(raw?.status || "").toUpperCase())) return null;
  return { id, payment_id: text(raw?.paymentId), amount_cents: amount, paid_at: at, reference: text(raw?.merchantReference), payer_name: text(raw?.payerName) };
}
