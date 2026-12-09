// Creates a Yoco checkout for a member: fee payment or wallet top-up.
import { callerMayPayOnceOff } from "../_shared/mandate-payer.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { routeTournamentToHost } from "../_shared/tournament-host-billing.ts";
import { gatewayEnabled, resolveGatewayCreds } from "../_shared/gateway-creds.ts";
import { isYocoTestKey } from "../_shared/gateway-test-mode.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const YOCO_API = "https://payments.yoco.com/api/checkouts";
const PUBLIC_APP_ORIGIN = "https://squashhub.co.za";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    // Auth check
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json({ error: "Unauthorized" }, 401);
    }
    const userId = userData.user.id;

    const body = await req.json();
    let {
      club_id,
      club_member_id,
      amount,
      purpose,        // 'fee' | 'topup' | 'tournament'
      fee_ids = [],
      champ_registration_id = null,
      description,
      return_url,
    } = body || {};

    if (!club_id || !club_member_id || !amount || !purpose || !return_url) {
      return json({ error: "Missing required fields" }, 400);
    }
    if (!["fee", "topup", "tournament"].includes(purpose)) {
      return json({ error: "Invalid purpose" }, 400);
    }
    if (purpose === "tournament" && !champ_registration_id) {
      return json({ error: "champ_registration_id is required for tournament purpose" }, 400);
    }
    const amt = Number(amount);
    if (!(amt > 0)) return json({ error: "Invalid amount" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    if (purpose === "tournament" && champ_registration_id) {
      // No payment for an invitation that has no category chosen yet: the entry
      // could not be marked paid and the money would not reach the entry.
      const { data: notPayable } = await admin.rpc("champ_registration_payable", { p_registration_id: champ_registration_id });
      if (notPayable) return json({ error: String(notPayable) }, 400);
    }

    // Tournament fees are paid to the HOST club's gateway (see _shared/tournament-host-billing.ts).
    let hostRouted = false;
    if (purpose === "tournament" && champ_registration_id) {
      const host = await routeTournamentToHost(admin, champ_registration_id, club_member_id);
      if (host.error) return json({ error: host.error }, 400);
      if (host.routed) {
        if (host.homeUserId !== userId) return json({ error: "Member not found or not yours" }, 403);
        club_id = host.clubId; club_member_id = host.clubMemberId; hostRouted = true;
      }
    }
    const { data: member, error: memberErr } = await admin
      .from("club_members")
      .select("id, club_id, user_id")
      .eq("id", club_member_id)
      .maybeSingle();
    if (memberErr || !member || member.club_id !== club_id || (!hostRouted && !(await callerMayPayOnceOff(admin, member, userId, purpose)))) {
      return json({ error: "Member not found or not yours" }, 403);
    }

    const { data: club } = await admin
      .from("clubs")
      .select("id, name, payment_gateway, payment_gateways")
      .eq("id", club_id)
      .maybeSingle();
    if (!club || !gatewayEnabled(club, "yoco")) {
      return json({ error: "Yoco is not configured for this club" }, 400);
    }

    const { data: secrets } = await admin
      .from("club_secrets")
      .select("payment_gateway_credentials, payment_gateway_secret_key")
      .eq("club_id", club_id)
      .maybeSingle();
    const creds = resolveGatewayCreds(secrets?.payment_gateway_credentials, "yoco");
    const secretKey = creds.secret_key || (secrets as any)?.payment_gateway_secret_key;
    if (!secretKey) {
      return json({
        error: "Yoco secret key not configured. Save the club's Yoco secret key in the banking settings.",
      }, 400);
    }
    if (!secretKey.startsWith("sk_live_") && !secretKey.startsWith("sk_test_")) {
      console.error("Yoco secret key format invalid", {
        club_id,
        actual_prefix: secretKey.slice(0, 8),
      });
      return json({ error: "Yoco secret key must start with sk_live_ or sk_test_." }, 400);
    }

    const defaultDesc =
      purpose === "topup" ? "Wallet top-up" :
      purpose === "tournament" ? "Tournament entry fee" :
      "Fee payment";

    const { data: session, error: sessErr } = await admin
      .from("yoco_payment_sessions")
      .insert({
        club_id,
        club_member_id,
        user_id: userId,
        amount: amt,
        purpose,
        fee_ids,
        champ_registration_id,
        description: description || defaultDesc,
        status: "created",
        is_test: isYocoTestKey(secretKey),
      })
      .select("id")
      .single();
    if (sessErr || !session) {
      return json({ error: sessErr?.message || "Could not create session" }, 500);
    }

    // Use the return URL the client sent us as-is (it will be the tenant's
    // own origin, e.g. https://nelspruit.squashhub.co.za/...). Yoco's merchant
    // review then sees a coherent storefront → return page on the same host.
    const safeReturnUrl = sanitizeReturnUrl(return_url);
    const successUrl = appendParam(appendParam(safeReturnUrl, "yoco_session", session.id), "yoco_status", "success");
    const cancelUrl = appendParam(appendParam(safeReturnUrl, "yoco_session", session.id), "yoco_status", "cancel");
    const failureUrl = appendParam(appendParam(safeReturnUrl, "yoco_session", session.id), "yoco_status", "failure");

    // Call Yoco
    const yocoResp = await fetch(YOCO_API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: Math.round(amt * 100), // ZAR cents
        currency: "ZAR",
        successUrl,
        cancelUrl,
        failureUrl,
        metadata: {
          session_id: session.id,
          club_id,
          club_member_id,
          purpose,
        },
      }),
    });
    const yocoData = await yocoResp.json().catch(() => ({}));
    if (!yocoResp.ok) {
      await admin
        .from("yoco_payment_sessions")
        .update({ status: "failed" })
        .eq("id", session.id);
      return json(
        { error: `Yoco error [${yocoResp.status}]: ${yocoData?.errorMessage || yocoData?.description || JSON.stringify(yocoData)}` },
        502,
      );
    }

    await admin
      .from("yoco_payment_sessions")
      .update({
        yoco_checkout_id: yocoData.id || yocoData.checkoutId || yocoData.checkout_id || null,
        yoco_redirect_url: yocoData.redirectUrl,
      })
      .eq("id", session.id);

    const checkoutId = yocoData.id || yocoData.checkoutId || yocoData.checkout_id;
    if (!checkoutId) {
      await admin
        .from("yoco_payment_sessions")
        .update({ status: "failed" })
        .eq("id", session.id);
      return json(
        { error: "Yoco did not return a checkout ID. Please retry after confirming the club's Yoco setup." },
        502,
      );
    }

    return json({
      session_id: session.id,
      redirect_url: yocoData.redirectUrl,
      checkout_id: checkoutId,
    });
  } catch (e: any) {
    console.error("yoco-create-checkout error:", e);
    return json({ error: e.message || "Unexpected error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function appendParam(url: string, key: string, value: string) {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

function sanitizeReturnUrl(raw: string) {
  // Accept the URL the client sent. Only rewrite supabase.co backend URLs
  // (which leak in the merchant dashboard) back to the public site.
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "gbsquash:") return raw;
    if (parsed.hostname.endsWith(".supabase.co")) {
      return `${PUBLIC_APP_ORIGIN}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.toString();
  } catch {
    const path = String(raw || "/my-account").startsWith("/") ? String(raw) : `/${String(raw || "my-account")}`;
    return `${PUBLIC_APP_ORIGIN}${path}`;
  }
}
