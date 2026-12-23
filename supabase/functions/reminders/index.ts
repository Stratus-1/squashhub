import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";
import { clubHasCapability } from "../_shared/capabilities.ts";
import { sendBookingPhoneMessage } from "../_shared/booking-phone-message.ts";
import { bookingReminderPlayers, bookingReminderWindow } from "./booking-reminder.ts";

import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

function isoDateInTz(date: Date, timeZone: string) {
  // en-CA yields YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function weekdayInTz(date: Date, timeZone: string) {
  // en-US yields "Mon", "Tue", ...
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Club app URL (https://<subdomain>.squashhub.co.za), memoised per run. */
const subdomainMemo = new Map<string, string>();
function subdomainUrl(clubId?: string | null): string {
  const fallback = "https://squashhub.co.za";
  if (!clubId) return fallback;
  if (subdomainMemo.has(clubId)) return subdomainMemo.get(clubId)!;
  // Filled lazily by the caller via setSubdomainUrl — avoids await in a sync helper.
  return fallback;
}
async function loadSubdomainUrls(clubIds: string[]) {
  const missing = clubIds.filter((id) => !subdomainMemo.has(id));
  if (missing.length === 0) return;
  const { data } = await supabaseAdmin
    .from("clubs")
    .select("id, subdomain")
    .in("id", missing);
  for (const c of data || []) {
    const sub = (c as any).subdomain ? String((c as any).subdomain) : null;
    subdomainMemo.set(String((c as any).id), sub ? `https://${sub}.squashhub.co.za` : "https://squashhub.co.za");
  }
}

async function logOnce(args: { user_id: string; kind: string; ref_table: string; ref_id: string | null; scheduled_for: string }) {
  const { error } = await supabaseAdmin.from("reminder_log").insert({
    user_id: args.user_id,
    kind: args.kind,
    ref_table: args.ref_table,
    ref_id: args.ref_id,
    scheduled_for: args.scheduled_for,
  } as any);

  if (!error) return true;
  if ((error as any)?.code === "23505") return false; // already sent
  throw error;
}

async function sendReminder(args: {
  user_id: string;
  kind: string;
  ref_table: string;
  ref_id: string | null;
  scheduled_for: string;
  title: string;
  message: string;
  url: string;
  data?: Record<string, unknown>;
}) {
  const ok = await logOnce({
    user_id: args.user_id,
    kind: args.kind,
    ref_table: args.ref_table,
    ref_id: args.ref_id,
    scheduled_for: args.scheduled_for,
  });
  if (!ok) return false;

  const { error } = await supabaseAdmin.from("notifications").insert({
    user_id: args.user_id,
    club_member_id: args.data?.club_member_id ?? null,
    title: args.title,
    message: args.message,
    type: args.kind === "event_instance_reminder" ? "booking" : "reminder",
    url: args.url,
    data: { kind: args.kind, ref_table: args.ref_table, ref_id: args.ref_id, ...(args.data || {}) },
  } as any);
  if (error) throw error;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });

  const secret = req.headers.get("x-internal-secret") || "";
  // The scheduled job reads the shared value from app_settings; an env var is
  // accepted as an alternative for manual runs.
  let expected = Deno.env.get("REMINDERS_INTERNAL_SECRET") || "";
  if (!expected) {
    const { data: setting } = await supabaseAdmin
      .from("app_settings")
      .select("value")
      .eq("key", "reminders_internal_secret")
      .maybeSingle();
    expected = (setting as any)?.value || "";
  }
  if (!expected || secret !== expected) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let section = "init";
  let only = "";
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed.only === "string") only = parsed.only;
  } catch { /* no body */ }
  try {
    const timeZone = Deno.env.get("REMINDERS_TIMEZONE") || "Africa/Johannesburg";
    const now = new Date();
    const today = isoDateInTz(now, timeZone);
    const tomorrow = isoDateInTz(addDays(now, 1), timeZone);
    const isWeeklyRun = weekdayInTz(now, timeZone) === "Mon";

    let sent = 0;
    let skipped = 0;

    // Capability memo — disabled modules must not generate reminders.
    const capMemo = new Map<string, boolean>();
    const capOn = async (clubId?: string | null, slug?: string) => {
      if (!clubId || !slug) return true;
      const key = `${clubId}:${slug}`;
      if (!capMemo.has(key)) capMemo.set(key, await clubHasCapability(supabaseAdmin, clubId, slug));
      return capMemo.get(key)!;
    };

    // 1) Booking reminders — follow the club's Booking rules only (owner rule,
    //    14 Dec 2026): the club switch, hours and channels decide; both players
    //    are told; one reminder per booking, claimed on bookings.reminder_sent_at.
    section = "bookings";
    const dayAfter = isoDateInTz(addDays(now, 2), timeZone);
    // Held until the owner has approved the reminder wording (app_settings switch).
    const { data: liveSetting } = await supabaseAdmin
      .from("app_settings").select("value").eq("key", "booking_reminders_live").maybeSingle();
    const bookingRemindersLive = String((liveSetting as any)?.value || "") === "true";
    const { data: reminderClubs } = !bookingRemindersLive ? { data: [] as any[] } : await supabaseAdmin
      .from("clubs")
      .select("id,booking_reminder_enabled,booking_reminder_channels,booking_reminder_hours,sms_enabled,whatsapp_enabled")
      .eq("booking_reminder_enabled", true)
      .limit(1000);
    const clubMsgMemo = new Map<string, any>();
    for (const c of reminderClubs || []) clubMsgMemo.set(String((c as any).id), c);
    const reminderClubIds = [...clubMsgMemo.keys()];

    const { data: bookings } = reminderClubIds.length === 0 ? { data: [] as any[] } : await supabaseAdmin
      .from("bookings")
      .select("id,club_id,user_id,opponent_id,club_member_id,opponent_member_id,date,start_time,end_time,court_id,created_at,external_id,message_choices")
      .eq("status", "active")
      .is("reminder_sent_at", null)
      .is("event_id", null)
      .is("ops_purpose", null)
      .in("source", ["squashhub", "gobook"])
      .in("club_id", reminderClubIds)
      .in("date", [today, tomorrow, dayAfter])
      .limit(2000);

    const courtNameMemo = new Map<string, string>();
    const bookingCourtIds = [...new Set((bookings || []).map((b: any) => b.court_id).filter((id: any) => id != null))];
    if (bookingCourtIds.length) {
      const { data: courtRows } = await supabaseAdmin.from("courts").select("id,name").in("id", bookingCourtIds);
      for (const c of courtRows || []) courtNameMemo.set(String((c as any).id), String((c as any).name));
    }
    const courtLabel = (id: any) => (id != null && courtNameMemo.get(String(id))) || `Court ${id}`;

    // Member names and phone numbers of both players.
    const memberMemo = new Map<string, { name: string; phone: string }>();
    const memberIds = [...new Set((bookings || [])
      .flatMap((b: any) => [b.club_member_id, b.opponent_member_id])
      .filter(Boolean).map(String))];
    for (let i = 0; i < memberIds.length; i += 200) {
      const { data: memberRows } = await supabaseAdmin
        .from("club_members").select("id,name,phone").in("id", memberIds.slice(i, i + 200));
      for (const m of memberRows || []) {
        memberMemo.set(String((m as any).id), {
          name: String((m as any).name || "").trim(),
          phone: String((m as any).phone || "").trim(),
        });
      }
    }

    /** Booking start as a real instant, reading date+time as club-local time. */
    const bookingStartMs = (dateStr: string, startTime: string) => {
      const hhmmss = String(startTime || "00:00:00").slice(0, 8);
      const naive = Date.parse(`${dateStr}T${hhmmss.length === 5 ? `${hhmmss}:00` : hhmmss}Z`);
      if (Number.isNaN(naive)) return NaN;
      const probe = new Date(naive);
      const asTz = new Date(probe.toLocaleString("en-US", { timeZone })).getTime();
      const asUtc = new Date(probe.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
      return naive - (asTz - asUtc);
    };

    for (const b of bookings || []) {
      // Tournament fixture bookings never get the court booking reminder (owner decision).
      if (/^(champ|sbs):/.test(String((b as any).external_id || ""))) continue;
      const club = clubMsgMemo.get(String((b as any).club_id));
      if (!club) continue;
      if (!(b as any).club_member_id && !(b as any).user_id) continue;

      const startMs = bookingStartMs(String((b as any).date), String((b as any).start_time || ""));
      const window = bookingReminderWindow({
        nowMs: now.getTime(),
        startMs,
        hours: Number(club.booking_reminder_hours ?? 24),
        createdMs: Date.parse(String((b as any).created_at || "")),
      });
      if (!window.due) continue;
      if (!(await capOn((b as any).club_id, "bookings"))) continue;

      // Claim the booking so a second run can never send it again.
      const { data: claimed } = await supabaseAdmin.from("bookings")
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq("id", (b as any).id)
        .is("reminder_sent_at", null)
        .select("id");
      if (!claimed || claimed.length === 0) { skipped += 1; continue; }

      const channels: string[] = (b as any).message_choices ? ((b as any).message_choices.reminder ?? []) : Array.isArray(club.booking_reminder_channels) && club.booking_reminder_channels.length
        ? club.booking_reminder_channels
        : ["inapp"];
      const wantsNotice = channels.includes("inapp") || channels.includes("email");
      const wantsEmail = channels.includes("email");
      const wantsSms = channels.includes("sms") && !!club.sms_enabled;
      const wantsWhatsApp = channels.includes("whatsapp") && !!club.whatsapp_enabled;

      const start = String((b as any).start_time || "").slice(0, 5);
      const end = String((b as any).end_time || "").slice(0, 5);
      const bookingDate = String((b as any).date);
      const title = "Court booking reminder";
      const players = bookingReminderPlayers(b as any);

      for (const player of players) {
        const other = players.find((p) => p !== player);
        const otherName = other?.memberId ? memberMemo.get(other.memberId)?.name : "";
        const message = `${courtLabel((b as any).court_id)} · ${bookingDate} ${start}-${end}${otherName ? ` · with ${otherName}` : ""}`;
        try {
          if (wantsNotice) {
            const { error } = await supabaseAdmin.from("notifications").insert({
              user_id: player.userId,
              club_member_id: player.memberId,
              title,
              message,
              type: "reminder",
              url: `/bookings?date=${bookingDate}`,
              data: {
                kind: "booking_upcoming",
                ref_table: "bookings",
                ref_id: String((b as any).id),
                booking_id: String((b as any).id),
                club_id: String((b as any).club_id),
                date: bookingDate,
                ...(wantsEmail ? {} : { suppress_email: "true" }),
                ...(!channels.includes("inapp") ? { app_silent: true, suppress_push: true } : {}),
              },
            } as any);
            if (error) throw error;
          }
          const phone = player.memberId ? memberMemo.get(player.memberId)?.phone : "";
          if (player.memberId && phone && (wantsSms || wantsWhatsApp)) {
            const body = `${title}: ${message}`;
            for (const channel of ["sms", "whatsapp"] as const) {
              if (!(b as any).message_choices && channel === "sms" && wantsWhatsApp) continue;
              if ((channel === "sms" && !wantsSms) || (channel === "whatsapp" && !wantsWhatsApp)) continue;
              try { await sendBookingPhoneMessage({ url: Deno.env.get("SUPABASE_URL")!, key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, clubId: (b as any).club_id, bookingId: (b as any).id, kind: "reminder", channel, memberIds: [player.memberId], text: body }); }
              catch { console.error(`Booking reminder ${channel} delivery failed`); }
            }
          }
          sent += 1;
        } catch (e) {
          console.error("booking reminder failed", e);
          skipped += 1;
        }
      }
    }

    // The hourly run only looks at booking reminders.
    if (only === "bookings") {
      return new Response(JSON.stringify({ ok: true, only, sent, skipped }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1b) Visitor fees — charged once the slot has passed. Two cases:
    //  - a member who brought a visitor (guest named, no member opponent)
    //  - a registered visitor who booked the court on their own
    // The RPC decides which fee applies and is idempotent per booking.
    section = "visitor_fees";
    const { data: visitorBookings } = await supabaseAdmin
      .from("bookings")
      .select("id, club_member_id, guest_name, opponent_member_id")
      .eq("status", "active")
      .is("visitor_fee_charged_at", null)
      .gte("date", isoDateInTz(addDays(now, -7), timeZone))
      .lte("date", today)
      .limit(1000);
    const candidateIds = (visitorBookings || []).map((b: any) => b.club_member_id).filter(Boolean);
    const visitorMemberIds = new Set<string>();
    if (candidateIds.length) {
      const { data: visitorMembers } = await supabaseAdmin
        .from("club_members")
        .select("id")
        .in("id", [...new Set(candidateIds)])
        .eq("role", "visitor");
      for (const m of visitorMembers || []) visitorMemberIds.add((m as any).id);
    }
    for (const vb of visitorBookings || []) {
      const b = vb as any;
      const broughtVisitor = !!b.guest_name && !b.opponent_member_id;
      const visitorBooked = b.club_member_id && visitorMemberIds.has(b.club_member_id);
      if (!broughtVisitor && !visitorBooked) continue;
      try {
        await supabaseAdmin.rpc("charge_visitor_booking_fee", { p_booking_id: b.id });
      } catch (e) {
        console.error("visitor fee charge failed", b.id, e);
      }
    }

    // 2) Challenge schedules (tomorrow, accepted)
    section = "challenges";
    const { data: schedules } = await supabaseAdmin
      .from("challenge_schedules")
      .select("id,challenge_id,proposed_date,start_time,end_time,court_id,status")
      .eq("status", "accepted")
      .eq("proposed_date", tomorrow)
      .limit(500);

    const challengeIds = [...new Set((schedules || []).map((s: any) => String(s.challenge_id)))];
    const { data: challenges } = challengeIds.length
      ? await supabaseAdmin.from("challenges").select("id,club_id,challenger_id,opponent_id").in("id", challengeIds)
      : { data: [] as any[] };
    const challengeMap = new Map((challenges || []).map((c: any) => [String(c.id), c]));

    for (const s of schedules || []) {
      const c = challengeMap.get(String((s as any).challenge_id));
      if (!c) continue;
      if (!(await capOn((c as any).club_id, "ladder"))) continue;
      const start = String((s as any).start_time || "").slice(0, 5);
      const end = String((s as any).end_time || "").slice(0, 5);
      const title = "Match scheduled tomorrow";
      const message = `Scheduled ${tomorrow} ${start}-${end}${(s as any).court_id ? ` · ${courtLabel((s as any).court_id)}` : ""}`;
      const url = "/challenges";
      const recipients = [String(c.challenger_id), String(c.opponent_id)];
      for (const uid of recipients) {
        const ok = await sendReminder({
          user_id: uid,
          kind: "challenge_schedule_tomorrow",
          ref_table: "challenge_schedules",
          ref_id: String((s as any).id),
          scheduled_for: today,
          title,
          message,
          url,
          data: { challenge_id: String(c.id), schedule_id: String((s as any).id) },
        });
        if (ok) sent += 1;
        else skipped += 1;
      }
    }

    // 3) Challenge expiring soon (next 24h)
    section = "challenge_expiring";
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { data: expiring } = await supabaseAdmin
      .from("challenges")
      .select("id,challenger_id,opponent_id,expires_at,status")
      .in("status", ["pending", "accepted"] as any)
      .gte("expires_at", new Date().toISOString())
      .lt("expires_at", soon)
      .limit(500);

    for (const c of expiring || []) {
      const title = "Challenge expiring soon";
      const message = "Your challenge will expire in less than 24 hours. Propose a time or play your match.";
      const url = "/challenges";
      const recipients = [String((c as any).challenger_id), String((c as any).opponent_id)];
      for (const uid of recipients) {
        const ok = await sendReminder({
          user_id: uid,
          kind: "challenge_expiring",
          ref_table: "challenges",
          ref_id: String((c as any).id),
          scheduled_for: today,
          title,
          message,
          url,
          data: { challenge_id: String((c as any).id) },
        });
        if (ok) sent += 1;
        else skipped += 1;
      }
    }

    // 4) Event instance reminders — sent reminder_hours before each occurrence.
    section = "event_reminders";
    //    Channels follow the event's notify flags: in-app always, WhatsApp when
    //    notify_whatsapp (club opt-in + member opt-out enforced by send-whatsapp),
    //    email when notify_email (queued through email_outbox).
    {
      const { data: activeEvents } = await supabaseAdmin
        .from("club_events")
        .select("id, club_id, title, event_type, reminder_hours, start_time, end_time, notify_push, notify_email, notify_whatsapp")
        .eq("status", "active")
        .limit(500);

      await loadSubdomainUrls((activeEvents || []).map((e: any) => String(e.club_id)));

      for (const ev of activeEvents || []) {
        if (!(await capOn((ev as any).club_id, "events"))) continue;
        const reminderHours = (ev as any).reminder_hours ?? 48;
        if (!(reminderHours > 0)) continue;
        const reminderCutoff = new Date(Date.now() + reminderHours * 60 * 60 * 1000);
        const reminderCutoffDate = isoDateInTz(reminderCutoff, timeZone);

        const { data: instances } = await supabaseAdmin
          .from("club_event_instances")
          .select("id, instance_date")
          .eq("event_id", String((ev as any).id))
          .eq("status", "scheduled")
          .lte("instance_date", reminderCutoffDate)
          .gte("instance_date", today)
          .limit(100);

        for (const inst of instances || []) {
          const startsAt = bookingStartMs(String((inst as any).instance_date), String((ev as any).start_time));
          if (!Number.isFinite(startsAt) || now.getTime() < startsAt - reminderHours * 3600000 || now.getTime() >= startsAt) continue;
          // Invite list: instance-level RSVPs first; fall back to the
          // event-level list when an instance carries none (older events).
          // Every invitee is asked again for each occurrence — a "No" for one
          // week must never silence the reminder for the weeks after it.
          let rsvps: any[] | null = null;
          const { data: instRsvps } = await supabaseAdmin
            .from("club_event_instance_rsvps")
            .select("club_member_id, status")
            .eq("instance_id", String((inst as any).id))
            .in("status", ["invited", "confirmed", "declined"])
            .limit(500);
          if (instRsvps && instRsvps.length > 0) {
            rsvps = instRsvps;
          } else {
            const { data: evRsvps } = await supabaseAdmin
              .from("club_event_rsvps")
              .select("club_member_id, status")
              .eq("event_id", String((ev as any).id))
              .in("status", ["invited", "confirmed", "declined"])
              .limit(500);
            rsvps = evRsvps;
          }

          const memberIds = [...new Set((rsvps || []).map((r: any) => String(r.club_member_id)))];
          if (memberIds.length === 0) continue;

          const { data: memberUsers } = await supabaseAdmin
            .from("club_members")
            .select("id, user_id, name, email, phone, whatsapp_opt_out")
            .in("id", memberIds)
            .not("user_id", "is", null);

          const startTime = String((ev as any).start_time || "").slice(0, 5);
          const eventType = String((ev as any).event_type || "event");
          const title = `${eventType.charAt(0).toUpperCase() + eventType.slice(1)} Event Invitation`;
          const instanceDate = String((inst as any).instance_date);
          const niceDate = new Date(`${instanceDate}T12:00:00Z`).toLocaleDateString("en-ZA", {
            weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
          });
          const question = `Are you joining "${(ev as any).title}" on ${niceDate} at ${startTime}?`;
          const message = `${question} Please confirm whether you're in or decline.`;
          const appUrl = `/events/${String((ev as any).id)}?instance=${String((inst as any).id)}`;
          const waDetails = "Reply YES if you're in, or NO to decline.";

          for (const mu of memberUsers || []) {
            const uid = String((mu as any).user_id);
            // One reminder_log row per member/day drives every channel — no
            // duplicate WhatsApp or email if the job runs twice.
            const ok = await sendReminder({
              user_id: uid,
              kind: "event_instance_reminder",
              ref_table: "club_event_instances",
              ref_id: String((inst as any).id),
              // Keyed on the occurrence date, not the run date, so a reminder
              // goes out exactly once per member per occurrence even if the
              // instance stays inside the reminder window for several days.
              scheduled_for: instanceDate,
              title,
              message,
              url: appUrl,
              data: {
                event_id: String((ev as any).id), instance_id: String((inst as any).id),
                club_id: String((ev as any).club_id), club_member_id: String((mu as any).id),
                suppress_email: "true", // Only the explicit event outbox below sends email.
                suppress_push: (ev as any).notify_push ? "false" : "true",
              },
            });
            if (!ok) { skipped += 1; continue; }
            sent += 1;

            // WhatsApp: a Yes/No question for THIS occurrence. The reply is
            // written back to this week's RSVP only (event_instance_rsvp).
            if ((ev as any).notify_whatsapp && (mu as any).phone && !(mu as any).whatsapp_opt_out) {
              try {
                const waRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-whatsapp`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
                  },
                  body: JSON.stringify({
                    club_id: String((ev as any).club_id),
                    recipients: [{ member_id: String((mu as any).id), phone: String((mu as any).phone) }],
                    kind: "event_reminder",
                    category: "utility",
                    template_key: "rsvp_question",
                    template_variables: {
                      question,
                      details: waDetails,
                    },
                    body: `${question}\n\n${waDetails}`,
                    interaction: {
                      kind: "event_instance_rsvp",
                      target_id: String((inst as any).id),
                      prompt: `RSVP for ${(ev as any).title} - ${niceDate}`,
                    },
                  }),
                });
                if (!waRes.ok) console.error("Event reminder WhatsApp failed:", await waRes.text());
              } catch (waErr) {
                console.error("Event reminder WhatsApp error:", waErr);
              }
            }

            // Email (queued; the outbox processor delivers it)
            if ((ev as any).notify_email && (mu as any).email) {
              try {
                await supabaseAdmin.from("email_outbox").insert({
                  club_id: String((ev as any).club_id),
                  club_member_id: String((mu as any).id),
                  recipient_email: String((mu as any).email),
                  recipient_name: (mu as any).name || null,
                  subject: title,
                  body: message,
                  url: appUrl,
                  cta_label: "Open event",
                  kind: "event_reminder",
                  ref_id: String((inst as any).id),
                } as any);
              } catch (mailErr) {
                console.error("Event reminder email queue error:", mailErr);
              }
            }
          }
        }
      }
    }

    // 5) League planning reminder — sent the day BEFORE each club's configured
    section = "league_planning";
    //    league_week_start_dow, but only for clubs that opt-in via fill_top_down_enabled.
    //    Goes to all admins/captains: club role 'captain'/'admin', chairman/secretary/club_captain
    //    delegates, and any league captains (member_league_registrations.is_captain).
    {
      // Postgres dow: Sun=0..Sat=6. JS getDay() matches.
      const tomorrowDate = addDays(now, 1);
      const tomorrowDow = new Date(
        new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(tomorrowDate)
      ).getDay();

      // Per-league opt-in (leagues.fill_up_reminder_enabled). Only that league's
      // captain is reminded, and only when the league has a fixture in the next 14 days.
      const tomorrowIso = isoDateInTz(tomorrowDate, timeZone);
      const horizonIso = isoDateInTz(addDays(now, 15), timeZone);
      const { data: clubsForDow } = await supabaseAdmin
        .from("clubs")
        .select("id, name")
        .eq("league_week_start_dow", tomorrowDow);

      for (const club of clubsForDow || []) {
        const clubId = String((club as any).id);
        const { data: optedLeagues } = await supabaseAdmin
          .from("leagues")
          .select("id, name, code, nsa_team_code, captain_member_id")
          .eq("club_id", clubId)
          .eq("fill_up_reminder_enabled", true)
          .is("archived_at", null);
        if (!optedLeagues || optedLeagues.length === 0) continue;
        if (!(await capOn(clubId, "leagues"))) continue;
        const clubName = String((club as any).name || "your club");

        for (const lg of optedLeagues as any[]) {
          const codes = [lg.code, lg.nsa_team_code].filter(Boolean).map((c: string) => String(c));
          const ors = [`home_team_id.eq.${lg.id}`, `away_team_id.eq.${lg.id}`,
            ...codes.flatMap((c) => [`home_team_code.eq.${c}`, `away_team_code.eq.${c}`])];
          const { data: fx } = await supabaseAdmin
            .from("platform_league_fixtures")
            .select("id, status")
            .gte("fixture_date", tomorrowIso)
            .lte("fixture_date", horizonIso)
            .or(ors.join(","))
            .limit(20);
          const playable = (fx || []).some((f: any) =>
            !["cancelled", "completed", "postponed", "void"].includes(String(f.status || "").toLowerCase()));
          if (!playable) continue;

          const captainIds = new Set<string>();
          if (lg.captain_member_id) captainIds.add(String(lg.captain_member_id));
          const { data: caps } = await supabaseAdmin
            .from("member_league_registrations")
            .select("club_member_id")
            .eq("league_id", lg.id)
            .eq("is_captain", true);
          for (const c of caps || []) if ((c as any).club_member_id) captainIds.add(String((c as any).club_member_id));
          if (captainIds.size === 0) continue;

          const { data: members } = await supabaseAdmin
            .from("club_members")
            .select("id, user_id, status")
            .in("id", Array.from(captainIds));
          const title = "Plan league games for next week";
          const message = `${clubName}: ${lg.name} has games coming up — the new squash week starts tomorrow (${tomorrowIso}). Fill up your team from the top down.`;
          for (const m of members || []) {
            if ((m as any).status === "resigned") continue;
            const userId = (m as any).user_id ? String((m as any).user_id) : null;
            if (!userId) { skipped += 1; continue; }
            const ok = await sendReminder({
              user_id: userId,
              kind: "league_planning_reminder",
              ref_table: "leagues",
              ref_id: `${lg.id}:${(m as any).id}`,
              scheduled_for: today,
              title,
              message,
              url: "/league-games",
              data: { club_id: clubId, league_id: lg.id, member_id: (m as any).id },
            });
            if (ok) sent += 1; else skipped += 1;
          }
        }
      }
    }

    // 6) Inactivity nudge (3 weeks). Only run weekly (Monday in REMINDERS_TIMEZONE) to keep load low.
    section = "inactive_nudge";
    if (!isWeeklyRun) {
      return new Response(JSON.stringify({ ok: true, sent, skipped, today, tomorrow, isWeeklyRun }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cutoff = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString();
    const { data: inactiveProfiles } = await supabaseAdmin
      .from("profiles")
      .select("id,name,rank,last_competitive_match_at,created_at")
      .not("rank", "is", null)
      .lt("created_at", cutoff)
      .or(`last_competitive_match_at.is.null,last_competitive_match_at.lt.${cutoff}`)
      .limit(500);

    for (const p of inactiveProfiles || []) {
      // Skip if we already nudged within the last 7 days.
      const sevenDaysAgo = isoDateInTz(addDays(now, -7), timeZone);
      const { data: already } = await supabaseAdmin
        .from("reminder_log")
        .select("id")
        .eq("user_id", String((p as any).id))
        .eq("kind", "inactive_nudge")
        .gte("scheduled_for", sevenDaysAgo)
        .limit(1);
      if (already && already.length > 0) {
        skipped += 1;
        continue;
      }

      const title = "Time for a squash game?";
      const message = "You haven’t played in a while. Book a court or send a challenge to climb the ladder.";
      const url = "/bookings";
      const ok = await sendReminder({
        user_id: String((p as any).id),
        kind: "inactive_nudge",
        ref_table: "profiles",
        ref_id: String((p as any).id),
        scheduled_for: today,
        title,
        message,
        url,
      });
      if (ok) sent += 1;
      else skipped += 1;
    }

    return new Response(JSON.stringify({ ok: true, sent, skipped, today, tomorrow, isWeeklyRun }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Reminders error:", error);
    return new Response(JSON.stringify({ error: (error as Error).message || String(error), section }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
