// junior-family-invite-send
// Sends a junior family's private link by email and WhatsApp, for the platform administrator only.
// The caller supplies the private links (only their hash is stored). A test run goes to `test_to`
// only and records nothing; a real run goes to the family once per channel (`resend` to repeat).
//
// Body: { tokens: string[], leader: { name, email, phone }, channels?: ("email"|"whatsapp")[],
//         test_to?: { email?: string, phone?: string }, resend?: boolean }
// Returns: { results: [{ family, email, whatsapp }] } — statuses only, never the links.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { sendAppEmail } from "../_shared/send-app-email.ts";
import { familyClubLink, familyEmail, familyWhatsApp } from "../_shared/junior-family-message.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Contact = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(254), phone: z.string().trim().min(9).max(30) });

const Body = z.object({
  tokens: z.array(z.string().regex(/^[0-9a-f]{48}$/)).min(1).max(30),
  leader: Contact,
  assistant: Contact.optional(),
  channels: z.array(z.enum(["email", "whatsapp"])).min(1).optional(),
  test_to: z.object({ email: z.string().trim().email().max(254).optional(), phone: z.string().trim().min(9).max(30).optional() }).optional(),
  resend: z.boolean().optional(),
  // Labelled copies of a real (non-test) email, without the family's private link.
  copy_to: z.array(z.string().trim().email().max(254)).max(3).optional(),
});

const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Please log in again." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!, serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error: uErr } = await asUser.auth.getUser();
  if (uErr || !u?.user) return json({ error: "Please log in again." }, 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: isAdmin } = await admin.rpc("is_platform_admin", { _user_id: u.user.id });
  if (isAdmin !== true) return json({ error: "Only the platform administrator can send family links." }, 403);

  let parsed;
  try { parsed = Body.safeParse(await req.json()); } catch { return json({ error: "Invalid request" }, 400); }
  if (!parsed.success) return json({ error: "Invalid request", details: parsed.error.flatten().fieldErrors }, 400);
  const b = parsed.data, test = !!b.test_to, channels = b.channels ?? ["email", "whatsapp"];

  const results: Record<string, unknown>[] = [];
  for (const token of b.tokens) {
    const { data: inv } = await admin.from("junior_family_invites")
      .select("id, org_id, parent_name, parent_phone, parent_email, expires_at, revoked_at, email_sent_at, whatsapp_sent_at")
      .eq("token_hash", await sha256(token)).maybeSingle();
    if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date()) { results.push({ family: null, error: "Link not found, revoked or expired" }); continue; }
    const [{ data: org }, { data: kids }] = await Promise.all([
      admin.from("organisations").select("name, club_id").eq("id", inv.org_id).maybeSingle(),
      admin.from("junior_family_invite_children").select("child_name, status, existing_member_id").eq("invite_id", inv.id).order("created_at"),
    ]);
    const open = (kids ?? []).filter((k) => k.status !== "registered");
    const family = inv.parent_name || (kids ?? [])[0]?.child_name || inv.id;
    if (!org || !(kids ?? []).length) { results.push({ family, error: "No players on this link" }); continue; }
    if (!open.length && !test) { results.push({ family, email: "skipped: already registered", whatsapp: "skipped: already registered" }); continue; }

    const memberIds = (kids ?? []).map((k) => k.existing_member_id).filter(Boolean);
    const { data: members } = memberIds.length
      ? await admin.from("club_members").select("id, clubs(name, subdomain)").in("id", memberIds) : { data: [] as any[] };
    const clubOf = new Map((members ?? []).map((m: any) => [m.id, m.clubs]));
    const children = (kids ?? []).map((k) => ({ name: k.child_name, clubName: clubOf.get(k.existing_member_id)?.name ?? null, clubSubdomain: clubOf.get(k.existing_member_id)?.subdomain ?? null }));
    const input = {
      orgName: org.name, parentName: inv.parent_name, parentEmail: inv.parent_email,
      children,
      // On the club's own address when the family's listed children share one club, so parents learn that address.
      link: `${familyClubLink(children).url}/junior-family/${token}`,
      validUntil: new Date(inv.expires_at).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }),
      leader: b.leader,
      assistant: b.assistant ?? null,
    };
    const out: Record<string, unknown> = { family };

    if (channels.includes("email")) {
      const to = test ? b.test_to!.email : inv.parent_email;
      if (!to) out.email = "skipped: no email address";
      else if (!test && inv.email_sent_at && !b.resend) out.email = "skipped: already sent";
      else {
        const e = familyEmail(input);
        const sent = await sendAppEmail({
          templateName: "club-notification", recipientEmail: to.toLowerCase(), clubId: null, replyTo: b.leader.email,
          idempotencyKey: `junior-family-${inv.id}-${test ? "test" : "send"}-${Date.now()}`,
          templateData: { clubName: org.name, title: (test ? "[TEST] " : "") + e.subject, recipientName: e.recipientName, messageBody: e.body, url: e.url, ctaLabel: e.ctaLabel, ctaAfterParagraph: e.ctaAfterParagraph, secondaryUrl: e.secondaryUrl, secondaryLabel: e.secondaryLabel },
        });
        out.email = sent.ok ? ((sent as any).sent === false ? "skipped: address is suppressed" : "sent") : `failed: ${(sent as any).error}`;
        if (sent.ok && (sent as any).sent !== false && !test) {
          // email_sent_to is the proof of address used by junior-family-login; parent_email can change later.
          await admin.from("junior_family_invites").update({ email_sent_at: new Date().toISOString(), email_sent_to: to.toLowerCase() }).eq("id", inv.id);
          for (const cc of b.copy_to ?? []) {
            const c = await sendAppEmail({
              templateName: "club-notification", recipientEmail: cc.toLowerCase(), clubId: null, replyTo: b.leader.email,
              idempotencyKey: `junior-family-${inv.id}-copy-${cc.toLowerCase()}-${Date.now()}`,
              templateData: { clubName: org.name, title: `[COPY] ${e.subject}`, recipientName: e.recipientName,
                messageBody: `This is a copy of the email sent to ${to.toLowerCase()}. The family's private link is left out of this copy.\n\n${e.body}`,
                url: e.secondaryUrl, ctaLabel: e.secondaryLabel },
            });
            out[`copy ${cc}`] = c.ok ? "sent" : `failed: ${(c as any).error}`;
          }
        }
      }
    }

    if (channels.includes("whatsapp")) {
      const to = test ? b.test_to!.phone : inv.parent_phone;
      if (!to) out.whatsapp = "skipped: no cell number";
      else if (!org.club_id) out.whatsapp = "skipped: association has no workspace";
      else if (!test && inv.whatsapp_sent_at && !b.resend) out.whatsapp = "skipped: already sent";
      else {
        const message = (test ? "TEST COPY. " : "") + familyWhatsApp(input);
        // `system`: sent on SquashHub's own number for the association, which has no WhatsApp plan of its own.
        const res = await fetch(`${url}/functions/v1/send-whatsapp`, {
          method: "POST", headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ club_id: org.club_id, recipients: [{ phone: to }], body: `${message} ${input.link}`, system: true,
            template_key: "club_notice", template_variables: { club: org.name, message, link: input.link }, kind: "junior_family_invite", category: "utility" }),
        });
        const r = await res.json().catch(() => ({}));
        const r0 = r?.results?.[0];
        if (res.ok && Number(r?.sent ?? 0) > 0) {
          out.whatsapp = "sent";
          // Not charged to the association (owner decision): keep the log row, clear the charge.
          if (r0?.sid) await admin.from("whatsapp_send_log").update({ billable: false, unit_cost: 0 }).eq("provider_sid", r0.sid);
          if (!test) await admin.from("junior_family_invites").update({ whatsapp_sent_at: new Date().toISOString() }).eq("id", inv.id);
        } else out.whatsapp = `failed: ${r?.error ?? r0?.error ?? `HTTP ${res.status}`}`;
      }
    }
    results.push(out);
  }
  return json({ test, results });
});
