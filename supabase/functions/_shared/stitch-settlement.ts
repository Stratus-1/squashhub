// Shared Stitch once-off (Express / payment-request) settlement helpers.
//
// Used by:
//  - stitch-verify-payment  (payer returns to the browser)
//  - stitch-sweep-pending-payments (cron safety net for payers who never
//    return, e.g. Capitec Pay approved inside the banking app)

import { autoSettleFeesFromTopup } from "./wallet-auto-settle.ts";

const STITCH_BASE = "https://express.stitch.money/api/v1";
const STITCH_TOKEN_URL = "https://secure.stitch.money/connect/token";
const STITCH_API_BASE = "https://api.stitch.money/v2";

export const STITCH_COMPLETED_STATES = [
  "PAID", "COMPLETED", "COMPLETE", "PAYMENTINITIATIONREQUESTCOMPLETED",
];
export const STITCH_FAILED_STATES = [
  "EXPIRED", "CANCELLED", "CANCELED", "FAILED",
  "PAYMENTINITIATIONREQUESTCANCELLED", "PAYMENTINITIATIONREQUESTEXPIRED",
];

export function isCompletedState(status: string) {
  return STITCH_COMPLETED_STATES.includes(status);
}
export function isFailedState(status: string) {
  return STITCH_FAILED_STATES.includes(status);
}

export async function finalisePayment(admin: any, session: any) {
  // Sandbox payments move no real money: never credit the member, settle
  // fees/entries or trigger GoBook top-ups. The session row (is_test) is the
  // only record, so admins can still see the test succeeded.
  if (session?.is_test) {
    console.log(`[stitch-settlement] TEST payment ${session.id} completed — nothing recorded`);
    return;
  }
  const amount = Number(session.amount);
  const description = session.description || `${session.purpose} payment (Stitch)`;
  const methodLabel = session.method === "card" ? "card" : "eft";

  if (session.purpose !== "tournament") {
    const { error } = await admin.from("member_credit_transactions").insert({
      club_id: session.club_id, club_member_id: session.club_member_id,
      amount, type: "debit", method: methodLabel,
      description: `${description} [Stitch]`,
      reference: session.stitch_request_id,
      status: "confirmed", confirmed_at: new Date().toISOString(),
    });
    if (error && (error as any).code !== "23505") console.error("credit_tx insert:", error);
  }

  // Visitor fee paid by card before booking: the money stays on the member
  // account for that visitor fee (never swept onto older fees) and the
  // prepayment is marked paid so the booking can go through.
  if (session.purpose === "visitor_fee") {
    const prepaymentId = (session as any).metadata?.visitor_prepayment_id;
    if (prepaymentId) {
      const { error: ppErr } = await admin.rpc("visitor_fee_prepayment_settle", {
        _id: prepaymentId, _session_id: session.id, _reference: session.stitch_request_id ?? null,
      });
      if (ppErr) console.error("visitor_fee_prepayment_settle failed", ppErr);
    }
  }

  // Wallet top-ups automatically settle outstanding club fees (oldest first)
  // so a member who has paid is not left showing unpaid fees / nudges.
  if (session.purpose === "topup" && session.club_member_id) {
    await autoSettleFeesFromTopup(admin, {
      clubId: session.club_id,
      clubMemberId: session.club_member_id,
      amount,
      sourceTag: "Stitch",
    });
  }

  if (session.purpose === "fee" && Array.isArray(session.fee_ids) && session.fee_ids.length) {
    const { data: fees } = await admin.from("club_member_fee_payments").select("id, amount").in("id", session.fee_ids);
    const total = (fees || []).reduce((s: number, f: any) => s + Number(f.amount), 0);
    const isPartial = amount < total - 0.001;
    if (!isPartial) {
      // The Stitch transaction above already posted Dr Bank / Cr Debtors.
      // Mark the fee as already banked so the fee-paid trigger does not post
      // a second "Fee paid" receipt.
      for (const f of fees || []) {
        await admin.from("club_member_fee_payments")
          .update({ paid: true, paid_at: new Date().toISOString(), settled_from_wallet: true }).eq("id", f.id);
      }
    } else {
      let remaining = amount;
      for (const f of fees || []) {
        const feeAmt = Number(f.amount);
        const deduction = Math.min(remaining, feeAmt);
        remaining -= deduction;
        const newAmount = feeAmt - deduction;
        if (newAmount <= 0) {
          await admin.from("club_member_fee_payments")
            .update({ paid: true, paid_at: new Date().toISOString(), amount: 0, settled_from_wallet: true }).eq("id", f.id);
        } else {
          await admin.from("club_member_fee_payments").update({ amount: newAmount }).eq("id", f.id);
        }
        if (remaining <= 0) break;
      }
    }
  }

  if (session.purpose === "tournament" && session.champ_registration_id) {
    // Step 1: make sure the entry fee is charged to the member account (Dr AR / Cr income) before the card payment settles it.
    { const { error: feeErr } = await admin.rpc("ensure_tournament_entry_fee", { p_registration_id: session.champ_registration_id }); if (feeErr) console.error("ensure_tournament_entry_fee failed", feeErr); }
    const { data: regRow } = await admin.from("club_champs_registrations")
      .select("fee_payment_id").eq("id", session.champ_registration_id).maybeSingle();
    const { error: regPaidErr } = await admin.from("club_champs_registrations").update({
      status: "paid", fee_paid_cents: Math.round(amount * 100),
      payment_ref: session.stitch_request_id, paid_at: new Date().toISOString(),
    }).eq("id", session.champ_registration_id);
    if (regPaidErr) {
      // Usually an invitation with no category chosen yet: keep the money on the
      // invitation as a paid entry fee and alert the organisers instead of losing it.
      console.error("tournament entry could not be marked paid; holding payment", regPaidErr);
      const { error: holdErr } = await admin.rpc("champ_hold_unentered_payment", {
        p_registration_id: session.champ_registration_id, p_amount: amount, p_ref: session.stitch_request_id,
      });
      if (holdErr) console.error("champ_hold_unentered_payment failed", holdErr);
    }
    if (regRow?.fee_payment_id) {
      await admin.from("club_member_fee_payments")
        .update({ paid: true, paid_at: new Date().toISOString() }).eq("id", regRow.fee_payment_id);
    }
    await admin.from("member_credit_transactions")
      .update({ status: "cancelled" })
      .eq("reference", `TOURN-REG-${session.champ_registration_id}`).eq("status", "pending");
    // Doubles: the payer covers the partner's entry too — settle the pair.
    const { error: pairErr } = await admin.rpc("champ_apply_paid_registration", {
      p_registration_id: session.champ_registration_id,
      p_payment_ref: session.stitch_request_id,
    });
    if (pairErr) console.error("champ_apply_paid_registration failed", pairErr);
    // Step-by-Step organiser-made pairs: partner/both payments name exactly which entries they settle.
    const meta = (session as any).metadata;
    if (meta?.pay_scope === "partner" || meta?.pay_scope === "both") {
      const { error: coverErr } = await admin.rpc("step_apply_partner_cover", {
        p_primary_registration_id: session.champ_registration_id,
        p_cover_ids: Array.isArray(meta.cover_registration_ids) ? meta.cover_registration_ids : [],
        p_payer_member_id: meta.payer_member_id,
        p_payment_ref: session.stitch_request_id,
      });
      if (coverErr) console.error("step_apply_partner_cover failed", coverErr);
    }
  }
}

export async function lookupStitchStatus(
  clientId: string,
  clientSecret: string,
  requestId: string,
  redirectUrl?: string | null,
): Promise<{ status: string; detectedMethod: "card" | "paybybank" | null }> {
  if (String(redirectUrl || "").includes("secure.stitch.money/connect/payment-request")) {
    try {
      const accessToken = await getPaymentRequestToken(clientId, clientSecret);
      const resp = await fetch(`${STITCH_API_BASE}/payment-requests/${encodeURIComponent(requestId)}`, {
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) return { status: String(data?.status || "pending").toUpperCase(), detectedMethod: detectMethod(data) };
      console.error("Stitch payment-request status error", resp.status, data);
      return { status: "PENDING", detectedMethod: null };
    } catch (err) {
      console.error("Stitch payment-request lookup failed", (err as Error)?.message || err);
      return { status: "PENDING", detectedMethod: null };
    }
  }

  const tokenResp = await fetch(`${STITCH_BASE}/token`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  const tokenJson = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenJson?.data?.accessToken) {
    console.error("Stitch Express token error", tokenResp.status, tokenJson);
    return { status: "PENDING", detectedMethod: null };
  }
  const accessToken: string = tokenJson.data.accessToken;

  const plResp = await fetch(`${STITCH_BASE}/payments/${encodeURIComponent(requestId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const plJson = await plResp.json().catch(() => ({}));
  if (!plResp.ok) {
    console.error("Stitch Express status error", plResp.status, plJson);
    return { status: "PENDING", detectedMethod: null };
  }
  const payment = plJson?.data?.payment || plJson?.data || {};
  return { status: String(payment.status || "PENDING").toUpperCase(), detectedMethod: detectMethod(payment) };
}

// Inspect a Stitch response payload for how the payer actually paid.
export function detectMethod(payload: unknown): "card" | "paybybank" | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates: string[] = [];
  const push = (v: unknown) => { if (typeof v === "string") candidates.push(v.toLowerCase()); };
  const p = payload as Record<string, any>;
  push(p.paymentMethod); push(p.paymentMethodType); push(p.method); push(p.type);
  if (Array.isArray(p.paymentMethods)) for (const m of p.paymentMethods) { push(m); if (m && typeof m === "object") push(m.type); }
  if (p.card || p.cardPayment) return "card";
  if (p.eft || p.payByBank || p.paybybank || p.bankPayment) return "paybybank";
  for (const c of candidates) {
    if (c.includes("card")) return "card";
    if (c.includes("eft") || c.includes("bank") || c.includes("pbb") || c.includes("paybybank")) return "paybybank";
  }
  try {
    const s = JSON.stringify(payload).toLowerCase();
    if (/\bcard\b|"card"|cardpayment|"pan"|"maskedpan"/.test(s)) return "card";
    if (/paybybank|"eft"|bankpayment|"pbb"/.test(s)) return "paybybank";
  } catch { /* ignore */ }
  return null;
}

export async function getPaymentRequestToken(clientId: string, clientSecret: string) {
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
  if (!resp.ok || !token) throw new Error(data?.detail || data?.message || data?.error || `HTTP ${resp.status}`);
  return String(token);
}
