// Public (no login): what the "Set up recurring payment" page may show for one invoice link.
// Returns only the member's name, the fee and the allowed monthly choices. Creating the
// arrangement itself stays in stitch-create-mandate / payfast-create-mandate.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { instalment } from "../_shared/recurring-offer.ts";
import { resolveInvoiceRecurring } from "../_shared/invoice-recurring.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const r = await resolveInvoiceRecurring(admin, body || {});
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({
      member_name: r.member.name,
      club_name: r.club.name,
      fee_label: r.fee.fee_label,
      invoice_number: r.fee.invoice_number,
      amount: r.fee.amount,
      recurring_total: r.recurringTotal,
      currency: r.club.currency_code || "ZAR",
      gateway: r.gateway,
      choices: r.months.map((m) => ({ months: m, monthly: instalment(r.recurringTotal, m) })),
    });
  } catch (e) {
    console.error("invoice-recurring error", e);
    return json({ error: "Something went wrong. Please try again in a moment." }, 500);
  }
});
