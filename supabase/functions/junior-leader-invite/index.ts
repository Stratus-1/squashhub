// junior-leader-invite
// A junior association leader adds another leader to their own junior body or
// one below it. Authority lives in DB junior_leader_add (called with the
// caller's own login). For someone without a SquashHub login yet, this sends a
// personal activation email from the SquashHub main address.
//
// Body: { org_id: uuid, email: string, name?: string, phone?: string, home_club_id?: uuid }
// Platform administrator only: `assistant` swaps in the administrator-assistant wording (they also receive the
// family invitation first, as a test), `copy_to` sends labelled copies without the personal link, and
// `whatsapp_phone` sends a short heads-up that the emails are on their way.
// Returns: { status: "added" | "already", email_sent: boolean, name, org_name, home_club } or { error }

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { sendAppEmail } from "../_shared/send-app-email.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({
  org_id: z.string().uuid(),
  email: z.string().trim().email().max(254),
  name: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  home_club_id: z.string().uuid().optional().nullable(),
  assistant: z.object({
    leader_name: z.string().trim().min(2).max(120), leader_email: z.string().trim().email().max(254),
    leader_phone: z.string().trim().min(9).max(30), children: z.string().trim().max(200).optional(),
  }).optional(),
  copy_to: z.array(z.string().trim().email().max(254)).max(3).optional(),
  whatsapp_phone: z.string().trim().min(9).max(30).optional(),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Please log in again." }, 401);

  let parsed;
  try { parsed = Body.safeParse(await req.json()); } catch { return json({ error: "Invalid request" }, 400); }
  if (!parsed.success) return json({ error: "Please check the name and email address." });
  const b = parsed.data;

  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u, error: uErr } = await asUser.auth.getUser();
  if (uErr || !u?.user) return json({ error: "Please log in again." }, 401);

  const extras = !!(b.assistant || b.copy_to?.length || b.whatsapp_phone);
  if (extras) {
    const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: isAdmin } = await svc.rpc("is_platform_admin", { _user_id: u.user.id });
    if (isAdmin !== true) return json({ error: "Only the platform administrator can use these options." }, 403);
  }

  const { data, error } = await asUser.rpc("junior_leader_add", {
    p_org: b.org_id, p_email: b.email.toLowerCase(), p_name: b.name || null, p_phone: b.phone || null,
    p_home_club_id: b.home_club_id || null,
  });
  if (error) return json({ error: error.message });
  const r = data as { status: string; member_id: string; needs_activation: boolean; org_name: string; home_club: string | null; name: string };

  let emailSent = false;
  const copies: Record<string, string> = {};
  let whatsapp: string | undefined;
  if (r.needs_activation) {
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { count } = await admin.from("member_activation_invites").select("id", { count: "exact", head: true })
      .eq("club_member_id", r.member_id).gt("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());
    if (!count) {
      const { data: token, error: tErr } = await admin.rpc("issue_member_activation_token", {
        _club_member_id: r.member_id, _campaign_id: null, _issued_by: u.user.id, _days: 14,
      });
      if (tErr || !token) {
        console.error("issue activation failed", tErr?.message);
      } else {
        const link = `https://squashhub.co.za/activate?t=${encodeURIComponent(String(token))}&next=${encodeURIComponent("/")}`;
        const first = String(r.name || "").trim().split(/\s+/)[0] || "there";
        const a = b.assistant;
        const kids = a?.children ? ` for ${a.children}` : "";
        const title = a ? `You're an administrator of ${r.org_name} on SquashHub` : `You're a leader of ${r.org_name}`;
        const messageBody = a
          ? [
            `${a.leader_name} has told us that you are helping with the administration of ${r.org_name}. From 2027 the junior tournaments will be run on SquashHub, and we have set up the following for you.`,
            `YOU ARE OUR TEST\nA second, separate email follows this one. It is the invitation every family will receive to register their children and themselves. Please complete it${kids} exactly as a parent would, and tell us about anything that is unclear or does not work, before we send it to the other families.`,
            `YOU ARE NOW AN ADMINISTRATOR OF ${r.org_name.toUpperCase()}\n1. Tap the button at the bottom of this email and choose a password. Sign in with this email address (${b.email.toLowerCase()}).\n2. After you sign in, tap the name or logo at the top to open Switch workspace and choose ${r.org_name}. Use the same menu to switch to your club and back.\n3. In ${r.org_name}, open Junior registrations. There you can create a registration link, copy it or show it as a QR code, and send it to juniors and their parents. You can also see who has registered.`,
            `You use one login everywhere: the same email address and password for your club, your children and ${r.org_name}. When the family invitation asks you to create a parent login, use this same email address and password.`,
            `The button is personal to you, works once and expires in 14 days. Please do not forward it.`,
            `Questions? Please contact ${a.leader_name}:\nEmail: ${a.leader_email}\nCell / WhatsApp: ${a.leader_phone}`,
            `For help with SquashHub itself: support@squashhub.co.za, WhatsApp 083 375 9003, or Support in the app.`,
          ].join("\n\n")
          : `You have been added as a leader of ${r.org_name} on SquashHub. ` +
            `Tap the button to choose a password and open the ${r.org_name} workspace, where you can manage clubs and junior registrations.` +
            (r.home_club ? `\n\nYou were also listed as a member of ${r.home_club}; the club will confirm this.` : "") +
            `\n\nThis link is personal to you, works once and expires in 14 days.`;
        const stamp = Date.now();
        const sent = await sendAppEmail({
          templateName: "club-notification",
          recipientEmail: b.email.toLowerCase(),
          clubId: null,
          replyTo: a?.leader_email,
          idempotencyKey: `junior-leader-${r.member_id}-${stamp}`,
          templateData: { clubName: "SquashHub", title, recipientName: first, messageBody, url: link, ctaLabel: "Activate my login" },
        });
        // Copies never carry the personal activation link.
        if (sent.ok) for (const to of b.copy_to ?? []) {
          const c = await sendAppEmail({
            templateName: "club-notification", recipientEmail: to.toLowerCase(), clubId: null, replyTo: a?.leader_email,
            idempotencyKey: `junior-leader-${r.member_id}-${stamp}-copy-${to.toLowerCase()}`,
            templateData: { clubName: "SquashHub", title: `[COPY] ${title}`, recipientName: first,
              messageBody: `This is a copy of the email sent to ${r.name} (${b.email.toLowerCase()}). Her personal activation button is left out of this copy.\n\n${messageBody}`,
              url: "https://squashhub.co.za", ctaLabel: "Open SquashHub" },
          });
          copies[to] = c.ok ? "sent" : `failed: ${(c as any).error}`;
        }
        emailSent = !!sent.ok;
        if (!sent.ok) console.error("activation email failed", (sent as any).error);
      }
    }
  }
  if (b.whatsapp_phone && emailSent) {
    const { data: org } = await createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } })
      .from("organisations").select("club_id").eq("id", b.org_id).maybeSingle();
    const first = String(r.name || "").trim().split(/\s+/)[0] || "there";
    const message = `Hi ${first}, ${b.assistant?.leader_name ?? "your association leader"} asked us to add you as an administrator of ${r.org_name} on SquashHub. ` +
      `Two emails are on their way to ${b.email.toLowerCase()}: first your administrator login, then the family registration invitation, which you receive first as a test. ` +
      `Please check your spam folder if you cannot find them. SquashHub support: 083 375 9003.`;
    // `system`: sent on SquashHub's own number; not charged to the association.
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const res = await fetch(`${url}/functions/v1/send-whatsapp`, {
      method: "POST", headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ club_id: org?.club_id, recipients: [{ phone: b.whatsapp_phone }], body: `${message} https://squashhub.co.za`, system: true,
        template_key: "club_notice", template_variables: { club: r.org_name, message, link: "https://squashhub.co.za" }, kind: "junior_leader_notice", category: "utility" }),
    });
    const w = await res.json().catch(() => ({}));
    const w0 = w?.results?.[0];
    if (res.ok && Number(w?.sent ?? 0) > 0) {
      whatsapp = "sent";
      if (w0?.sid) await createClient(url, serviceKey, { auth: { persistSession: false } }).from("whatsapp_send_log").update({ billable: false, unit_cost: 0 }).eq("provider_sid", w0.sid);
    } else whatsapp = `failed: ${w?.error ?? w0?.error ?? `HTTP ${res.status}`}`;
  }
  return json({ copies, whatsapp, status: r.status, email_sent: emailSent, needs_activation: r.needs_activation, name: r.name, org_name: r.org_name, home_club: r.home_club });
});
