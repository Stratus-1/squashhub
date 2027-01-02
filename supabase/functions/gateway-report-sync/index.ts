// Reads a club's own Stitch Express report (payments, fees, balance) and stores it
// for the Treasurer. Read-only at Stitch (GET requests only) and posts nothing to
// the ledger: matching and any posting happen in the database, behind finance rights.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "https://esm.sh/zod@3.23.8";
import { resolveGatewayCreds } from "../_shared/gateway-creds.ts";
import { assertFinanceAdministrator, financialCaller } from "../_shared/chairman-finance.ts";
import { feeRow, paymentRow, type FeeRow, type PaymentRow } from "./rows.ts";

const STITCH_BASE = "https://express.stitch.money/api/v1";
const MAX_PAGES = 40;
const Body = z.object({ club_id: z.string().uuid() });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** Walks every page of a Stitch list; stops when the cursor ends, repeats or brings nothing new. */
async function readList(token: string, path: string, listKey: string, query: Record<string, string>) {
  const rows: any[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams(query);
    if (cursor) qs.set("cursor", cursor);
    const resp = await fetch(`${STITCH_BASE}${path}?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(`Stitch refused the ${listKey} report (HTTP ${resp.status})`);
    const list: any[] = Array.isArray(body?.data?.[listKey]) ? body.data[listKey] : [];
    let fresh = 0;
    for (const row of list) {
      const id = String(row?.id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id); rows.push(row); fresh++;
    }
    const next = body?.pagination?.nextCursor;
    if (!body?.pagination?.hasMore || !next || next === cursor || fresh === 0) break;
    cursor = String(next);
  }
  return rows;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
    const clubId = parsed.data.club_id;

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    let userId: string | null;
    try {
      userId = await financialCaller(req, admin);
      if (!userId) return json({ error: "Sign in to fetch the report" }, 401);
      await assertFinanceAdministrator(admin, userId, clubId);
    } catch (e) {
      return json({ error: (e as Error).message }, 403);
    }

    const { data: secrets } = await admin.from("club_secrets")
      .select("payment_gateway_credentials").eq("club_id", clubId).maybeSingle();
    const creds = resolveGatewayCreds(secrets?.payment_gateway_credentials, "stitch");
    const clientId = (creds.client_id || "").trim();
    const clientSecret = (creds.client_secret || "").trim();
    if (!clientId || !clientSecret) return json({ error: "This club has no Stitch keys saved" }, 400);

    const tokenResp = await fetch(`${STITCH_BASE}/token`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const tokenJson = await tokenResp.json().catch(() => ({}));
    const token = tokenJson?.data?.accessToken;
    if (!tokenResp.ok || !token) return json({ error: "Stitch did not accept the club's keys" }, 502);

    // First fetch looks back over a year; later ones overlap the last fetch by 45 days.
    const { data: last } = await admin.from("club_gateway_report_syncs")
      .select("last_synced_at").eq("club_id", clubId).eq("provider", "stitch").maybeSingle();
    const from = last?.last_synced_at ? new Date(last.last_synced_at).getTime() - 45 * 86400000 : Date.now() - 400 * 86400000;
    const startTime = new Date(from).toISOString();

    const [feesRaw, paymentsRaw, balanceResp] = await Promise.all([
      readList(token, "/fees", "fees", { startTime, limit: "500" }),
      readList(token, "/payments", "payments", { status: "PAID", startTime, limit: "100" }),
      fetch(`${STITCH_BASE}/balance`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    const balanceJson = await balanceResp.json().catch(() => ({}));
    const balanceCents = balanceResp.ok ? Number(balanceJson?.data?.balance) : NaN;

    const fees = feesRaw.map(feeRow).filter(Boolean) as FeeRow[];
    const payments = paymentsRaw.map(paymentRow).filter(Boolean) as PaymentRow[];

    const { data, error } = await admin.rpc("gateway_report_ingest", {
      _club_id: clubId, _provider: "stitch", _payments: payments, _fees: fees,
      _balance: Number.isFinite(balanceCents) ? balanceCents / 100 : null, _by: userId,
    });
    if (error) {
      console.error("gateway-report-sync ingest failed", error.code);
      return json({ error: "Could not save the report" }, 500);
    }
    return json({ ok: true, payments: payments.length, fees: fees.length, needs_review: data?.needs_review ?? 0 });
  } catch (e) {
    console.error("gateway-report-sync error", (e as Error).message);
    return json({ error: (e as Error).message || "Unexpected error" }, 500);
  }
});
