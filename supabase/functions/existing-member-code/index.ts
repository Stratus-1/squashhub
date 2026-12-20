// existing-member-code
// An existing club member who registers with email and password proves who they are with a one-time
// code sent to the cell number THE CLUB has on file, instead of a confirmation email.
//
// Public (no login). The typed details only select the member; the code never goes to a typed number.
//   { action: "send", club_id, email, number?, phone?, member_id? }
//     -> { mode: "code", member_id, sent_to, channel } | { mode: "email" } | { mode: "no_match" | "ambiguous" | "too_many" }
//   { action: "verify", club_id, email, number?, phone?, member_id, code, password, accept_terms: true }
//     -> { mode: "created" } | { mode: "wrong", tries_left } | { mode: "expired" | "locked" | "exists" | "no_match" | "email" }
//        | { mode: "password", error }
// All rules (who may get a code, limits, tries, linking one member only) live in the service-only
// database functions existing_member_code_issue / _check / _finish.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { EMAIL_FALLBACK, codeMessage, maskPhone, newCode, sendSchema, verifySchema } from "./logic.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const URL_ = Deno.env.get("SUPABASE_URL")!;
  const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(URL_, KEY, { auth: { persistSession: false } });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }

  try {
    if (body?.action === "send") {
      const p = sendSchema.safeParse(body);
      if (!p.success) return json({ error: "Please check your details.", fields: p.error.flatten().fieldErrors }, 400);
      const b = p.data;
      const code = newCode();
      const { data: t, error } = await admin.rpc("existing_member_code_issue", {
        _club_id: b.club_id, _email: b.email, _number: b.number || null, _phone: b.phone || null,
        _member_id: b.member_id || null, _code: code,
      });
      if (error) throw new Error("issue");
      const status = String((t as any)?.status ?? "");
      if (EMAIL_FALLBACK.has(status)) return json({ mode: "email" });
      if (status !== "ok") return json({ mode: status === "ambiguous" || status === "too_many" ? status : "no_match" });

      const memberId = String((t as any).member_id);
      const phone = String((t as any).phone);
      const { data: club } = await admin.from("clubs").select("name").eq("id", b.club_id).maybeSingle();
      const message = codeMessage(code, (club as any)?.name);
      const post = async (fn: string, extra: Record<string, unknown>) => {
        const res = await fetch(`${URL_}/functions/v1/${fn}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}`, apikey: KEY },
          body: JSON.stringify({ club_id: b.club_id, recipients: [{ member_id: memberId, phone }], body: message, kind: "signup_code", system: true, ...extra }),
        });
        const out = await res.json().catch(() => ({}));
        return res.ok && (out?.sent ?? 0) >= 1;
      };
      let channel: "sms" | "whatsapp" | null = null;
      if (await post("send-sms", { critical: true })) channel = "sms";
      else if (await post("send-whatsapp", { template_key: "otp_code", template_variables: { code, minutes: "10" }, category: "utility" })) channel = "whatsapp";
      if (!channel) {
        // Nothing reached the phone: cancel the code and let the app use the confirmation email.
        await admin.from("member_signup_codes").update({ consumed_at: new Date().toISOString() }).eq("club_member_id", memberId).is("consumed_at", null);
        console.warn("existing-member-code: no channel delivered");
        return json({ mode: "email" });
      }
      return json({ mode: "code", member_id: memberId, sent_to: maskPhone(phone), channel });
    }

    if (body?.action === "verify") {
      const p = verifySchema.safeParse(body);
      if (!p.success) return json({ error: p.error.issues[0]?.message || "Please check your details.", fields: p.error.flatten().fieldErrors }, 400);
      const b = p.data;
      const { data: c, error } = await admin.rpc("existing_member_code_check", {
        _club_id: b.club_id, _email: b.email, _number: b.number || null, _phone: b.phone || null,
        _member_id: b.member_id, _code: b.code,
      });
      if (error) throw new Error("check");
      const status = String((c as any)?.status ?? "");
      if (status === "login_exists") return json({ mode: "exists" });
      if (EMAIL_FALLBACK.has(status)) return json({ mode: "email" });
      if (status === "wrong") return json({ mode: "wrong", tries_left: Number((c as any).tries_left ?? 0) });
      if (status === "expired" || status === "locked") return json({ mode: status });
      if (status !== "ok") return json({ mode: "no_match" });

      // No club or phone details in the login's data: the sign-up trigger then links by this email
      // only, which the database check guarantees is this one member.
      const now = new Date().toISOString();
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: b.email, password: b.password, email_confirm: true,
        user_metadata: { name: String((c as any).name ?? ""), terms_accepted_at: now, privacy_accepted_at: now, verified_by: "cell_code" },
      });
      if (createErr || !created?.user) {
        const msg = createErr?.message || "";
        if (/registered|exists/i.test(msg)) return json({ mode: "exists" });
        if (/password/i.test(msg)) return json({ mode: "password", error: msg });
        throw new Error("create");
      }
      const { data: linked, error: finishErr } = await admin.rpc("existing_member_code_finish", {
        _code_id: (c as any).code_id, _member_id: b.member_id, _user_id: created.user.id,
      });
      if (finishErr || linked !== true) {
        // Never leave a confirmed login that is not this member's.
        await admin.auth.admin.deleteUser(created.user.id);
        console.error("existing-member-code: link failed, login removed");
        return json({ mode: "expired" });
      }
      return json({ mode: "created" });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("existing-member-code failed", (e as Error)?.message ?? "error");
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
