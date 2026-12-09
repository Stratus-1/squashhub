// A recurring payment has just become active: email the member their membership invoice
// with a confirmation that the monthly payment is set up. The database has already put an
// unsent invoice on the member account (trigger `_mandate_apply_monthly_rate`), so this only sends.
// Never throws: a failed email must not undo or block the activation.
export async function notifyMandateActivated(mandateId: string): Promise<void> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key || !mandateId) return;
    const res = await fetch(`${url}/functions/v1/send-renewal-invoices`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ mandate_id: mandateId }),
      signal: AbortSignal.timeout(40000),
    });
    const text = await res.text();
    if (!res.ok) console.error("recurring setup email failed", mandateId, res.status, text.slice(0, 300));
    else console.log("recurring setup email", mandateId, text.slice(0, 200));
  } catch (e) {
    console.error("recurring setup email threw", mandateId, (e as Error).message);
  }
}
