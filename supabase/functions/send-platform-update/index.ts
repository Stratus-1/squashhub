// deno-lint-ignore-file no-explicit-any
//
// Dispatcher for SquashHub → club administrator "Platform Updates".
//
// Sender identity is always the platform (never a club's own SMTP).
// Every recipient/channel attempt is written to platform_update_recipients,
// which doubles as the durable "Updates from SquashHub" inbox for club admins.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";
import { renderMerge, htmlToPlainText } from "../_shared/comms-render.ts";
import { sendAppEmail } from "../_shared/send-app-email.ts";
import { memberUpdateClubIds, receivesMemberFeatureUpdate } from "../_shared/member-update-audience.ts";
import {
  PLATFORM_SIGNATURE_HTML,
  PLATFORM_EMAIL_FOOTER_HTML,
  STRATUS_LOGO_URL,
} from "../_shared/platform-signature.ts";

// Platform letters carry the Stratus logo top-left (SquashHub stays top-right)
// and the one fixed SquashHub/Stratus signature from _shared/platform-signature.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};

/** The template already greets the recipient, so drop a body greeting. */
function stripLeadingGreeting(text: string) {
  return text.replace(/^\s*Dear [^\n]{0,80},\s*\n+/i, "");
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CHANNELS = ["in_app", "email", "whatsapp", "sms"] as const;
type Channel = typeof CHANNELS[number];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalisePhone(raw?: string | null, cc = "27"): string | null {
  if (!raw) return null;
  let s = String(raw).replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  else if (s.startsWith("0")) s = cc + s.slice(1);
  if (s.length < 8 || s.length > 15) return null;
  return s;
}

/** Resolve the clubs a campaign applies to. */
async function targetClubs(c: any): Promise<any[]> {
  let ids: string[] | null = null;

  if (c.audience_type === "clubs") {
    ids = (c.audience_club_ids ?? []) as string[];
  } else if (c.audience_type === "members" && (c.audience_club_ids ?? []).length) {
    // A member update may be narrowed to chosen clubs (in-app only, as always).
    ids = c.audience_club_ids as string[];
  } else if (c.audience_type === "association") {
    const { data } = await admin
      .from("association_affiliated_clubs")
      .select("club_id")
      .eq("association_id", c.audience_association_id);
    ids = (data ?? []).map((r: any) => r.club_id).filter(Boolean);
  } else if (c.audience_type === "plan") {
    const { data } = await admin
      .from("club_subscriptions")
      .select("club_id")
      .eq("plan_id", c.audience_plan_id);
    ids = (data ?? []).map((r: any) => r.club_id).filter(Boolean);
  } else if (c.audience_type === "admins") {
    const { data } = await admin
      .from("club_members")
      .select("club_id")
      .in("id", (c.audience_member_ids ?? []) as string[]);
    ids = [...new Set((data ?? []).map((r: any) => r.club_id).filter(Boolean))];
  }

  let q = admin.from("clubs").select("id,name,email,phone,subdomain").order("name");
  // Associations / junior bodies have no members, family packages or club
  // admin features, so broad updates skip them. They only receive an update
  // when explicitly picked (specific clubs or specific admins).
  if (c.audience_type !== "clubs" && c.audience_type !== "admins") {
    q = q.neq("tenant_type", "association");
  }
  if (ids) {
    if (!ids.length) return [];
    q = q.in("id", ids);
  }
  const { data } = await q;
  return data ?? [];
}

/**
 * Member ids holding a named office at the given clubs: the chairman,
 * vice-chairman, secretary and treasurer recorded on the club, plus every
 * current row in club_offices. Office bearers are the people platform notices
 * are meant for, even when their club_members role is still plain "member".
 */
async function officeBearerIds(clubIds: string[]): Promise<string[]> {
  if (!clubIds.length) return [];
  const { data: cs } = await admin
    .from("clubs")
    .select("chairman_member_id,vice_chairman_member_id,secretary_member_id,treasurer_member_id")
    .in("id", clubIds);
  const ids = new Set<string>();
  for (const c of cs ?? []) {
    for (const key of [
      "chairman_member_id",
      "vice_chairman_member_id",
      "secretary_member_id",
      "treasurer_member_id",
    ]) {
      const v = (c as any)[key];
      if (v) ids.add(String(v));
    }
  }
  const { data: offs } = await admin
    .from("club_offices")
    .select("club_member_id")
    .in("club_id", clubIds)
    .is("ended_at", null);
  for (const o of offs ?? []) if (o.club_member_id) ids.add(String(o.club_member_id));
  return [...ids];
}

/** Club administrators of the target clubs, de-duplicated per person. */
async function expandRecipients(c: any) {
  const clubs = await targetClubs(c);
  if (!clubs.length) return { clubs, recipients: [] as any[] };
  const clubById = new Map(clubs.map((cl) => [cl.id, cl]));

  let rows: any[] = [];
  if (c.audience_type === "members") {
    // Every active member with a login (in-app only): all clubs, or only the
    // clubs the update names.
    const onlyClubs = memberUpdateClubIds(c.audience_club_ids);
    for (let from = 0; ; from += 1000) {
      let q = admin
        .from("club_members")
        .select("id,club_id,user_id,name,email,phone,role,status,whatsapp_opt_out,sms_opt_out")
        .not("user_id", "is", null)
        .eq("status", "active")
        .neq("role", "visitor");
      if (onlyClubs) q = q.in("club_id", onlyClubs);
      const { data } = await q
        .order("id")
        .range(from, from + 999);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
  } else if (c.audience_type === "admins") {
    // A hand-picked list: each person must be an admin/captain or hold a named
    // office at their club, so the list can never quietly email ordinary members.
    const ids = (c.audience_member_ids ?? []) as string[];
    if (!ids.length) return { clubs, recipients: [] };
    const officeIds = new Set(await officeBearerIds(clubs.map((cl) => cl.id)));
    const { data } = await admin
      .from("club_members")
      .select("id,club_id,user_id,name,email,phone,role,status,whatsapp_opt_out,sms_opt_out")
      .in("id", ids)
      .neq("status", "resigned");
    rows = (data ?? []).filter(
      (r: any) => r.role === "admin" || r.role === "captain" || officeIds.has(r.id),
    );
  } else {
    let q = admin
      .from("club_members")
      .select("id,club_id,user_id,name,email,phone,role,status,whatsapp_opt_out,sms_opt_out")
      .in("role", ["admin", "captain"])
      .neq("status", "resigned");
    // "all" covers every club; listing ~800 club IDs overflows the request URL
    // and silently returned no admins, so only filter by club for narrower audiences.
    if (c.audience_type !== "all") q = q.in("club_id", clubs.map((cl) => cl.id));

    const { data } = await q;
    rows = data ?? [];
  }

  // Only people at the target clubs (associations are already excluded from
  // broad audiences), so in-app/email updates never reach association workspaces.
  rows = rows.filter((r: any) => clubById.has(r.club_id));
  if (c.audience_type === "members") rows = rows.filter((r: any) => receivesMemberFeatureUpdate(r, "club"));

  // De-duplicate the same human across several clubs, but keep every club.
  const byPerson = new Map<string, any>();
  for (const r of rows) {
    const key = r.user_id || (r.email ? String(r.email).toLowerCase() : r.id);
    const existing = byPerson.get(key);
    if (existing) {
      if (!existing.club_ids.includes(r.club_id)) existing.club_ids.push(r.club_id);
      continue;
    }
    byPerson.set(key, { ...r, club_ids: [r.club_id], club: clubById.get(r.club_id) });
  }
  return { clubs, recipients: [...byPerson.values()] };
}

async function mergeVars(r: any, extra: Record<string, string>) {
  const full = String(r.name || "").trim();
  const [first, ...rest] = full.split(/\s+/);
  const { data: assoc } = await admin
    .from("association_affiliated_clubs")
    .select("league_associations(name)")
    .eq("club_id", r.club_id)
    .limit(1)
    .maybeSingle();
  const { data: sub } = await admin
    .from("club_subscriptions")
    .select("subscription_plans(name)")
    .eq("club_id", r.club_id)
    .limit(1)
    .maybeSingle();
  return {
    first_name: first || "",
    surname: rest.join(" "),
    name: full,
    club_name: String(r.club?.name || ""),
    association_name: String((assoc as any)?.league_associations?.name || ""),
    club_email: String(r.club?.email || ""),
    club_phone: String(r.club?.phone || ""),
    subscription_plan: String((sub as any)?.subscription_plans?.name || ""),
    ...extra,
  } as Record<string, string>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const bearer = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
    const isInternal = !!SERVICE_KEY && bearer === SERVICE_KEY;

    const body = await req.json().catch(() => ({}));
    const campaignId = body?.campaign_id;
    const failedOnly = !!body?.failed_only;
    if (!campaignId) return json({ error: "campaign_id required" }, 400);

    if (!isInternal) {
      const { data: userData } = await admin.auth.getUser(bearer);
      const userId = userData?.user?.id;
      if (!userId) return json({ error: "Not authenticated" }, 401);
      const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (!isAdmin) return json({ error: "Platform super admins only" }, 403);
    }

    const { data: campaign } = await admin
      .from("platform_update_campaigns").select("*").eq("id", campaignId).maybeSingle();
    if (!campaign) return json({ error: "Campaign not found" }, 404);
    if (campaign.status === "sending") return json({ error: "Campaign is already sending" }, 400);
    if (campaign.status === "sent" && !failedOnly) {
      return json({ error: "Campaign has already been sent. Duplicate it instead." }, 400);
    }

    const channels = (campaign.channels ?? []).filter((ch: string) =>
      (CHANNELS as readonly string[]).includes(ch)) as Channel[];
    // Member-wide updates are in-app only — never mass email/SMS/WhatsApp.
    if (campaign.audience_type === "members") channels.splice(0, channels.length, "in_app");
    if (!channels.length) return json({ error: "No channels selected" }, 400);
    if (!String(campaign.body_html || "").replace(/<[^>]*>/g, "").trim()) {
      return json({ error: "This campaign has no message body" }, 400);
    }

    // Test copy: the update goes to one named person only (in-app) and the
    // campaign stays a draft, so the real send still happens once.
    const testMemberId = typeof body?.test_member_id === "string" ? body.test_member_id : null;
    if (testMemberId) {
      const { data: m } = await admin.from("club_members")
        .select("id,club_id,user_id,name").eq("id", testMemberId).maybeSingle();
      if (!m?.user_id) return json({ error: "Test recipient has no login" }, 400);
      const vars = { action_label: String(campaign.action_label || ""), action_url: String(campaign.action_url || "") };
      const actionUrl = renderMerge(campaign.action_url || "", vars);
      const { error } = await admin.from("notifications").insert({
        user_id: m.user_id,
        club_member_id: m.id,
        title: `[Test] ${renderMerge(campaign.subject || "Update from SquashHub", vars)}`,
        message: htmlToPlainText(renderMerge(campaign.body_html || "", vars)).slice(0, 500),
        type: "platform_update",
        url: campaign.audience_type === "members" ? "/updates" : actionUrl.startsWith("/") ? actionUrl : "/club-admin?tab=updates",
        data: { platform_campaign_id: campaignId, action_label: vars.action_label, action_url: actionUrl, once_up_notice: true, test: true },
      });
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true, test: true, recipients: 1 });
    }

    const { clubs, recipients } = await expandRecipients(campaign);
    if (!recipients.length) {
      await admin.from("platform_update_campaigns").update({
        status: "failed", total_recipients: 0, last_error: "No club administrators matched",
      }).eq("id", campaignId);
      return json({ error: "No club administrators matched this audience" }, 400);
    }

    // Resend-to-failed narrows the work to previously failed rows.
    let retryKeys: Set<string> | null = null;
    if (failedOnly) {
      const { data: prev } = await admin
        .from("platform_update_recipients")
        .select("club_member_id,channel")
        .eq("campaign_id", campaignId)
        .eq("status", "failed");
      retryKeys = new Set((prev ?? []).map((p: any) => `${p.club_member_id}|${p.channel}`));
      if (!retryKeys.size) return json({ error: "No failed recipients to resend to" }, 400);
    }

    await admin.from("platform_update_campaigns").update({
      status: "sending",
      total_recipients: recipients.length,
      targeted_club_ids: clubs.map((c) => c.id),
      last_error: null,
    }).eq("id", campaignId);

    let sent = 0, failed = 0, skipped = 0;

    for (const r of recipients) {
      const extraVars = {
        action_label: String(campaign.action_label || ""),
        action_url: String(campaign.action_url || ""),
      };
      const usesMergeFields = [campaign.subject, campaign.body_html, campaign.action_url].some((v) => String(v || "").includes("{{"));
      const vars = usesMergeFields ? await mergeVars(r, extraVars) : extraVars;
      const subject = renderMerge(campaign.subject || "Update from SquashHub", vars);
      const html = renderMerge(campaign.body_html || "", vars);
      const plain = htmlToPlainText(html);
      const actionUrl = renderMerge(campaign.action_url || "", vars);
      const actionLabel = String(campaign.action_label || "").trim();

      for (const ch of channels) {
        if (retryKeys && !retryKeys.has(`${r.id}|${ch}`)) continue;

        const base = {
          campaign_id: campaignId,
          club_id: r.club_id,
          club_member_id: r.id,
          user_id: r.user_id ?? null,
          recipient_name: r.name ?? null,
          club_name: r.club?.name ?? null,
          channel: ch,
          subject,
          body: ch === "in_app" ? plain : html,
          action_label: actionLabel || null,
          action_url: actionUrl || null,
        };

        const log = async (status: string, target: string | null, error?: string | null) => {
          await admin.from("platform_update_recipients").upsert(
            {
              ...base,
              target,
              status,
              error_message: error ?? null,
              sent_at: status === "sent" ? new Date().toISOString() : null,
            },
            { onConflict: "campaign_id,club_member_id,channel" },
          );
        };

        try {
          if (ch === "in_app") {
            await log("sent", r.user_id ?? null);
            if (r.user_id) {
              const { error: notificationError } = await admin.from("notifications").insert({
                user_id: r.user_id,
                club_member_id: r.id,
                title: subject,
                message: plain.slice(0, 500),
                type: "platform_update",
                // A feature update for committees shows once and opens the screen it
                // describes; ordinary notices keep opening the updates inbox.
                url: campaign.audience_type === "members"
                  ? "/updates"
                  : campaign.kind === "feature_update" && actionUrl.startsWith("/") ? actionUrl : "/club-admin?tab=updates",
                data: { platform_campaign_id: campaignId, action_label: actionLabel, action_url: actionUrl, once_up_notice: campaign.audience_type === "members" || campaign.kind === "feature_update" },
              });
              if (notificationError) throw notificationError;
            }
            sent++;
          } else if (ch === "email") {
            if (!r.email || !String(r.email).includes("@")) {
              skipped++; await log("skipped", null, "No email address"); continue;
            }
            const res = await sendAppEmail({
              templateName: "club-notification",
              recipientEmail: r.email,
              // Platform updates are always sent as SquashHub. Passing clubId
              // would route them through the club's own SMTP and show the
              // club's address as the sender.
              idempotencyKey: `platform-update-${campaignId}-${r.id}`,
              templateData: {
                clubName: "SquashHub Platform Updates",
                title: subject,
                messageBody: stripLeadingGreeting(plain),
                url: actionUrl || undefined,
                ctaLabel: actionLabel || "Open SquashHub",
                recipientName: r.name || undefined,
                clubLogoUrl: STRATUS_LOGO_URL,
                signatureHtml: PLATFORM_SIGNATURE_HTML + PLATFORM_EMAIL_FOOTER_HTML,
              },
            });
            if (res.ok && res.sent) { sent++; await log("sent", r.email); }
            else if (res.ok) { skipped++; await log("skipped", r.email, res.reason); }
            else { failed++; await log("failed", r.email, res.error); }
          } else if (ch === "whatsapp" || ch === "sms") {
            const optedOut = ch === "whatsapp" ? r.whatsapp_opt_out : r.sms_opt_out;
            if (optedOut) { skipped++; await log("skipped", null, "Opted out"); continue; }
            const phone = normalisePhone(r.phone);
            if (!phone) { skipped++; await log("skipped", null, "No mobile number"); continue; }

            const text = actionUrl ? `${plain}\n\n${actionLabel ? `${actionLabel}: ` : ""}${actionUrl}` : plain;
            const fn = ch === "whatsapp" ? "send-whatsapp" : "send-sms";
            const payload = ch === "whatsapp"
              ? {
                  club_id: r.club_id,
                  recipients: [{ member_id: r.id, phone: r.phone }],
                  body: text,
                  template_key: "club_notice",
                  template_variables: { message: plain, link: actionUrl || "" },
                  kind: "platform_update",
                  category: "utility",
                }
              : {
                  club_id: r.club_id,
                  platform: true,
                  recipients: [{ member_id: r.id, phone: r.phone }],
                  body: text,
                  kind: "platform_update",
                  critical: true,
                };
            const res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY },
              body: JSON.stringify(payload),
            });
            const out = await res.json().catch(() => ({}));
            if (!res.ok || (out?.sent ?? 0) < 1) {
              failed++;
              await log("failed", phone, String(out?.error || out?.results?.[0]?.error || `${ch} send failed`).slice(0, 500));
            } else { sent++; await log("sent", phone); }
          }
        } catch (err) {
          failed++;
          await admin.from("platform_update_recipients").upsert(
            { ...base, target: null, status: "failed", error_message: String((err as Error)?.message || err).slice(0, 500) },
            { onConflict: "campaign_id,club_member_id,channel" },
          );
        }
      }
    }

    const status = sent === 0 ? "failed" : failed > 0 ? "partial" : "sent";
    await admin.from("platform_update_campaigns").update({
      status, sent_count: sent, failed_count: failed, skipped_count: skipped,
      sent_at: new Date().toISOString(),
    }).eq("id", campaignId);

    return json({ ok: true, status, sent, failed, skipped, clubs: clubs.length, recipients: recipients.length });
  } catch (err) {
    return json({ error: (err as Error)?.message || String(err) }, 500);
  }
});
