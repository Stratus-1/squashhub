// Sends the club's SMS / WhatsApp court booking confirmation for a booking made away from
// the web booking screen. Woken by the database (wake_booking_confirmation) with a private
// internal secret; never callable by a member. Each booking is claimed once through
// bookings.confirm_sent_at, so a repeated wake sends nothing.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { sendBookingPhoneMessage } from "../_shared/booking-phone-message.ts";
import {
  bookingNeedsConfirmation,
  confirmationMemberIds,
  confirmationPhoneChannels,
  confirmationText,
} from "./rules.ts";

const Body = z.union([
  z.object({ booking_id: z.string().uuid() }),
  // A sample of the message to one member only; no booking is read or changed.
  z.object({ test: z.literal(true), member_id: z.string().uuid() }),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const presented = req.headers.get("x-internal-secret") ?? "";
    const { data: secretRow } = await admin.from("app_settings").select("value")
      .eq("key", "booking_confirm_private_internal_secret").maybeSingle();
    const secret = String(secretRow?.value ?? "");
    if (!secret || !presented || presented !== secret) return json({ error: "Unauthorized" }, 401);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);

    const send = async (clubId: string, channels: Array<"sms" | "whatsapp">, memberIds: string[], text: string) => {
      const recipients = memberIds.map((id) => ({ member_id: id, phone: null }));
      const results: Record<string, unknown> = {};
      for (const channel of channels) {
        const fn = channel === "sms" ? "send-sms" : "send-whatsapp";
        const body = channel === "sms"
          ? { club_id: clubId, recipients, body: text, kind: "confirmation" }
          : {
            club_id: clubId, recipients, body: text, kind: "confirmation", category: "utility",
            template_key: "club_notice", template_variables: { message: text },
          };
        const res = await fetch(`${supabaseUrl}/functions/v1/${fn}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
          body: JSON.stringify(body),
        });
        const raw = await res.text();
        if (!res.ok) {
          console.error(`booking confirmation ${channel} failed [${res.status}]: ${raw}`);
          results[channel] = { error: raw, status: res.status };
        } else {
          let data: any = null;
          try { data = JSON.parse(raw); } catch { /* not JSON */ }
          results[channel] = data?.results?.map((r: any) => ({ status: r.status, error: r.error ?? null })) ?? "sent";
        }
      }
      return results;
    };

    if ("test" in parsed.data) {
      const { data: m } = await admin.from("club_members").select("id, club_id").eq("id", parsed.data.member_id).maybeSingle();
      if (!m) return json({ error: "Member not found" }, 404);
      const { data: club } = await admin.from("clubs")
        .select("name, booking_confirm_enabled, booking_confirm_channels, sms_enabled, whatsapp_enabled").eq("id", m.club_id).maybeSingle();
      const channels = confirmationPhoneChannels(club as any);
      if (!channels.length) return json({ sent: false, reason: "Club has no SMS / WhatsApp booking confirmation switched on" });
      const today = new Date().toISOString().slice(0, 10);
      const text = "TEST – " + confirmationText({ clubName: (club as any)?.name, courtName: "Court 1", date: today, start: "18:00", end: "19:00" });
      return json({ sent: true, channels, results: await send(m.club_id, channels, [m.id], text) });
    }

    const { data: b } = await admin.from("bookings")
      .select("id, club_id, court_id, date, start_time, end_time, status, source, event_id, ops_purpose, challenge_id, confirm_sent_at, club_member_id, opponent_member_id, message_choices")
      .eq("id", parsed.data.booking_id).maybeSingle();
    if (!bookingNeedsConfirmation(b as any)) return json({ sent: false, reason: "Booking needs no confirmation" });

    const { data: club } = await admin.from("clubs")
      .select("name, booking_confirm_enabled, booking_confirm_channels, sms_enabled, whatsapp_enabled").eq("id", (b as any).club_id).maybeSingle();
    const channels = confirmationPhoneChannels(club as any, (b as any).message_choices);
    const memberIds = confirmationMemberIds(b as any);
    if (!channels.length || !memberIds.length) return json({ sent: false, reason: "Nothing to send for this club" });

    // Claim the booking once; a second wake (or the web screen) finds it taken.
    const { data: claimed } = await admin.from("bookings")
      .update({ confirm_sent_at: new Date().toISOString() })
      .eq("id", (b as any).id).is("confirm_sent_at", null).select("id");
    if (!claimed?.length) return json({ sent: false, reason: "Already confirmed" });

    const { data: court } = await admin.from("courts").select("name").eq("id", (b as any).court_id).maybeSingle();
    const text = confirmationText({
      clubName: (club as any)?.name, courtName: (court as any)?.name,
      date: String((b as any).date), start: String((b as any).start_time), end: String((b as any).end_time),
    });
    const results: Record<string, unknown> = {};
    for (const channel of channels) {
      try { results[channel] = await sendBookingPhoneMessage({ url: supabaseUrl, key: serviceKey, clubId: (b as any).club_id, bookingId: (b as any).id, kind: "confirmation", channel, memberIds, text }); }
      catch { results[channel] = { error: "Message delivery failed" }; }
    }
    return json({ sent: true, channels, results });
  } catch (e) {
    console.error("booking-confirmation failed", e);
    return json({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});
