// Creates a Stitch Express recurring authorisation for a member. Two flavours:
//
//   • mandate_type = "card_consent"  → POST /card-consents
//       Member authorises their card once; the club charges any amount
//       (up to max_amount) whenever needed via /card-consents/{id}/initiate-payment.
//       Use for VARIABLE monthly amounts (e.g. category dues + NSA levy + SSA).
//
//   • mandate_type = "subscription"  → POST /subscriptions
//       Stitch charges the same fixed amount on the chosen day every month.
//       Use for FIXED monthly amounts.
//
// Both endpoints require the `client_recurringpaymentconsentrequest` scope on the
// club's Stitch Express client.
import { activeUnderAnotherLogin, callerMayPayFor } from "../_shared/mandate-payer.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { invoiceInstalment, resolveInvoiceRecurring } from "../_shared/invoice-recurring.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STITCH_BASE = "https://express.stitch.money/api/v1";
const PUBLIC_APP_ORIGIN = "https://squashhub.co.za";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const rawBody = await req.json().catch(() => ({}));
    let body = rawBody || {};
    let userId: string;
    if (body.invoice_id) {
      // No login: the private link from the member's own invoice email. Member, club, fee
      // category and the monthly amount all come from saved records, never from the browser.
      const inv = await resolveInvoiceRecurring(admin, body);
      if (!inv.ok) return json({ error: inv.error }, inv.status);
      if (inv.gateway !== "stitch") return json({ error: "Stitch is not configured for this club" }, 400);
      const monthly = invoiceInstalment(inv, body.months);
      if (monthly === null) return json({ error: "Choose one of the periods your club allows" }, 400);
      userId = inv.member.user_id;
      body = {
        club_id: inv.club.id,
        club_member_id: inv.member.id,
        fee_category_id: inv.member.fee_category_id,
        mandate_type: "subscription",
        max_amount: monthly,
        debit_day: body.debit_day,
        return_url: inv.returnUrl,
      };
    } else {
      const userClient = createClient(SUPABASE_URL, ANON_KEY, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);
      userId = userData.user.id;
    }

    const {
      club_id,
      club_member_id,
      fee_category_id = null,
      mandate_type = "card_consent",
      max_amount,
      debit_day = 1,
      return_url,
    } = body || {};

    if (!club_id || !club_member_id || !max_amount || !return_url) {
      return json({ error: "Missing required fields" }, 400);
    }
    if (mandate_type !== "card_consent" && mandate_type !== "subscription") {
      return json({ error: "Invalid mandate_type" }, 400);
    }
    const amt = Number(max_amount);
    if (!(amt > 0)) return json({ error: "Invalid amount" }, 400);
    const amountCents = Math.round(amt * 100);
    if (amountCents < 100) return json({ error: "Minimum recurring amount is R1.00" }, 400);
    const day = Math.min(31, Math.max(1, Number(debit_day) || 1));

    const { data: member } = await admin
      .from("club_members")
      .select("id, club_id, user_id, name, club_member_number, phone, email")
      .eq("id", club_member_id)
      .maybeSingle();
    if (!member || member.club_id !== club_id || !(await callerMayPayFor(admin, member, userId))) {
      return json({ error: "Member not found or not yours" }, 403);
    }
    if (await activeUnderAnotherLogin(admin, member.id, userId)) {
      return json({ error: `${member.name} already has a monthly payment set up.` }, 409);
    }

    const { data: club } = await admin
      .from("clubs").select("id, name, subdomain, payment_gateway")
      .eq("id", club_id).maybeSingle();
    if (!club || club.payment_gateway !== "stitch") {
      return json({ error: "Stitch is not configured for this club" }, 400);
    }

    const { data: secrets } = await admin
      .from("club_secrets")
      .select("payment_gateway_credentials")
      .eq("club_id", club_id).maybeSingle();
    const creds = (secrets?.payment_gateway_credentials || {}) as Record<string, string>;
    const clientId = (creds.client_id || "").trim();
    const clientSecret = (creds.client_secret || "").trim();
    const testMode = String(creds.test_mode || "") === "true";
    const looksLikeTest = /^test[-_]/i.test(clientId);
    if (!clientId || !clientSecret) {
      return json({ error: "Stitch Express credentials incomplete. Required: Client ID and Client Secret." }, 400);
    }
    if (testMode && !looksLikeTest) {
      return json({ error: "Test mode is ON but the Client ID is not a Stitch test credential." }, 400);
    }
    if (!testMode && looksLikeTest) {
      return json({ error: "Test mode is OFF but the Client ID looks like a test credential." }, 400);
    }
    console.log(`[stitch-create-mandate] type=${mandate_type} mode=${testMode ? "TEST" : "LIVE"} club=${club.id}`);

    // 1. Token — same scope for both endpoints.
    const tokenResp = await fetch(`${STITCH_BASE}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret, scope: "client_recurringpaymentconsentrequest" }),
    });
    const tokenJson = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenJson?.data?.accessToken) {
      console.error("Stitch Express token error", tokenResp.status, tokenJson);
      const msg = tokenJson?.error?.message || tokenJson?.message || tokenJson?.error || "unknown";
      return json({
        error: `Stitch Express auth failed [${tokenResp.status}]: ${msg}. Recurring payments require the 'client_recurringpaymentconsentrequest' scope — email express-support@stitch.money to enable it on your client.`,
      }, 502);
    }
    const accessToken: string = tokenJson.data.accessToken;

    // 1b. Supersede any earlier un-authorised attempts for this member so the
    // admin list doesn't fill up with duplicate "pending" rows.
    await admin
      .from("stitch_mandates")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("club_id", club_id)
      .eq("club_member_id", club_member_id)
      .eq("status", "pending");

    // 2. Insert pending mandate.
    const { data: mandate, error: mErr } = await admin
      .from("stitch_mandates")
      .insert({
        club_id,
        club_member_id,
        user_id: userId,
        rail: "debicheck",
        mandate_type,
        max_amount_cents: amountCents,
        frequency: "monthly",
        debit_day: day,
        status: "pending",
        // Charge Stitch takes the moment the payer authorises. Subscriptions
        // now collect the member's FULL first monthly amount up front (it is
        // recorded as a real payment on their account); card consents take
        // nothing up front.
        initial_amount_cents: mandate_type === "subscription" ? amountCents : 0,
        fee_category_id,
      })
      .select()
      .single();
    if (mErr || !mandate) {
      console.error("mandate insert error", mErr);
      return json({ error: "Failed to create mandate record" }, 500);
    }

    // 3. Build merchant reference + call the right Stitch endpoint.
    const refPrefix = (creds.merchant_payer_reference || (club.name || "Club"))
      .slice(0, 12).replace(/[^A-Za-z0-9 ]/g, "");
    const merchantReference = `${refPrefix}-${mandate.id.slice(0, 8)}`
      .replace(/[^a-zA-Z0-9\s\-)]/g, "").slice(0, 50);
    const payerFullName = (member.name || "Member").slice(0, 20);
    const payerEmail = member.email || `${member.id}@noemail.local`;

    const safeReturn = sanitizeReturnUrl(return_url, String((club as any).subdomain || "").trim());
    let stitchId: string | null = null;
    let stitchUrl: string | null = null;

    // Stitch Express has used a few different names for the "send the payer
    // back here when they're done" field. If we only send `merchantRedirectUrl`
    // and their hosted flow ignores it, the payer is stranded on
    // express.stitch.money/card-consent/complete. Send every known alias, and
    // if Stitch rejects the unknown keys, retry with the canonical one only.
    const redirectAliases = {
      merchantRedirectUrl: safeReturn,
      redirectUrl: safeReturn,
      successUrl: safeReturn,
      cancelUrl: safeReturn,
    };

    const postWithRedirect = async (path: string, base: Record<string, unknown>) => {
      let resp = await fetch(`${STITCH_BASE}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...base, ...redirectAliases }),
      });
      let j = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        console.warn(`Stitch ${path} rejected redirect aliases [${resp.status}] — retrying`, JSON.stringify(j));
        resp = await fetch(`${STITCH_BASE}${path}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ...base, merchantRedirectUrl: safeReturn }),
        });
        j = await resp.json().catch(() => ({}));
      }
      return { resp, j } as { resp: Response; j: any };
    };

    if (mandate_type === "card_consent") {
      // POST /card-consents — payer authorises a card that we can later charge
      // any amount up to `amount` via /card-consents/{id}/initiate-payment.
      const { resp, j } = await postWithRedirect("/card-consents", {
        amount: amountCents, // cap
        merchantReference,
        payerFullName,
        email: payerEmail,
        payerId: member.id,
      });
      if (!resp.ok || !j?.success || !j?.data) {
        console.error("Stitch Express card-consent error", resp.status, JSON.stringify(j));
        await admin.from("stitch_mandates").update({ status: "failed" }).eq("id", mandate.id);
        const msg = j?.error?.message || j?.message || (j?.errors && JSON.stringify(j.errors)) || `HTTP ${resp.status}`;
        return json({ error: `Stitch Express card consent failed: ${msg}` }, 502);
      }
      stitchId = j.data.id || j.data.consentRequestId || null;
      stitchUrl = j.data.url || j.data.link || null;
    } else {
      // POST /subscriptions — fixed monthly amount, Stitch auto-charges.
      // Initial charge is the full first month (posted to the member's
      // account); recurring monthly amount begins on the selected byMonthDay.
      const { resp, j } = await postWithRedirect("/subscriptions", {
        amount: amountCents,
        initialAmount: amountCents, // full first monthly instalment
        merchantReference,
        startDate: new Date().toISOString(),
        payerFullName,
        email: payerEmail,
        payerId: member.id,
        recurrence: { frequency: "MONTHLY", interval: 1, byMonthDay: day },
      });
      if (!resp.ok || !j?.success || !j?.data?.url) {
        console.error("Stitch Express subscription error", resp.status, JSON.stringify(j));
        await admin.from("stitch_mandates").update({ status: "failed" }).eq("id", mandate.id);
        const msg = j?.error?.message || j?.message || (j?.errors && JSON.stringify(j.errors)) || `HTTP ${resp.status}`;
        return json({ error: `Stitch Express subscription failed: ${msg}` }, 502);
      }
      stitchId = j.data.id;
      stitchUrl = j.data.url;
    }


    if (!stitchUrl) {
      await admin.from("stitch_mandates").update({ status: "failed" }).eq("id", mandate.id);
      return json({ error: "Stitch did not return an authorisation URL" }, 502);
    }

    // Proven on the once-off flow (9 Aug 2026): Stitch Express DOES honour a
    // `redirect_url` query param on a fresh hosted link, provided the host is
    // the club's whitelisted tenant subdomain (apex/`www` → 404 after paying).
    // Body-level redirect keys are silently dropped, so append it here too.
    // Recurring (subscribe/consent) hosted links 404 when any query param is
    // appended (verified 5 Oct 2026). Use the link exactly as Stitch returned it;
    // the return URL is passed in the create body.
    // Probe instead: keep `redirect_url` when Stitch serves the page (nsc 200),
    // fall back to the bare link where that club hasn't whitelisted the host.
    const authUrl = await appendRedirectIfReachable(stitchUrl, safeReturn);
    if (!authUrl.includes("redirect_url=")) {
      console.error(`[stitch-create-mandate] RETURN_URL_MISSING club=${club_id} return=${safeReturn}`);
    }



    await admin
      .from("stitch_mandates")
      .update({ stitch_mandate_id: stitchId, auth_url: authUrl })
      .eq("id", mandate.id);

    return json({ mandate_id: mandate.id, auth_url: authUrl, stitch_id: stitchId, mandate_type });
  } catch (e) {
    console.error("stitch-create-mandate fatal", e);
    return json({ error: (e as Error).message || "Unexpected error" }, 500);
  }
});

function appendExpressRedirectUrl(link: string, returnUrl: string) {
  try {
    const url = new URL(link);
    url.searchParams.set("redirect_url", returnUrl);
    return url.toString();
  } catch {
    const sep = link.includes("?") ? "&" : "?";
    return `${link}${sep}redirect_url=${encodeURIComponent(returnUrl)}`;
  }
}

async function appendRedirectIfReachable(link: string, returnUrl: string) {
  const candidate = appendExpressRedirectUrl(link, returnUrl);
  try {
    const r = await fetch(candidate, { method: "GET", redirect: "follow" });
    if (r.ok) return candidate;
    console.warn(`[stitch-create-mandate] redirect probe rejected (${r.status}) for ${returnUrl}`);
  } catch (e) {
    console.warn("[stitch-create-mandate] redirect probe failed", e);
  }
  return link;
}

function sanitizeReturnUrl(raw: string, clubSubdomain = ""): string {
  const canonicalReturnUrl = `${PUBLIC_APP_ORIGIN}/pay/return`;
  try {
    const u = new URL(raw);
    if (u.protocol === "gbsquash:") return raw;
    if (u.hostname.endsWith(".supabase.co")) return canonicalReturnUrl;

    // `www.squashhub.co.za` is not served — fold onto the apex first.
    if (u.hostname.toLowerCase() === "www.squashhub.co.za") u.hostname = "squashhub.co.za";

    // Stitch Express validates the redirect host against the club tenant that
    // owns the credentials: apex → 404, tenant subdomain → 200. Restore the
    // proven tenant host when the request arrives from the apex or a preview.
    const normalizedSubdomain = clubSubdomain.toLowerCase().replace(/[^a-z0-9-]/g, "");
    const incomingHost = u.hostname.toLowerCase();
    if (normalizedSubdomain && (incomingHost === "squashhub.co.za" || incomingHost.endsWith(".lovable.app"))) {
      u.protocol = "https:";
      u.hostname = `${normalizedSubdomain}.squashhub.co.za`;
      u.port = "";
    }

    const host = u.hostname.toLowerCase();
    const allowed =
      host === "squashhub.co.za" ||
      host.endsWith(".squashhub.co.za") ||
      host.endsWith(".lovable.app") ||
      host === "localhost";
    if (!allowed) return canonicalReturnUrl;

    u.search = "";
    u.hash = "";
    if (u.pathname === "/" || u.pathname === "") u.pathname = "/my-account";
    return u.toString();
  } catch {
    return canonicalReturnUrl;
  }
}

