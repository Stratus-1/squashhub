import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sponsorFreeLights } from "./free-lights.ts";
import { bluetoothSwitchOnRefusal, bookingInProgress, manualLightCharge, manualLightPayer, manualSwitchOnRefusal, mayEndSession } from "./manual-lights.ts";
import { confirmLightHandoverOff, endedBookingCloseAt, lightSessionHandover } from "./session-handover.ts";
import { readRelayState, relayConfirmAction, relayTimerNeedsExtending, relayTimerOffAt } from "./relay-confirm.ts";
import { createCommandPacer, sendWhileBusy } from "./shelly-pace.ts";
import { bookingLightRates, canonicalLightFeeSplit, lightSessionCharges } from "./light-fees.ts";
import { lightCreditRefusal } from "./credit-gate.ts";
import { courtMoveOffConfirmed, courtMoveOrder, courtMovePending } from "./court-move.ts";

// One pacer per run of this function: commands to the same Shelly account are spaced out.
const paceShellyCommand = createCommandPacer();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const DEFAULT_SHELLY_SERVER = "https://shelly-44-eu.shelly.cloud";
const COURT_LIGHTS_TIMEZONE = Deno.env.get("COURT_LIGHTS_TIMEZONE") || "Africa/Johannesburg";

function normalizeShellyServer(value?: string | null) {
  const raw = (value || DEFAULT_SHELLY_SERVER).trim();
  const urlMatch = raw.match(/https?:\/\/[^\s]+/i);
  const extracted = (urlMatch?.[0] || raw)
    .replace(/^server\s*:\s*/i, "")
    .replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(extracted)) return DEFAULT_SHELLY_SERVER;
  return extracted;
}

function localDateAndTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: COURT_LIGHTS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    time: `${value("hour")}:${value("minute")}`,
  };
}

/**
 * A real Shelly Cloud auth key is a long opaque token (typically 80+ chars).
 * Short values are almost always a mis-pasted Wi-Fi/device password, which
 * makes every cloud call fail with 401 invalid_token.
 */
function isValidShellyAuthKey(key?: string | null): boolean {
  return typeof key === "string" && key.trim().length >= 40 && !/\s/.test(key.trim());
}

const SHELLY_KEY_HINT =
  "Shelly Cloud auth key for this club is missing or invalid. Add the long auth key from Shelly Cloud → Settings → Authorization cloud key in Club Admin → Court lights.";

async function setShellyRelay(params: {
  server?: string | null;
  authKey: string;
  deviceId: string;
  channel?: number | string | null;
  turn: "on" | "off";
  toggleAfterSeconds?: number | null;
}) {
  if (!isValidShellyAuthKey(params.authKey)) {
    throw new Error(SHELLY_KEY_HINT);
  }
  const shellyServer = normalizeShellyServer(params.server);
  const channel = Number(params.channel ?? 0);
  const on = params.turn === "on";
  const toggleAfter = on && params.toggleAfterSeconds
    ? Math.max(1, Math.round(params.toggleAfterSeconds))
    : undefined;
  const v2Body = {
    id: params.deviceId,
    channel,
    on,
    ...(toggleAfter ? { toggle_after: toggleAfter } : {}),
  };

  const errors: string[] = [];
  const v2Attempts = [
    { label: "v2 switch", path: "/v2/devices/api/set/switch" },
    { label: "v2 light", path: "/v2/devices/api/set/light" },
  ];

  const account = `${shellyServer}|${params.authKey}`;
  for (const attempt of v2Attempts) {
    // A refused ("Too many requests") command is tried again here, so the
    // switch-off timer it carries is not lost to the older fallback command.
    const response = await sendWhileBusy(async () => {
      await paceShellyCommand(account);
      return fetch(`${shellyServer}${attempt.path}?auth_key=${encodeURIComponent(params.authKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v2Body),
      });
    }, { retries: attempt.label === "v2 switch" ? undefined : 0 });
    const detail = await response.text();
    if (response.ok) {
      try {
        const parsed = JSON.parse(detail);
        const failedCommands = parsed?.failedCommands;
        if (failedCommands && Object.keys(failedCommands).length > 0) {
          errors.push(`${attempt.label}: (200) ${detail}`);
          continue;
        }
        if (parsed?.isok === false || parsed?.error) {
          errors.push(`${attempt.label}: (200) ${detail}`);
          continue;
        }
      } catch {
        // Empty / non-JSON bodies are valid for Shelly Cloud v2 success.
      }
      return detail || `${attempt.label} ok`;
    }
    errors.push(`${attempt.label}: (${response.status}) ${detail || response.statusText}`);
  }

  const legacyBody = (kind: "relay" | "light") => new URLSearchParams({
    auth_key: params.authKey,
    id: params.deviceId,
    channel: String(channel),
    turn: params.turn,
    ...(toggleAfter && kind === "relay" ? { timer: String(toggleAfter) } : {}),
  });

  const legacyAttempts = [
    { label: "legacy relay", path: "/device/relay/control", body: legacyBody("relay") },
    { label: "legacy light", path: "/device/light/control", body: legacyBody("light") },
  ];

  for (const attempt of legacyAttempts) {
    await paceShellyCommand(account);
    const response = await fetch(`${shellyServer}${attempt.path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: attempt.body,
    });
    const detail = await response.text();
    if (response.ok) {
      try {
        const parsed = JSON.parse(detail);
        if (parsed?.isok === false) {
          const errorDetail = typeof parsed.errors === "string" ? parsed.errors : JSON.stringify(parsed.errors ?? parsed);
          errors.push(`${attempt.label}: rejected ${errorDetail}`);
          continue;
        }
      } catch {
        // Empty / non-JSON bodies are valid for Shelly legacy success.
      }
      return detail || `${attempt.label} ok`;
    }
    errors.push(`${attempt.label}: (${response.status}) ${detail || response.statusText}`);
  }

  throw new Error(`Shelly ${params.turn} failed. ${errors.join("; ")}`);
}

async function setShellyAutoOff(params: {
  server?: string | null;
  authKey: string;
  deviceId: string;
  channel?: number | string | null;
  delaySeconds?: number | null;
}) {
  try {
    // Shelly Cloud v2 supports one-shot auto-off via `toggle_after` on the
    // same set/switch or set/light command. The old RPC tunnel is not exposed
    // on all cloud hosts, so this helper intentionally avoids a second call.
    return (params.delaySeconds ?? 0) > 0;
  } catch (e) {
    console.warn("Shelly auto-off skipped:", (e as Error).message);
    return false;
  }
}

async function clearShellyAutoOff(_params: {
  server?: string | null;
  authKey: string;
  deviceId: string;
  channel?: number | string | null;
}) {
  return true;
}

function minutesFromMidnight(timeStr: string): number {
  const h = parseInt(timeStr.slice(0, 2), 10);
  const m = parseInt(timeStr.slice(3, 5), 10);
  return h * 60 + m;
}

/** Remaining seconds from now until end_time in the configured timezone. */
function bookingRemainingSeconds(dateStr: string, endTimeStr: string): number {
  const { time: currentTimeStr } = localDateAndTime(new Date());
  const nowMin = minutesFromMidnight(currentTimeStr);
  const endMin = minutesFromMidnight(endTimeStr);
  const remainingMin = endMin - nowMin;
  return Math.max(1, remainingMin) * 60;
}

/**
 * Court Lights Edge Function
 *
 * Scheduled mode:
 *   1. Turn ON lights for courts whose booking (with lights_requested) is starting now
 *      → creates a light_session record
 *   2. Turn OFF lights for courts whose booking just ended
 *      → closes the light_session, calculates fee, deducts from credit
 *
 * User action mode (POST with action body):
 *   - action: "terminate"  → end the current light session early
 *   - action: "transfer"   → end current session, start new one on target court
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // Check if this is a user action or a scheduled call
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    // No body = scheduled call
  }

  const action = body?.action;

  // ── User actions: terminate, transfer, or turn_on ──
  if (action === "terminate" || action === "transfer" || action === "turn_on") {
    // Verify the user via Authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(token);
    if (claimsErr || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = claimsData.claims.sub as string;

    // Suspended / resigned members may not switch on or move court lights.
    // Switching lights off (terminate) stays allowed. Club admins are exempt.
    if (action === "turn_on" || action === "transfer") {
      let lightClubId: string | null = null;
      if (action === "turn_on" && body.booking_id) {
        const { data: b } = await supabase.from("bookings").select("club_id").eq("id", body.booking_id).maybeSingle();
        lightClubId = (b as any)?.club_id ?? null;
      } else if (action === "transfer" && body.session_id) {
        const { data: s } = await supabase.from("light_sessions").select("club_id").eq("id", body.session_id).maybeSingle();
        lightClubId = (s as any)?.club_id ?? null;
      }
      if (lightClubId) {
        const { data: isAdmin } = await supabase.rpc("is_club_admin", { _user_id: userId, _club_id: lightClubId });
        if (!isAdmin) {
          const { data: blocked } = await supabase.rpc("member_access_blocked", {
            _user_id: userId,
            _club_id: lightClubId,
            _member_id: null,
          });
          if (blocked) {
            return new Response(JSON.stringify({
              error: "Your membership is suspended — court lights are disabled. Please contact the club committee.",
              code: "member_suspended",
            }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
          }
        }
      }
    }

    // ── turn_on: create a light session for an active booking ──
    if (action === "turn_on") {
      const bookingId = body.booking_id;
      if (!bookingId) {
        return new Response(JSON.stringify({ error: "booking_id required" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Verify booking belongs to user and is active
      const { data: booking, error: bErr } = await supabase
        .from("bookings")
        .select("id, court_id, user_id, date, start_time, end_time, status, club_member_id, opponent_member_id, booking_type")
        .eq("id", bookingId)
        .eq("status", "active")
        .maybeSingle();

      // An ordinary switch-on is for the booker only; a manual one is checked below.
      const manual = body.manual === true;
      if (bErr || !booking || (!manual && booking.user_id !== userId)) {
        return new Response(JSON.stringify({ error: "Booking not found" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // A QR court change is committed before the controller transfers its lights.
      // A Player/web switch-on must not bypass the old-court shutdown in that gap.
      const { data: oldCourtSessions, error: oldCourtError } = await supabase.from("light_sessions")
        .select("court_id").eq("booking_id", bookingId).eq("status", "active").neq("court_id", booking.court_id).limit(1);
      if (oldCourtError || oldCourtSessions?.length) {
        return new Response(JSON.stringify({ error: oldCourtError ? "Could not check the previous court lights. Please try again." : "Please wait for the old court lights to switch off before switching on the new court." }), {
          status: oldCourtError ? 500 : 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Get club info for fee
      const { data: courtInfo } = await supabase
        .from("courts")
        .select("id, club_id, relay_device_id, relay_server, relay_channel, clubs(light_fee_per_hour)")
        .eq("id", booking.court_id)
        .maybeSingle();

      const club = (courtInfo as any)?.clubs;
      const standardFeePerHour = Number(club?.light_fee_per_hour ?? 0) || 0;
      const clubId = courtInfo?.club_id;

      // Manual switch-on by an admin: the admin's own member account pays from now until switch-off.
      let manualMemberId: string | null = null;
      if (manual) {
        const { data: isAdmin } = clubId ? await supabase.rpc("is_club_admin", { _user_id: userId, _club_id: clubId }) : { data: false };
        const { payer, error: payerError } = await manualLightPayer(supabase, userId, clubId, body.member_id);
        if (payerError) {
          console.error("manual_lights_payer_lookup_failed");
          return new Response(JSON.stringify({ error: "Could not check your member account. Please try again." }), {
            status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const { data: lit } = await supabase.from("light_sessions").select("id").eq("court_id", booking.court_id).eq("status", "active").limit(1);
        const { date: today, time: timeNow } = localDateAndTime(new Date());
        const refusal = manualSwitchOnRefusal({
          isAdmin: !!isAdmin,
          payerMemberId: payer?.id ?? null,
          payerActive: payer?.status === "active",
          bookingInProgress: bookingInProgress(booking as any, today, timeNow),
          courtAlreadyLit: !!(lit && lit.length > 0),
        });
        if (refusal) {
          return new Response(JSON.stringify({ error: refusal.error }), {
            status: refusal.status, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        manualMemberId = payer.id;
      }

      // Explicit switch-on must not bypass the same balance used by booking
      // and Available to spend. Events and automatic existing sessions stay unchanged.
      const creditMemberId = manual ? manualMemberId : booking.club_member_id;
      if (standardFeePerHour > 0 && booking.booking_type !== "club_event") {
        const { data: gate, error: gateError } = creditMemberId && clubId
          ? await userClient.rpc("member_booking_eligibility", { _club_id: clubId, _club_member_id: creditMemberId, _extra: 0 })
          : { data: null, error: true };
        const refusal = lightCreditRefusal(gate as any, !!gateError);
        if (refusal) return new Response(JSON.stringify({ error: refusal.error, code: refusal.code }), {
          status: refusal.status, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Do not bypass the sweep's confirmed OFF + visible handover gap by
      // switching on while a different booking still owns this court's session.
      if (!manual) {
        const { data: previousSessions, error: previousError } = await supabase.from("light_sessions")
          .select("id").eq("court_id", booking.court_id).eq("status", "active").neq("booking_id", bookingId).limit(1);
        if (previousError || previousSessions?.length) {
          return new Response(JSON.stringify({ error: previousError ? "Could not check the previous booking lights. Please try again." : "Please wait for the previous booking's light handover before switching on." }), {
            status: previousError ? 500 : 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      // Capture each player's category rate before operating the relay. Shared
      // games use both rates; a manual switch-on uses only the admin payer's.
      const lightRates = await bookingLightRates(supabase, booking as any, standardFeePerHour, manual ? manualMemberId : undefined);

      // Get shelly auth key from club_secrets
      const { data: secretsData } = clubId ? await supabase.from("club_secrets").select("shelly_auth_key, ble_fallback_enabled").eq("club_id", clubId).maybeSingle() : { data: null };
      const authKey = secretsData?.shelly_auth_key;

      // The phone already switched the lights on over Bluetooth because the relay
      // could not be reached over the internet: record the same session, send nothing.
      const viaBluetooth = body.via_bluetooth === true;
      if (viaBluetooth) {
        const { date: today, time: timeNow } = localDateAndTime(new Date());
        const refusal = bluetoothSwitchOnRefusal({
          fallbackEnabled: (secretsData as any)?.ble_fallback_enabled === true,
          bookingInProgress: bookingInProgress(booking as any, today, timeNow),
        });
        if (refusal) {
          return new Response(JSON.stringify({ error: refusal.error }), {
            status: refusal.status, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const { data: existing } = await supabase.from("light_sessions").select("id").eq("booking_id", bookingId).eq("status", "active").limit(1);
        if (existing && existing.length > 0) {
          return new Response(
            JSON.stringify({ result: "lights_on", session_id: existing[0].id, relay_detail: "bluetooth (already recorded)" }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
      }
      if (!courtInfo?.relay_device_id) {
        return new Response(JSON.stringify({ error: "No Shelly device ID configured for this court" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!authKey && !viaBluetooth) {
        return new Response(JSON.stringify({ error: "No Shelly cloud key configured for this club" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let shellyResult = viaBluetooth ? "bluetooth" : "";
      let relayOffAt: string | null = null;
      if (!viaBluetooth) try {
        const remainingSec = bookingRemainingSeconds(booking.date, booking.end_time);
        relayOffAt = relayTimerOffAt(Date.now(), remainingSec);
        shellyResult = await setShellyRelay({
          server: (courtInfo as any).relay_server,
          authKey,
          deviceId: courtInfo.relay_device_id,
          channel: (courtInfo as any).relay_channel,
          turn: "on",
          toggleAfterSeconds: remainingSec,
        });
        // Set the device's auto-off timer so the Shelly turns itself off
        // at the end of the booking even if our cron misses the window.
        await setShellyAutoOff({
          server: (courtInfo as any).relay_server,
          authKey,
          deviceId: courtInfo.relay_device_id,
          channel: (courtInfo as any).relay_channel,
          delaySeconds: remainingSec,
        });
      } catch (e: any) {
        console.error("Shelly turn_on failed:", e);
        // `relay_unreachable` lets the phone fall back to Bluetooth at the court.
        return new Response(JSON.stringify({ error: e.message || "Shelly did not confirm the lights switched on", code: "relay_unreachable" }), {
          status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Mark lights_requested
      // A player switching the lights on after an arrival-check switch-off keeps them on.
      // A manual admin switch-on leaves the booker's own lights choice as it was.
      await supabase.from("bookings").update(manual ? { no_show_lights_off_at: null } : { lights_requested: true, no_show_lights_off_at: null }).eq("id", bookingId);

      // Create the session
      const { data: newSession, error: insErr } = await supabase
        .from("light_sessions")
        .insert({
          booking_id: bookingId,
          court_id: booking.court_id,
          user_id: userId,
          club_id: clubId,
          fee_per_hour: lightRates.booker,
          opponent_fee_per_hour: lightRates.opponent,
          status: "active",
          manual_by_member_id: manualMemberId,
          relay_off_at: relayOffAt,
        })
        .select("id")
        .single();

      if (insErr) {
        return new Response(JSON.stringify({ error: insErr.message }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({ result: "lights_on", session_id: newSession.id, relay_detail: shellyResult }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── terminate / transfer require session_id ──
    const sessionId = body.session_id;

    if (!sessionId) {
      return new Response(JSON.stringify({ error: "session_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch the active session (use service role to ensure we can read it)
    const { data: session, error: sessErr } = await supabase
      .from("light_sessions")
      .select("*, courts(name, relay_device_id, relay_server, relay_channel, club_id)")
      .eq("id", sessionId)
      .eq("status", "active")
      .maybeSingle();

    // The owner ends or moves their own session; a club admin may switch anyone's lights off.
    let sessionAllowed = !!session && session.user_id === userId;
    if (session && !sessionAllowed) {
      const { data: endAdmin } = await supabase.rpc("is_club_admin", { _user_id: userId, _club_id: session.club_id });
      sessionAllowed = mayEndSession(session.user_id, userId, !!endAdmin, action);
    }

    // Ending a session that already ended (e.g. the booking's own switch-off ran a
    // moment earlier) is not an error: report what was charged, switch and charge nothing.
    if (!sessErr && !session && action === "terminate") {
      const { data: ended } = await supabase
        .from("light_sessions")
        .select("user_id, club_id, status, fee_charged, duration_minutes")
        .eq("id", sessionId)
        .maybeSingle();
      if (ended && ended.status !== "active") {
        let endedAllowed = ended.user_id === userId;
        if (!endedAllowed) {
          const { data: endedAdmin } = await supabase.rpc("is_club_admin", { _user_id: userId, _club_id: ended.club_id });
          endedAllowed = !!endedAdmin;
        }
        if (endedAllowed) {
          return new Response(JSON.stringify({
            result: "already_ended",
            fee_charged: Number(ended.fee_charged) || 0,
            duration_minutes: ended.duration_minutes || 0,
          }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }
    }

    if (sessErr || !session || !sessionAllowed) {
      return new Response(JSON.stringify({ error: "This light session has already ended. The lights are off." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const court = (session as any).courts;
    const courtClubId = court?.club_id;
    const { data: courtSecrets } = courtClubId ? await supabase.from("club_secrets").select("shelly_auth_key").eq("club_id", courtClubId).maybeSingle() : { data: null };
    const authKey = courtSecrets?.shelly_auth_key;

    // Turn off lights on current court
    if (court?.relay_device_id && authKey) {
      try {
        await setShellyRelay({ server: court.relay_server, authKey, deviceId: court.relay_device_id, channel: court.relay_channel, turn: "off" });
        // Reset auto-off so a future manual toggle doesn't inherit an old delay.
        await clearShellyAutoOff({ server: court.relay_server, authKey, deviceId: court.relay_device_id, channel: court.relay_channel });
      } catch (e) {
        console.error("Failed to turn off relay:", e);
      }
    }

    // Close session and calculate each player's charge from the rates captured
    // when the session started, never from rates edited later.
    const now = new Date();
    const startedAt = new Date(session.started_at);
    const durationMinutes = Math.max(1, Math.round((now.getTime() - startedAt.getTime()) / 60000));
    const feePerHour = Number(session.fee_per_hour) || 0;
    const { data: bookingData } = await supabase
      .from("bookings")
      .select("light_fee_split, club_member_id, opponent_member_id, user_id, opponent_id, date, start_time, court_id")
      .eq("id", session.booking_id)
      .maybeSingle();
    const feeSplit = canonicalLightFeeSplit((bookingData as any)?.light_fee_split);
    const opponentMemberId = (bookingData as any)?.opponent_member_id;
    const charges = lightSessionCharges({
      durationMinutes,
      bookerFeePerHour: feePerHour,
      opponentFeePerHour: session.opponent_fee_per_hour,
      feeSplit,
      hasOpponent: !!opponentMemberId,
    });
    const feeCharged = charges.total;

    await supabase
      .from("light_sessions")
      .update({
        ended_at: now.toISOString(),
        duration_minutes: durationMinutes,
        fee_charged: feeCharged,
        status: "completed",
      })
      .eq("id", sessionId);

    // Prevent the scheduled sweep from auto-turning the lights back on for the
    // remainder of this booking. Only clear on "terminate" — a "transfer"
    // immediately opens a fresh session on the target court, so the booking
    // should keep its lights_requested flag intact.
    if (action === "terminate" && session.booking_id) {
      await supabase
        .from("bookings")
        .update({ lights_requested: false })
        .eq("id", session.booking_id);
    }

    // Deduct fee from member credit (with split support)
    if (feeCharged > 0) {
      // Check if this booking belongs to a club event with attendee splitting
      // Check if this booking belongs to a club event:
      // - "attendees" split → database trigger handles distribution, skip here
      // - "none" split → club covers fees, no one is charged, skip here
      let isEventSplit = false;
      // The booking must belong to the event itself (never just the same court and
      // start time): "attendees" waits for the organiser's attendance, "none" is free.
      if (bookingData && session.booking_id) {
        const { data: eventSplit } = await supabase.rpc("booking_event_light_split", { _booking_id: session.booking_id });
        isEventSplit = eventSplit === "attendees" || eventSplit === "none";
      }

      if (session.manual_by_member_id) {
        await supabase.from("member_credit_transactions").insert(
          manualLightCharge(session as any, feeCharged, durationMinutes, court?.name || `Court ${session.court_id}`, now.toISOString()),
        );
      } else if (!isEventSplit) {
        if (feeSplit === "shared" && opponentMemberId) {
          const bookerMemberId = (bookingData as any)?.club_member_id;

          if (charges.booker > 0) await supabase.from("member_credit_transactions").insert({
            user_id: session.user_id,
            club_id: session.club_id,
            club_member_id: bookerMemberId || null,
            amount: charges.booker,
            type: "credit",
            method: "system",
            status: "confirmed",
            confirmed_at: now.toISOString(),
            description: `Court lights (50%) – ${durationMinutes}min on ${court?.name || `Court ${session.court_id}`}`,
            reference: session.booking_id,
          });

          let opponentUserId = (bookingData as any)?.opponent_id;
          if (!opponentUserId) {
            const { data: oppMember } = await supabase
              .from("club_members")
              .select("user_id")
              .eq("id", opponentMemberId)
              .maybeSingle();
            opponentUserId = oppMember?.user_id;
          }

          if (charges.opponent > 0) await supabase.from("member_credit_transactions").insert({
            user_id: opponentUserId || session.user_id,
            club_id: session.club_id,
            club_member_id: opponentMemberId,
            amount: charges.opponent,
            type: "credit",
            method: "system",
            status: "confirmed",
            confirmed_at: now.toISOString(),
            description: `Court lights (50%) – ${durationMinutes}min on ${court?.name || `Court ${session.court_id}`}`,
            reference: session.booking_id,
          });
        } else {
          const bookerMemberId = (bookingData as any)?.club_member_id;
          await supabase.from("member_credit_transactions").insert({
            user_id: session.user_id,
            club_id: session.club_id,
            club_member_id: bookerMemberId || null,
            amount: feeCharged,
            type: "credit",
            method: "system",
            status: "confirmed",
            confirmed_at: now.toISOString(),
            description: `Court lights – ${durationMinutes}min on ${court?.name || `Court ${session.court_id}`}`,
            reference: session.booking_id,
          });
        }
      }
      // else: event split — trigger handles fee distribution
      await sponsorFreeLights(supabase, sessionId, session.booking_id, now);
    }

    // If transfer, start new session on target court
    if (action === "transfer") {
      const targetCourtId = body.target_court_id;
      if (!targetCourtId) {
        return new Response(JSON.stringify({ error: "target_court_id required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Get target court info
      const { data: targetCourt } = await supabase
        .from("courts")
        .select("id, relay_device_id, relay_server, relay_channel, club_id")
        .eq("id", targetCourtId)
        .maybeSingle();

      if (!targetCourt) {
        return new Response(JSON.stringify({ error: "Target court not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Cross-tenant guard: target court must belong to the same club as the active session
      if (targetCourt.club_id !== session.club_id) {
        return new Response(JSON.stringify({ error: "Target court is not in your club" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const targetClubId = targetCourt?.club_id;
      const { data: targetSecrets } = targetClubId ? await supabase.from("club_secrets").select("shelly_auth_key").eq("club_id", targetClubId).maybeSingle() : { data: null };
      const targetAuthKey = targetSecrets?.shelly_auth_key;

      // Turn on lights on target court
      if (targetCourt.relay_device_id && targetAuthKey) {
        await setShellyRelay({ server: targetCourt.relay_server, authKey: targetAuthKey, deviceId: targetCourt.relay_device_id, channel: (targetCourt as any).relay_channel, turn: "on" });
      }

      // Update booking to new court
      await supabase
        .from("bookings")
        .update({ court_id: targetCourtId })
        .eq("id", session.booking_id);

      // Create new light session on target court
      await supabase.from("light_sessions").insert({
        booking_id: session.booking_id,
        court_id: targetCourtId,
        user_id: userId,
        club_id: session.club_id,
        fee_per_hour: feePerHour,
        opponent_fee_per_hour: session.opponent_fee_per_hour,
        status: "active",
      });

      return new Response(
        JSON.stringify({
          result: "transferred",
          old_court: session.court_id,
          new_court: targetCourtId,
          fee_charged: feeCharged,
          duration_minutes: durationMinutes,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        result: "terminated",
        fee_charged: feeCharged,
        duration_minutes: durationMinutes,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // ── Scheduled mode: check all courts ──
  const internalSecret = req.headers.get("x-internal-secret");
  const { data: secretRow } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "lights_private_internal_secret")
    .maybeSingle();

  if (!secretRow || secretRow.value !== internalSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const now = new Date();
    const { date: todayStr, time: currentTimeStr } = localDateAndTime(now);

    // Arrival check (only courts a club has ticked): bookings where nobody arrived
    // in time are marked / released here, so the sweep below switches their lights
    // off and charges only the minutes used. Never blocks the normal sweep.
    try {
      const { error: noShowErr } = await supabase.rpc("process_booking_no_shows");
      if (noShowErr) console.warn("process_booking_no_shows:", noShowErr.message);
    } catch (e) {
      console.warn("process_booking_no_shows failed:", (e as Error).message);
    }

    // Load every court — including ones without a physical Shelly relay, so we
    // can still close light sessions (and charge fees) when their booking has
    // ended. Courts without a relay simply skip the hardware call.
    const { data: courts, error: courtsErr } = await supabase
      .from("courts")
      .select("id, name, relay_device_id, relay_server, relay_channel, club_id, clubs(light_fee_per_hour)");

    if (courtsErr) throw courtsErr;
    if (!courts || courts.length === 0) {
      return new Response(
        JSON.stringify({ message: "No courts configured" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch all club secrets for courts that have clubs
    const clubIds = [...new Set(courts.map((c: any) => c.club_id).filter(Boolean))];
    const { data: allSecrets } = clubIds.length > 0
      ? await supabase.from("club_secrets").select("club_id, shelly_auth_key").in("club_id", clubIds)
      : { data: [] };
    const secretsMap = new Map<string, string>();
    for (const s of (allSecrets || [])) {
      if (s.shelly_auth_key) secretsMap.set(s.club_id, s.shelly_auth_key);
    }

    const courtIds = courts.map((c: any) => c.id);

    // Get today's active bookings and champs matches.
    // Note: we deliberately do NOT filter bookings by lights_requested here.
    // Once an active light_session exists for a court (created either by an
    // automatic on-trigger or a manual turn_on), the booking that covers the
    // current time is what tells us whether the session should still be
    // running. Otherwise sessions started manually on bookings that never
    // flagged lights_requested would never be closed automatically.
    const [{ data: bookings, error: bookErr }, { data: champsMatches, error: champsErr }, { data: activeSessions, error: sessErr }] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, court_id, date, start_time, end_time, user_id, lights_requested, club_member_id, opponent_member_id")
        .eq("date", todayStr)
        .eq("status", "active")
        // Lights were switched off because nobody arrived: no longer keeps the lights on.
        .is("no_show_lights_off_at", null)
        .in("court_id", courtIds)
        .returns<{ id: string; court_id: string; date: string; start_time: string; end_time: string; user_id: string; lights_requested: boolean; club_member_id: string | null; opponent_member_id: string | null }[]>(),
      supabase
        .from("club_champs_matches")
        .select("id, court_id, scheduled_time")
        .eq("scheduled_date", todayStr)
        .eq("status", "scheduled")
        .in("court_id", courtIds),
      supabase
        .from("light_sessions")
        .select("id, booking_id, court_id, user_id, started_at, status, club_id, fee_per_hour, opponent_fee_per_hour, manual_by_member_id, relay_confirmed_at, relay_retry_count, relay_off_at")
        .eq("status", "active"),
    ]);

    if (bookErr) throw bookErr;
    if (champsErr) throw champsErr;
    if (sessErr) throw sessErr;

    const activeSessionMap = new Map<number, any>();
    for (const s of (activeSessions || [])) {
      activeSessionMap.set(s.court_id, s);
    }

    const results: any[] = [];

    for (const court of courtMoveOrder(courts, activeSessions || [], bookings || [])) {
      const authKey = court.club_id ? secretsMap.get(court.club_id) : undefined;
      const feePerHour = Number((court as any).clubs?.light_fee_per_hour) || 0;
      const hasRelay = !!court.relay_device_id && !!authKey;

      const courtBookings = (bookings || []).filter((b: any) => b.court_id === court.id);
      const courtChamps = (champsMatches || []).filter((m: any) => m.court_id === court.id);


      // Find the active booking that covers the current time
      const activeBooking = courtBookings.find((b: any) => {
        const start = b.start_time.slice(0, 5);
        const end = b.end_time.slice(0, 5);
        return currentTimeStr >= start && currentTimeStr < end;
      });

      const hasActiveChamps = courtChamps.some((m: any) => {
        if (!m.scheduled_time) return false;
        const start = m.scheduled_time.slice(0, 5);
        const startMin = parseInt(start.split(":")[0]) * 60 + parseInt(start.split(":")[1]);
        const endMin = startMin + 30;
        const endStr = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
        return currentTimeStr >= start && currentTimeStr < endStr;
      });

      // Auto-on only when the booker opted in (lights_requested). Champs matches
      // always auto-on. Auto-off (below) runs regardless so manually started
      // sessions still close when their booking ends.
      const autoOnWanted = (!!activeBooking && activeBooking.lights_requested === true) || hasActiveChamps;
      const shouldBeOn = !!activeBooking || hasActiveChamps; // for off-decision
      let existingSession = activeSessionMap.get(court.id);
      const deviceId = court.relay_device_id;

      const closeSession = async (session: any, closeAt: Date, switchOff: boolean, visibleHandover = false) => {
        let shellyResult = "no-relay";
        const moved = (bookings || []).some((b: any) => b.id === session.booking_id && b.court_id !== court.id);
        if (moved && switchOff && deviceId && !authKey) throw new Error("The club light connection must be restored before transferring courts");
        if (visibleHandover && deviceId && !authKey) throw new Error("The club light connection must be restored before handing over bookings");
        if (hasRelay && switchOff) {
          shellyResult = await setShellyRelay({ server: court.relay_server, authKey: authKey!, deviceId: deviceId!, channel: (court as any).relay_channel, turn: "off" });
          if (visibleHandover) {
            await confirmLightHandoverOff({
              readState: () => readRelayState({ server: normalizeShellyServer(court.relay_server), authKey: authKey!, deviceId: deviceId!, channel: Number((court as any).relay_channel ?? 0), pace: paceShellyCommand }),
            });
          }
          if (moved) {
            const state = await readRelayState({ server: normalizeShellyServer(court.relay_server), authKey: authKey!, deviceId: deviceId!, channel: Number((court as any).relay_channel ?? 0), pace: paceShellyCommand });
            if (!courtMoveOffConfirmed(state)) throw new Error("Waiting for the old court lights to confirm off before changing courts");
          }
          await clearShellyAutoOff({
            server: court.relay_server,
            authKey: authKey!,
            deviceId: deviceId!,
            channel: (court as any).relay_channel,
          });
        }

        const startedAt = new Date(session.started_at);
        const durationMinutes = Math.max(1, Math.round((closeAt.getTime() - startedAt.getTime()) / 60000));
        const { data: bookingData } = await supabase
          .from("bookings")
          .select("light_fee_split, club_member_id, opponent_member_id, user_id, opponent_id, start_time, court_id")
          .eq("id", session.booking_id)
          .maybeSingle();
        const feeSplit = canonicalLightFeeSplit((bookingData as any)?.light_fee_split);
        const opponentMemberId = (bookingData as any)?.opponent_member_id;
        const charges = lightSessionCharges({
          durationMinutes,
          bookerFeePerHour: session.fee_per_hour,
          opponentFeePerHour: session.opponent_fee_per_hour,
          feeSplit,
          hasOpponent: !!opponentMemberId,
        });
        const feeCharged = charges.total;

        const { error: closeError } = await supabase.from("light_sessions").update({
          ended_at: closeAt.toISOString(),
          duration_minutes: durationMinutes,
          fee_charged: feeCharged,
          status: "completed",
        }).eq("id", session.id);
        if (closeError) throw closeError;
        activeSessionMap.delete(court.id);

        if (feeCharged > 0) {
          let isEventSplit = false;
          // The booking must belong to the event itself (never just the same court and
          // start time): "attendees" waits for the organiser's attendance, "none" is free.
          if (bookingData && session.booking_id) {
            const { data: eventSplit } = await supabase.rpc("booking_event_light_split", { _booking_id: session.booking_id });
            isEventSplit = eventSplit === "attendees" || eventSplit === "none";
          }

          if (session.manual_by_member_id) {
            await supabase.from("member_credit_transactions").insert(
              manualLightCharge(session, feeCharged, durationMinutes, court.name, now.toISOString()),
            );
          } else if (!isEventSplit) {
            if (feeSplit === "shared" && opponentMemberId) {
              const bookerMemberId = (bookingData as any)?.club_member_id;

              if (charges.booker > 0) await supabase.from("member_credit_transactions").insert({
                user_id: session.user_id,
                club_id: session.club_id,
                club_member_id: bookerMemberId || null,
                amount: charges.booker,
                type: "credit",
                method: "system",
                status: "confirmed",
                confirmed_at: now.toISOString(),
                description: `Court lights (50%) – ${durationMinutes}min on ${court.name}`,
                reference: session.booking_id,
              });

              let opponentUserId = (bookingData as any)?.opponent_id;
              if (!opponentUserId) {
                const { data: oppMember } = await supabase
                  .from("club_members")
                  .select("user_id")
                  .eq("id", opponentMemberId)
                  .maybeSingle();
                opponentUserId = oppMember?.user_id;
              }

              if (charges.opponent > 0) await supabase.from("member_credit_transactions").insert({
                user_id: opponentUserId || session.user_id,
                club_id: session.club_id,
                club_member_id: opponentMemberId,
                amount: charges.opponent,
                type: "credit",
                method: "system",
                status: "confirmed",
                confirmed_at: now.toISOString(),
                description: `Court lights (50%) – ${durationMinutes}min on ${court.name}`,
                reference: session.booking_id,
              });
            } else {
              const bookerMemberId = (bookingData as any)?.club_member_id;
              await supabase.from("member_credit_transactions").insert({
                user_id: session.user_id,
                club_id: session.club_id,
                club_member_id: bookerMemberId || null,
                amount: feeCharged,
                type: "credit",
                method: "system",
                status: "confirmed",
                confirmed_at: now.toISOString(),
                description: `Court lights – ${durationMinutes}min on ${court.name}`,
                reference: session.booking_id,
              });
            }
          }
          await sponsorFreeLights(supabase, session.id, session.booking_id, now);
        }

        return { shellyResult, feeCharged, durationMinutes };
      };

      const sessionBooking = existingSession
        ? courtBookings.find((b: any) => b.id === existingSession.booking_id) || null
        : null;
      const handover = existingSession
        ? lightSessionHandover({
            existingBookingId: existingSession.booking_id,
            activeBooking: activeBooking || null,
            existingBooking: sessionBooking,
            today: todayStr,
            timeNow: currentTimeStr,
            now,
          })
        : null;

      try {
        if (handover && existingSession) {
          const closed = await closeSession(existingSession, handover.closeAt, true, autoOnWanted);
          results.push({
            court: court.name,
            action: "handover",
            status: "success",
            detail: closed.shellyResult,
            fee_charged: closed.feeCharged,
            duration_minutes: closed.durationMinutes,
          });
          existingSession = null;
        }

        if (autoOnWanted && !existingSession) {
          if (activeBooking && courtMovePending(activeBooking.id, court.id, activeSessionMap.values())) {
            results.push({ court: court.name, action: "on", status: "waiting_for_old_court" });
            continue;
          }
          const lightRates = activeBooking
            ? await bookingLightRates(supabase, activeBooking, feePerHour)
            : { booker: feePerHour, opponent: null };

          // Turn ON and create light session. If the court has no physical
          // relay configured (or no Shelly auth key), we still create the
          // session so usage / billing is tracked.
          let shellyResult = "no-relay";
          let relayOk = true;
          let relayOffAt: string | null = null;
          if (hasRelay) {
            const remainingSec = activeBooking ? bookingRemainingSeconds(activeBooking.date, activeBooking.end_time) : undefined;
            relayOffAt = relayTimerOffAt(Date.now(), remainingSec);
            shellyResult = await setShellyRelay({ server: court.relay_server, authKey: authKey!, deviceId: deviceId!, channel: (court as any).relay_channel, turn: "on", toggleAfterSeconds: remainingSec });
            // Use the device's auto-off timer so the Shelly turns itself off at
            // the end of the booking even if our cron misses the turn-off window.
            if (activeBooking && typeof remainingSec === "number") {
              await setShellyAutoOff({
                server: court.relay_server,
                authKey: authKey!,
                deviceId: deviceId!,
                channel: (court as any).relay_channel,
                delaySeconds: remainingSec,
              });
            }
          }

          if (activeBooking) {
            await supabase.from("light_sessions").insert({
              booking_id: activeBooking.id,
              court_id: court.id,
              user_id: activeBooking.user_id,
              club_id: court.club_id,
              fee_per_hour: lightRates.booker,
              opponent_fee_per_hour: lightRates.opponent,
              status: "active",
              relay_off_at: relayOffAt,
            });
          }

          results.push({
            court: court.name,
            action: "on",
            status: relayOk ? "success" : "error",
            detail: shellyResult,
            session_created: !!activeBooking,
          });
        } else if (!shouldBeOn && existingSession) {
          const closeAt = endedBookingCloseAt(sessionBooking, todayStr, currentTimeStr, now) ?? now;
          const closed = await closeSession(existingSession, closeAt, true);
          results.push({
            court: court.name,
            action: "off",
            status: "success",
            detail: closed.shellyResult,
            fee_charged: closed.feeCharged,
            duration_minutes: closed.durationMinutes,
          });
        } else if (autoOnWanted && existingSession) {
          // Shelly Cloud acknowledges delivery, not actuation (Wi-Fi may be down).
          // Until the relay itself has reported "on" once, read it back each
          // minute and re-send the switch-on; after that, stop checking.
          if (hasRelay && !existingSession.relay_confirmed_at) {
            const state = await readRelayState({
              server: normalizeShellyServer(court.relay_server),
              authKey: authKey!,
              deviceId: deviceId!,
              channel: Number((court as any).relay_channel ?? 0),
              pace: paceShellyCommand,
            });
            const step = relayConfirmAction(state);
            if (step === "confirm") {
              await supabase.from("light_sessions").update({ relay_confirmed_at: new Date().toISOString() }).eq("id", existingSession.id);
              results.push({ court: court.name, action: "on", status: "confirmed" });
            } else if (step === "resend") {
              const remainingSec = activeBooking ? bookingRemainingSeconds(activeBooking.date, activeBooking.end_time) : undefined;
              await supabase.from("light_sessions").update({ relay_retry_count: Number(existingSession.relay_retry_count ?? 0) + 1, relay_off_at: relayTimerOffAt(Date.now(), remainingSec) }).eq("id", existingSession.id);
              const detail = await setShellyRelay({ server: court.relay_server, authKey: authKey!, deviceId: deviceId!, channel: (court as any).relay_channel, turn: "on", toggleAfterSeconds: remainingSec });
              results.push({ court: court.name, action: "on", status: "resent", online: state.online, detail });
            } else {
              results.push({ court: court.name, action: "on", status: "unconfirmed" });
            }
          } else if (
            hasRelay && activeBooking && existingSession.booking_id === activeBooking.id
            && relayTimerNeedsExtending(existingSession.relay_off_at, Date.now(), bookingRemainingSeconds(activeBooking.date, activeBooking.end_time))
          ) {
            // The booking was lengthened (the next slot was added to it) after the
            // switch-on: the relay's own timer still fires at the old end. Send the
            // switch-on again so the timer runs to the new end; this also brings the
            // lights back if the old timer has already switched them off.
            const remainingSec = bookingRemainingSeconds(activeBooking.date, activeBooking.end_time);
            const detail = await setShellyRelay({ server: court.relay_server, authKey: authKey!, deviceId: deviceId!, channel: (court as any).relay_channel, turn: "on", toggleAfterSeconds: remainingSec });
            // Read the relay back next minute, as after any switch-on.
            await supabase.from("light_sessions").update({ relay_off_at: relayTimerOffAt(Date.now(), remainingSec), relay_confirmed_at: null }).eq("id", existingSession.id);
            results.push({ court: court.name, action: "on", status: "extended", detail });
          } else {
            results.push({ court: court.name, action: "on", status: "already_active" });
          }
        } else {
          // Either no booking, or booking doesn't want auto-on. Nothing to do.
          results.push({ court: court.name, action: "idle", status: "ok" });
        }
      } catch (relayErr: any) {
        results.push({
          court: court.name,
          device: deviceId,
          action: autoOnWanted ? "on" : "off",

          status: "error",
          detail: relayErr.message,
        });
      }
    }

    return new Response(JSON.stringify({ results }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("Court lights error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
