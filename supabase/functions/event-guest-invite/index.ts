// event-guest-invite
// Emails an event's visiting players (members of other clubs) their private Accept / Decline
// link for the next event day. Only the organiser, a club admin or an Events permission holder
// may send; the check and the list come from `event_guest_invite_status` under the caller's login.
// The visiting player's address is read server-side only and never returned.
//
// Body: { event_id: uuid, test?: boolean, resend?: boolean }
//   test   – one sample goes to the caller's own address; no link is issued and nothing is recorded.
//   resend – also email players already invited who have not replied.
// Returns: { sent, already_invited, replied, no_email, failed } counts, or { test: "sent" }.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { sendAppEmail } from "../_shared/send-app-email.ts";
import { eventInvitationUrl } from "../_shared/event-invite.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({ event_id: z.string().uuid(), test: z.boolean().optional(), resend: z.boolean().optional() });

const whenText = (date: string, time: string) =>
  `${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" })} at ${String(time).slice(0, 5)}`;

const message = (clubName: string, title: string, when: string) =>
  `${clubName} invites you to play in "${title}" on ${when}.\n\n` +
  `Please let the organiser know whether you are coming with the button below. No login is needed, and you can change your answer until the event starts.\n\n` +
  `Court light fees for the day are shared among everyone who played. The organiser settles your share and will let you know the amount.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Please log in again." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error: uErr } = await asUser.auth.getUser();
  if (uErr || !u?.user) return json({ error: "Please log in again." }, 401);

  let parsed;
  try { parsed = Body.safeParse(await req.json()); } catch { return json({ error: "Invalid request" }, 400); }
  if (!parsed.success) return json({ error: "Invalid request" }, 400);
  const b = parsed.data;

  // Authorisation and the list both come from the permission-checked database function.
  const { data: st, error: stErr } = await asUser.rpc("event_guest_invite_status", { _event_id: b.event_id });
  if (stErr || !st) return json({ error: "Only the organiser or a club admin can invite visiting players." }, 403);
  if (!st.instance_id) return json({ error: "This event has no upcoming day to invite players to." }, 409);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: club } = await admin.from("clubs").select("name,subdomain").eq("id", st.club_id).maybeSingle();
  const clubName = String(club?.name || "The club");
  const when = whenText(st.instance_date, st.start_time);

  if (b.test) {
    const to = String(u.user.email || "").trim().toLowerCase();
    if (!to) return json({ error: "Your login has no email address." }, 409);
    const sent = await sendAppEmail({
      templateName: "club-notification", recipientEmail: to, clubId: st.club_id,
      idempotencyKey: `event-guest-invite-test-${b.event_id}-${Date.now()}`,
      templateData: {
        clubName, title: `[TEST] Invitation: ${st.title}`, recipientName: "Visiting player",
        messageBody: `${message(clubName, st.title, when)}\n\n[Test copy: in the real email the button opens the player's own private Accept / Decline page.]`,
        url: `https://${club?.subdomain ? `${club.subdomain}.` : ""}squashhub.co.za/events`, ctaLabel: "Accept / Decline",
      },
    });
    return sent.ok ? json({ test: (sent as any).sent === false ? "suppressed" : "sent" }) : json({ error: "The test email could not be sent." }, 502);
  }

  const out = { sent: 0, already_invited: 0, replied: 0, no_email: 0, failed: 0 };
  for (const g of (st.guests || []) as any[]) {
    if (g.status === "confirmed" || g.status === "declined") { out.replied++; continue; }
    if (!g.has_email) { out.no_email++; continue; }
    if (g.invited_at && !b.resend) { out.already_invited++; continue; }
    try {
      const { data: inv, error } = await admin.rpc("issue_event_guest_invitation_link", { p_guest_id: g.guest_id, p_instance_id: st.instance_id });
      if (error || !inv) throw new Error("link");
      if (inv.state === "no_email") { out.no_email++; continue; }
      const sent = await sendAppEmail({
        templateName: "club-notification", recipientEmail: String(inv.email).toLowerCase(), clubId: st.club_id,
        idempotencyKey: `event-guest-invite-${g.guest_id}-${st.instance_id}-${Date.now()}`,
        templateData: {
          clubName, title: `Invitation: ${st.title}`, recipientName: inv.name,
          messageBody: message(clubName, st.title, when),
          url: eventInvitationUrl(inv.subdomain, inv.token), ctaLabel: "Accept / Decline",
        },
      });
      if (sent.ok && (sent as any).sent !== false) out.sent++; else out.failed++;
    } catch (e) {
      console.error("[event-guest-invite] send failed", { guest: g.guest_id, message: (e as Error).message });
      out.failed++;
    }
  }
  return json(out);
});
