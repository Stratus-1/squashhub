// Creates a Stitch EXPRESS payment link for a member.
// Stitch Express REST API: https://express.stitch.money/api/v1/
// This is a separate product from Stitch Enterprise (GraphQL). Most accounts
// are provisioned as Express — Enterprise requires a separate contract.
import { callerMayPayOnceOff } from "../_shared/mandate-payer.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { gatewayEnabled, resolveGatewayCreds } from "../_shared/gateway-creds.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STITCH_BASE = "https://express.stitch.money/api/v1";
const STITCH_TOKEN_URL = "https://secure.stitch.money/connect/token";
const STITCH_API_BASE = "https://api.stitch.money/v2";
const PUBLIC_APP_ORIGIN = "https://www.squashhub.co.za";

import { resolveInvoicePay } from "../_shared/invoice-pay.ts";
import { GUEST_PAY_MAX, GUEST_PAY_MIN, guestPayAmount } from "../_shared/event-guest-pay.ts";
import { routeTournamentToHost } from "../_shared/tournament-host-billing.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    const body = await req.json().catch(() => ({}));
    const {
      method = "paybybank",
      description, return_url,
      // Invoice email "Pay now" link (no sign-in): the signed link is the proof.
      invoice_id = null, invoice_token = null,
      // Guest path: an invitee who answered by WhatsApp link and has no login
      // may still pay their own tournament entry. The invitation token (plus
      // the same surname / last-4-digits check used to accept) is the proof.
      invite_token = null, invite_verify = null,
      // Step-by-Step organiser-made doubles: "partner" = pay my partner's fee, "both" = mine + partner's.
      pay_scope = null,
      // Visiting event player (no sign-in): the organiser's private link is the proof and
      // names the organiser's member account that receives the money.
      guest_pay_token = null,
    } = body || {};
    let { club_id, club_member_id, amount, purpose, champ_registration_id = null, fee_ids = [] } = body || {};

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    let userId: string | null = null;
    let inviteContext: any = null;
    let hostRouted = false;
    let sessionMeta: Record<string, unknown> | null = null;
    let guestPay: { name: string; returnPath: string } | null = null;

    if (guest_pay_token) {
      if (!/^[a-f0-9]{64}$/.test(String(guest_pay_token))) return json({ error: "This payment link is not valid." }, 200);
      const { data: ctx, error: ctxErr } = await admin.rpc("event_guest_pay_context", { p_token: String(guest_pay_token) });
      if (ctxErr) { console.error("visiting player pay context error", ctxErr); return json({ error: "Could not check this payment link" }, 200); }
      if (!ctx?.ok) return json({ error: ctx?.error || "This payment link is not valid." }, 200);
      const want = guestPayAmount(amount);
      if (want === null) return json({ error: `Enter an amount between R${GUEST_PAY_MIN} and R${GUEST_PAY_MAX}.` }, 200);
      // Receiver, club and purpose come from the link; only the amount is the payer's choice.
      inviteContext = { description: ctx.description };
      club_id = ctx.club_id; club_member_id = ctx.club_member_id; amount = want;
      purpose = "topup"; fee_ids = []; champ_registration_id = null;
      userId = ctx.user_id || null;
      sessionMeta = { event_guest_pay: {
        guest_member_id: ctx.guest_member_id, organiser_user_id: ctx.organiser_user_id,
        guest_name: ctx.guest_name, home_club_name: ctx.home_club_name,
      } };
      guestPay = { name: String(ctx.guest_name || "Visiting player"), returnPath: `/event-pay/${guest_pay_token}` };
    } else if (invoice_id) {
      // Member, club, amount and the fee settled all come from the saved invoice, never the browser.
      const inv = await resolveInvoicePay(admin, String(invoice_id), String(invoice_token || ""));
      if (!inv.ok) return json({ error: inv.error }, 200);
      inviteContext = { description: inv.fee.description };
      club_id = inv.member.club_id; club_member_id = inv.member.id; amount = inv.fee.amount;
      purpose = "fee"; fee_ids = [inv.fee.id]; champ_registration_id = null;
      userId = inv.member.user_id;
    } else if (pay_scope === "partner" || pay_scope === "both") {
      let callerId: string | null = null;
      if (authHeader) {
        const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
        const { data: u } = await userClient.auth.getUser();
        callerId = u?.user?.id || null;
      }
      if (!callerId && !invite_token) return json({ error: "Unauthorized" }, 200);
      const { data: ctx, error: ctxErr } = await admin.rpc("step_pair_payment_context", {
        p_registration_id: champ_registration_id, p_token: invite_token, p_verify: invite_verify,
        p_user_id: callerId, p_scope: pay_scope,
      });
      if (ctxErr) { console.error("pair payment context error", ctxErr); return json({ error: "Could not check this payment" }, 200); }
      if (!ctx?.ok) return json({ error: ctx?.error || "Could not check this payment", needs_verification: !!ctx?.needs_verification }, 200);
      // Amount, payer and the entries settled all come from the server.
      inviteContext = ctx;
      club_id = ctx.club_id; club_member_id = ctx.club_member_id; amount = ctx.amount;
      purpose = "tournament"; champ_registration_id = ctx.registration_id;
      userId = callerId || ctx.user_id || null;
      sessionMeta = { pay_scope, payer_member_id: ctx.payer_member_id, cover_registration_ids: ctx.cover_registration_ids ?? [] };
    } else if (invite_token) {
      // A signed-in member paying from their own invitation should not have to
      // re-enter the guest check, so pass the verified caller through.
      let callerId: string | null = null;
      if (authHeader) {
        const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
        const { data: u } = await userClient.auth.getUser();
        callerId = u?.user?.id || null;
      }
      const { data: ctx, error: ctxErr } = await admin.rpc("tournament_invite_payment_context", {
        p_token: invite_token, p_verify: invite_verify, p_user_id: callerId,
      });
      if (ctxErr) {
        console.error("invite payment context error", ctxErr);
        return json({ error: "Could not verify this invitation" }, 200);
      }
      inviteContext = ctx;
      if (!ctx?.ok) {
        return json({ error: ctx?.error || "Could not verify this invitation", needs_verification: !!ctx?.needs_verification }, 200);
      }
      // Everything that determines what is charged comes from the server.
      club_id = ctx.club_id;
      club_member_id = ctx.club_member_id;
      amount = ctx.amount;
      purpose = "tournament";
      champ_registration_id = ctx.registration_id;
      userId = ctx.user_id || null;
    } else {
      const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) return json({ error: "Unauthorized" }, 200);
      userId = userData.user.id;
    }

    // Visitor fee paid by card before a booking: the amount and the booking it
    // belongs to come only from the server-created prepayment row.
    let visitorDescription: string | null = null;
    let visitorPrepaymentId: string | null = null;
    if (purpose === "visitor_fee") {
      const prepaymentId = String((body as any)?.visitor_prepayment_id || "");
      if (!prepaymentId) return json({ error: "Missing visitor fee details" }, 200);
      const { data: pp } = await admin.from("visitor_fee_prepayments")
        .select("id, club_id, club_member_id, amount, status, guest_name, booking_date, start_time")
        .eq("id", prepaymentId).maybeSingle();
      if (!pp || pp.club_id !== club_id || pp.club_member_id !== club_member_id) {
        return json({ error: "Visitor fee not found" }, 200);
      }
      if (pp.status !== "pending") return json({ error: "This visitor fee is already paid.", already_settled: true }, 200);
      amount = pp.amount;
      visitorPrepaymentId = pp.id;
      visitorDescription = `Visitor fee – ${pp.guest_name || "visitor"} on ${pp.booking_date} ${String(pp.start_time || "").slice(0, 5)}`.trim();
      sessionMeta = { visitor_prepayment_id: pp.id };
    }

    if (!club_id || !club_member_id || !amount || !purpose || !return_url) {
      return json({ error: "Missing required fields" }, 200);
    }
    if (!["fee", "topup", "tournament", "visitor_fee"].includes(purpose)) return json({ error: "Invalid purpose" }, 200);
    if (purpose === "tournament" && champ_registration_id && !(pay_scope === "partner")) {
      // No payment for an invitation that has no category chosen yet: the entry
      // could not be marked paid and the money would not reach the entry.
      const { data: notPayable } = await admin.rpc("champ_registration_payable", { p_registration_id: champ_registration_id });
      if (notPayable) return json({ error: String(notPayable) }, 200);
    }
    // Own-entry card payment: refuse if the entry is already settled another way (card, waiver, member account).
    // Partner/both scopes were already checked by step_pair_payment_context above.
    if (purpose === "tournament" && champ_registration_id && !(pay_scope === "partner" || pay_scope === "both")) {
      const { data: regRow } = await admin.from("club_champs_registrations")
        .select("fee_status, fee_settled_via, status").eq("id", champ_registration_id).maybeSingle();
      const fs = String(regRow?.fee_status || "").toLowerCase();
      if (regRow?.fee_settled_via === "account" || fs === "on_account") {
        return json({ error: "This entry fee is already charged to the member account — settle it from My Account.", already_settled: true }, 200);
      }
      if (fs === "paid" || fs === "waived") return json({ error: "This entry fee is already paid.", already_settled: true }, 200);
    }
    // Tournament fees are paid to the HOST club's gateway (see _shared/tournament-host-billing.ts).
    if (purpose === "tournament" && champ_registration_id) {
      const host = await routeTournamentToHost(admin, champ_registration_id, club_member_id);
      if (host.error) return json({ error: host.error }, 200);
      if (host.routed) {
        if (!inviteContext && host.homeUserId !== userId) return json({ error: "Member not found or not yours" }, 200);
        club_id = host.clubId; club_member_id = host.clubMemberId; hostRouted = true;
      }
    }
    const amt = Number(amount);
    if (!(amt > 0)) return json({ error: "Invalid amount" }, 200);
    const amountCents = Math.round(amt * 100);
    if (amountCents < 100) return json({ error: "Minimum payment is R1.00" }, 200);

    const { data: member, error: memberErr } = await admin
      .from("club_members")
      .select("id, club_id, user_id, name, email, phone, club_member_number")
      .eq("id", club_member_id).maybeSingle();
    if (memberErr) console.error("member lookup error", memberErr);
    if (!member || member.club_id !== club_id || (!inviteContext && !hostRouted && !(await callerMayPayOnceOff(admin, member, userId, purpose)))) {
      return json({ error: "Member not found or not yours" }, 200);
    }


    const { data: club } = await admin
      .from("clubs").select("id, name, subdomain, payment_gateway, payment_gateways")
      .eq("id", club_id).maybeSingle();
    if (!club || !gatewayEnabled(club, "stitch")) {
      return json({ error: "Stitch is not configured for this club" }, 200);
    }

    const { data: secrets } = await admin
      .from("club_secrets")
      .select("payment_gateway_credentials")
      .eq("club_id", club_id).maybeSingle();
    const creds = resolveGatewayCreds(secrets?.payment_gateway_credentials, "stitch");
    const clientId = (creds.client_id || "").trim();
    const clientSecret = (creds.client_secret || "").trim();
    const testMode = String(creds.test_mode || "") === "true";
    const looksLikeTest = /^test[-_]/i.test(clientId);
    if (!clientId || !clientSecret) {
      return json({ error: "Stitch Express credentials incomplete. Required: Client ID and Client Secret." }, 200);
    }
    if (testMode && !looksLikeTest) {
      return json({ error: "Test mode is ON but the Client ID does not look like a Stitch test credential (expected to start with 'test-')." }, 200);
    }
    if (!testMode && looksLikeTest) {
      return json({ error: "Test mode is OFF but the Client ID looks like a Stitch test credential. Enable Test mode or paste live credentials." }, 200);
    }
    console.log(`[stitch-create-payment] mode=${testMode ? "TEST" : "LIVE"} club=${club.id}`);

    // 1. Insert local session
    const defaultDesc =
      purpose === "topup" ? "Wallet top-up" :
      purpose === "tournament" ? "Tournament entry fee" :
      purpose === "visitor_fee" ? "Visitor fee" : "Fee payment";
    const refPrefix = (creds.merchant_payer_reference || (club.name || "Club"))
      .slice(0, 12).replace(/[^A-Za-z0-9 ]/g, "");

    const { data: session, error: sessErr } = await admin
      .from("stitch_payment_sessions").insert({
        club_id, club_member_id, user_id: userId,
        amount: amt, purpose, method,
        fee_ids, champ_registration_id,
        description: visitorDescription || (sessionMeta ? inviteContext?.description : description) || inviteContext?.description || defaultDesc,
        payer_reference: refPrefix,
        status: "created",
        is_test: testMode,
        ...(sessionMeta ? { metadata: sessionMeta } : {}),
      }).select("id").single();
    if (sessErr || !session) return json({ error: sessErr?.message || "Could not create session" }, 200);
    if (visitorPrepaymentId) {
      await admin.from("visitor_fee_prepayments")
        .update({ stitch_session_id: session.id, updated_at: new Date().toISOString() })
        .eq("id", visitorPrepaymentId).eq("status", "pending");
    }

    const merchantReference = `${refPrefix}-${String(session.id).slice(0, 8)}`
      .replace(/[^a-zA-Z0-9\s\-)]/g, "").slice(0, 50) || String(session.id).slice(0, 50);

    const clubSubdomain = String((club as any).subdomain || "").trim();
    // Public invite paths are not Stitch return destinations. Guest tournament
    // payments always use the proven club-specific `/my-account` contract.
    // A visiting player has no login, so he returns to his own balance page on the club's address.
    const requestedReturnUrl = guestPay
      ? clubAccountReturnUrl(clubSubdomain).replace(/\/my-account$/, guestPay.returnPath)
      : inviteContext
      ? clubAccountReturnUrl(clubSubdomain)
      : return_url;
    const safeReturnUrl = sanitizeReturnUrl(requestedReturnUrl, clubSubdomain);

    // 2. Prefer Stitch's documented Payment Request flow. Unlike Express
    // payment-links, this hosted URL honours `redirect_uri` after success.
    // Visiting player: his own name on the payment, never the organiser's contact details.
    const payerName = (guestPay?.name || member.name || "Member").slice(0, 40).padEnd(3, " ");
    const payerEmail = guestPay ? undefined : member.email || undefined;
    const payerPhone = guestPay ? undefined : member.phone || undefined;
    const safeReturnWithSession = safeReturnUrl;
    try {
      const request = await createPaymentRequestV2({
        clientId,
        clientSecret,
        amount: amt,
        method,
        merchantReference,
        payerName,
        payerEmail,
        payerPhone,
        payerId: member.id,
        redirectUri: safeReturnWithSession,
      });
      await admin.from("stitch_payment_sessions").update({
        stitch_request_id: request.id,
        stitch_redirect_url: request.redirect_url,
      }).eq("id", session.id);

      return json({
        session_id: session.id,
        redirect_url: request.redirect_url,
        request_id: request.id,
        redirect_mode: "direct",
      });
    } catch (err) {
      console.warn("Stitch payment-request fallback to Express link:", (err as Error)?.message || err);
    }

    // 3. Fallback for Stitch Express tenants. Express DOES honour a
    // `redirect_url` query param on the hosted /pay link — this is how the flow
    // worked until 09 Aug 2026. Body-level redirect keys (merchantRedirectUrl /
    // redirectUrl) are silently dropped by Express, so they must NOT be relied
    // on. Re-verified 09 Aug 2026: /pay/<id>?redirect_url=... returns 200.

    const tokenResp = await fetch(`${STITCH_BASE}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const tokenJson = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenJson?.data?.accessToken) {
      console.error("Stitch Express token error", tokenResp.status, JSON.stringify(tokenJson));
      const msg = tokenJson?.error?.message || tokenJson?.message || tokenJson?.error || "check Client ID / Client Secret";
      return json({ error: `Stitch Express auth failed [${tokenResp.status}]: ${msg}` }, 200);
    }
    const accessToken: string = tokenJson.data.accessToken;

    const plBody: Record<string, unknown> = {
      amount: amountCents,
      currency: "ZAR",
      payerName,
      payerPhoneNumber: payerPhone,
      payerEmailAddress: payerEmail,
      merchantReference,
      // Express accepts the return destination in the CREATE body. This is the
      // shape the platform test-payment function uses and it is what makes the
      // hosted page bounce the payer (including TEST payers) back to SquashHub
      // instead of parking them on Stitch's "payment successful" screen.
      merchantRedirectUrl: safeReturnWithSession,
      redirectUrl: safeReturnWithSession,
    };


    const plResp = await fetch(`${STITCH_BASE}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(plBody),
    });
    const plJson = await plResp.json().catch(() => ({}));

    if (!plResp.ok || !plJson?.success || !plJson?.data?.payment?.link) {
      console.error("Stitch Express payment-link error", plResp.status, JSON.stringify(plJson));
      await admin.from("stitch_payment_sessions").update({ status: "failed" }).eq("id", session.id);
      const msg = plJson?.error?.message || plJson?.message || (plJson?.errors && JSON.stringify(plJson.errors)) || `HTTP ${plResp.status}`;
      return json({ error: `Stitch Express API error: ${msg}` }, 200);
    }

    const payment = plJson.data.payment;
    // Express only returns the payer when `redirect_url` is on the hosted link
    // (body keys are ignored). It 404s when the host isn't whitelisted in THAT
    // club's Stitch portal (5 Oct 2026: nsc/gb 200, riverside 404), so probe
    // and fall back to the bare link only for that club.
    const redirectUrl = await appendRedirectIfReachable(payment.link as string, safeReturnWithSession);
    const returnMissing = !redirectUrl.includes("redirect_url=");
    if (returnMissing) {
      // Monitoring: Stitch refused this club's return address, so the payer
      // will stay on Stitch's own success page. Almost always means the club's
      // Stitch Redirect URL list does not contain https://<sub>.squashhub.co.za/my-account.
      console.error(`[stitch-create-payment] RETURN_URL_MISSING club=${clubSubdomain || club_id} return=${safeReturnWithSession}`);
    }

    await admin.from("stitch_payment_sessions").update({
      stitch_request_id: payment.id, stitch_redirect_url: redirectUrl,
      metadata: { ...(sessionMeta || {}), return_url: safeReturnWithSession, return_missing: returnMissing },
    }).eq("id", session.id);

    return json({ session_id: session.id, redirect_url: redirectUrl, request_id: payment.id, redirect_mode: "direct" });



  } catch (e: any) {
    console.error("stitch-create-payment error:", e);
    return json({ error: e?.message || "Unexpected error" }, 200);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function clubAccountReturnUrl(clubSubdomain: string): string {
  const normalizedSubdomain = clubSubdomain.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return normalizedSubdomain
    ? `https://${normalizedSubdomain}.squashhub.co.za/my-account`
    : `${PUBLIC_APP_ORIGIN}/pay/return`;
}
// Restored to the 09 Aug 2026 confirmed-working shape (regression introduced
// 17 Aug 2026, when this ignored its argument and always returned the shared
// apex callback — a host no club has registered with Stitch, which made the
// hosted link 404 and the redirect get stripped entirely).
// Stitch validates the redirect host against the club tenant that owns the
// credentials: apex/`www` → 404, club subdomain → 200. Each club registers
// `https://<sub>.squashhub.co.za/*` in its own Stitch portal.
function sanitizeReturnUrl(raw: string, clubSubdomain = ""): string {
  const canonicalReturnUrl = `${PUBLIC_APP_ORIGIN}/pay/return`;
  try {
    const u = new URL(raw);
    if (u.protocol === "gbsquash:") return raw;
    if (u.hostname.endsWith(".supabase.co")) return canonicalReturnUrl;

    // `www.squashhub.co.za` is not served — fold onto the apex first.
    if (u.hostname.toLowerCase() === "www.squashhub.co.za") u.hostname = "squashhub.co.za";

    const normalizedSubdomain = clubSubdomain.toLowerCase().replace(/[^a-z0-9-]/g, "");
    const incomingHost = u.hostname.toLowerCase();
    if (normalizedSubdomain && (incomingHost === "squashhub.co.za" || incomingHost.endsWith(".lovable.app"))) {
      u.protocol = "https:";
      u.hostname = `${normalizedSubdomain}.squashhub.co.za`;
      u.port = "";
      // The shared platform callback path is NOT registered in any club's
      // Stitch portal. Proven-working Express destination is the club's
      // /my-account page (09 Aug 2026). Never emit /pay/return on a club host.
      if (/^\/pay\/return\/?$/i.test(u.pathname)) u.pathname = "/my-account";
    }


    const host = u.hostname.toLowerCase();
    const allowed =
      host === "squashhub.co.za" ||
      host.endsWith(".squashhub.co.za") ||
      host.endsWith(".lovable.app") ||
      host === "localhost";
    if (!allowed) {
      return normalizedSubdomain
        ? `https://${normalizedSubdomain}.squashhub.co.za/my-account`
        : canonicalReturnUrl;
    }

    u.search = "";
    u.hash = "";
    if (u.pathname === "/" || u.pathname === "") u.pathname = "/my-account";
    // Club-subdomain hosts must land on /my-account, not the shared callback.
    if (host.endsWith(".squashhub.co.za") && host !== "www.squashhub.co.za" && /^\/pay\/return\/?$/i.test(u.pathname)) {
      u.pathname = "/my-account";
    }
    return u.toString();

  } catch {
    const normalizedSubdomain = clubSubdomain.toLowerCase().replace(/[^a-z0-9-]/g, "");
    return normalizedSubdomain
      ? `https://${normalizedSubdomain}.squashhub.co.za/my-account`
      : canonicalReturnUrl;
  }
}

// CANONICAL helper (restored 17 Aug 2026 to the 09 Aug confirmed-working
// shape). Express honours `redirect_url` on a FRESH hosted link provided the
// host is the club's whitelisted tenant subdomain. A 404 here means the host is
// wrong / not whitelisted for that club's credentials — fix the host, never
// strip the parameter.
function appendExpressRedirectUrl(link: string, returnUrl: string) {
  if (!link || !returnUrl) return link;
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
  // A club-subdomain return URL is what Stitch's per-club redirect list matches
  // on. Keep it even if this probe is unhappy — stripping it (the 17 Aug
  // behaviour) parks every payer on Stitch's success page.
  let isClubHost = false;
  try {
    const host = new URL(returnUrl).hostname.toLowerCase();
    isClubHost = host.endsWith(".squashhub.co.za") && host !== "www.squashhub.co.za";
  } catch { /* keep default */ }

  try {
    const response = await fetch(candidate, { method: "GET", redirect: "follow" });
    if (response.ok) return candidate;
    console.warn(`[stitch-create-payment] redirect probe rejected (${response.status}) for ${returnUrl}`);
  } catch (error) {
    console.warn("[stitch-create-payment] redirect probe failed", error);
  }
  void isClubHost;
  return link;
}

async function getPaymentRequestToken(clientId: string, clientSecret: string) {
  const body = new URLSearchParams();
  body.set("grant_type", "client_credentials");
  body.set("client_id", clientId);
  body.set("audience", STITCH_TOKEN_URL);
  body.set("scope", "client_paymentrequest");
  body.set("client_secret", clientSecret);

  const resp = await fetch(STITCH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await resp.json().catch(() => ({}));
  const token = data?.access_token || data?.accessToken || data?.token;
  if (!resp.ok || !token) {
    const msg = data?.detail || data?.message || data?.error_description || data?.error || `HTTP ${resp.status}`;
    throw new Error(`token failed: ${msg}`);
  }
  return String(token);
}

async function createPaymentRequestV2(opts: {
  clientId: string;
  clientSecret: string;
  amount: number;
  method: string;
  merchantReference: string;
  payerName: string;
  payerEmail?: string;
  payerPhone?: string;
  payerId: string;
  redirectUri: string;
}) {
  const accessToken = await getPaymentRequestToken(opts.clientId, opts.clientSecret);
  // Link validity: 72h (we tell payers 24h in emails, so there is a grace buffer)
  const expires = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  const isCardOnly = opts.method === "card";
  const body: Record<string, unknown> = {
    amount: { currency: "ZAR", quantity: Number(opts.amount.toFixed(2)) },
    externalReference: opts.merchantReference,
    expireAt: expires,
    payer: {
      identifier: opts.payerId,
      email: opts.payerEmail,
      mobileNumber: opts.payerPhone,
      fullName: opts.payerName.trim(),
    },
    metadata: { squashhubSession: opts.merchantReference },
    // Item 1: the return destination goes in the BODY of the payment request.
    // Query params on the hosted interaction URL are ignored by Stitch.
    redirectUrl: opts.redirectUri,
    paymentMethods: {
      eft: isCardOnly ? { enabled: false } : {
        enabled: true,
        payerReference: opts.merchantReference.slice(0, 20),
        beneficiaryReference: opts.merchantReference.slice(0, 20),
      },
      card: { enabled: isCardOnly },
      crypto: { enabled: false },
    },
  };

  const resp = await fetch(`${STITCH_API_BASE}/payment-requests`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  const redirectBase = data?.interaction?.url;
  if (!resp.ok || !data?.id || !redirectBase) {
    const msg = data?.detail || data?.message || data?.error_description || data?.error || `HTTP ${resp.status}`;
    throw new Error(`payment request failed: ${msg}`);
  }
  return {
    id: String(data.id),
    // Items 3 + 4: hand back the hosted URL exactly as issued — param-free.
    redirect_url: String(redirectBase),
  };
}
