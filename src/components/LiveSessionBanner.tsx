import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import { resolveBleMac } from "@/lib/shelly-ble-mac";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useMyBookings } from "@/hooks/use-data";
import { useMyClub, useIsClubAdmin } from "@/hooks/use-club";
import { useOfflineDevices } from "@/hooks/use-offline-devices";
import { mainDoorOffline } from "@/lib/offline-devices";
import { useDoorProximity } from "@/hooks/use-door-proximity";
import { useClubSecrets } from "@/hooks/use-club-secrets";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";
import { isGameOn } from "@/lib/bookings/end-game";
import { EndGameSheet } from "@/components/EndGameSheet";
import { ChangeCourtSheet, LightsOffSheet, PlayingCard, usePlayingCardPlace } from "@/components/PlayingCard";
import { useClubCurrency } from "@/hooks/use-currency";
import { useMemberBookingRules } from "@/hooks/use-booking-category-rules";
import { memberLightFeePerHour } from "@/lib/bookings/category-rules";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { isPeakSlot } from "@/lib/peak-hours";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Zap, ZapOff, ArrowRightLeft, Lightbulb, X, DoorOpen } from "lucide-react";
import { triggerShellyDoor } from "@/lib/shelly-door";
import { triggerShellyLights, LIGHTS_BLE_DONE, shouldAutoBluetoothLights } from "@/lib/shelly-lights";
import { offerBleRetry } from "@/lib/ble-retry-toast";
import { useMemberContext } from "@/contexts/MemberContext";
import { markDoorOpened, wasDoorOpenedForBooking } from "@/lib/door-open-state";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { useHasCapability } from "@/hooks/use-club-capabilities";
import { courtHasLightDevice } from "@/lib/devices";




import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { toast } from "sonner";
import { functionErrorMessage } from "@/lib/function-error";
import { motion, AnimatePresence } from "framer-motion";

type ClubLightsConfig = {
  id?: string;
  light_fee_per_hour?: number | null;
  lights_integration_enabled?: boolean | null;
};

type BookingForLights = {
  id: string;
  court_id: number;
  date: string;
  start_time: string;
  end_time: string;
  status: string;
  club_member_id?: string | null;
  guest_name?: string | null;
  opponent_name?: string | null;
};

type LightSession = {
  id: string;
  booking_id: string | null;
  court_id: number;
  started_at: string;
  fee_per_hour: number | null;
  status: string;
};

/** The club's lights go on by themselves when a booking starts, within a minute or so. Only after this long are they really off. */
const LIGHTS_COME_ON_MS = 2 * 60 * 1000;

const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function LiveSessionBanner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: myBookings } = useMyBookings();
  const { data: clubData } = useMyClub();
  const club = clubData?.club as ClubLightsConfig | undefined;
  const lightFeePerHour = club?.light_fee_per_hour ?? 0;
  const lightsIntegrationEnabled = !!club?.lights_integration_enabled;
  const { data: clubSecrets } = useClubSecrets(club?.id);
  const accessType = (clubSecrets as any)?.access_control_type;
  const flussEnabled = accessType === "remote_trigger";
  const shellyEnabled = accessType === "shelly_relay";
  const accessGate = useMemberAccessGate();
  const accessControlOn = useHasCapability("access_control", club?.id);
  const isClubAdminUser = useIsClubAdmin();
  const doorProximity = useDoorProximity({
    enabled: accessControlOn && !!(club as any)?.door_geofence_enabled,
    latitude: (club as any)?.door_latitude ?? null,
    longitude: (club as any)?.door_longitude ?? null,
    radiusM: (club as any)?.door_geofence_radius_m ?? 150,
  });
  const nearDoor = doorProximity.allowed || isClubAdminUser;
  const doorEnabled = accessControlOn && (flussEnabled || shellyEnabled) && !accessGate.isBlocked("door");
  const { activeMember } = useMemberContext();

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [actionLoading, setActionLoading] = useState(false);
  const [doorLoading, setDoorLoading] = useState(false);
  // Connection watcher: tell the member up front when the door switch is not connected.
  const { data: offlineDevices } = useOfflineDevices(club?.id);
  const doorNotConnected = mainDoorOffline(offlineDevices);
  const [transferOpen, setTransferOpen] = useState<string | null>(null);
  const [confirmEndOpen, setConfirmEndOpen] = useState<string | null>(null);
  const [endingGame, setEndingGame] = useState(false);


  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Active light sessions
  const { data: activeSessions = [], refetch: refetchSessions } = useQuery<LightSession[]>({
    // Only this club's sessions: a login that belongs to several clubs must not see another club's lights here.
    queryKey: ["live-light-sessions", user?.id, club?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("light_sessions")
        .select("id, booking_id, court_id, started_at, fee_per_hour, status")
        .eq("user_id", user!.id)
        .eq("club_id", club!.id)
        .eq("status", "active");
      if (error) throw error;
      return (data || []) as LightSession[];
    },
    enabled: !!user && !!club?.id,
    refetchInterval: 30000,
  });

  // Courts list
  const clubId = club?.id;
  const { data: courtsData } = useQuery({
    // Under its own key: the pages keep the same list without the light switches, and either one would replace the other.
    queryKey: ["courts-list", clubId, "lights"],
    queryFn: async () => {
      let q = supabase.from("courts").select("id, name, relay_device_id, relay_ble_mac, relay_channel").eq("is_external", false).order("id");
      if (clubId) q = q.eq("club_id", clubId);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as { id: number; name: string; relay_device_id: string | null; relay_ble_mac: string | null; relay_channel: number | null }[];
    },
    enabled: !!clubId,
  });
  // A court outside the list above (e.g. an external court) is named from its own record:
  // members know a court by its club name, never by the internal record number.
  const unlistedCourtIds = [...new Set([...activeSessions.map((s) => s.court_id), ...((myBookings || []) as BookingForLights[]).filter((b) => b.date === format(now, "yyyy-MM-dd")).map((b) => b.court_id)])]
    .filter((id) => id != null && !!courtsData && !courtsData.some((c) => c.id === id))
    .sort((a, b) => a - b);
  const { data: unlistedCourts } = useQuery({
    queryKey: ["courts-names-by-id", unlistedCourtIds],
    queryFn: async () => {
      const { data, error } = await supabase.from("courts").select("id, name").in("id", unlistedCourtIds);
      if (error) throw error;
      return (data || []) as { id: number; name: string }[];
    },
    enabled: unlistedCourtIds.length > 0,
  });
  const getCourtName = (id: number) =>
    courtsData?.find((c) => c.id === id)?.name || unlistedCourts?.find((c) => c.id === id)?.name || "Court";

  // Find the booking to prompt for: from 15 min before start until end_time.
  // This lets members open the door on arrival, before their slot begins.
  const todayStr = format(now, "yyyy-MM-dd");
  const PRE_WINDOW_MS = 15 * 60 * 1000;
  const currentBooking = ((myBookings || []) as BookingForLights[]).find((b) => {
    if (b.status !== "active" || b.date !== todayStr) return false;
    const start = new Date(`${b.date}T${b.start_time}`);
    const end = new Date(`${b.date}T${b.end_time}`);
    return now.getTime() >= start.getTime() - PRE_WINDOW_MS && now <= end;
  });

  // Has the booking actually started (used to gate the lights UI, which must
  // only appear once play begins — not during the 15-min pre-arrival window)?
  const bookingHasStarted = !!currentBooking &&
    now >= new Date(`${currentBooking.date}T${currentBooking.start_time}`);

  const activeSession = activeSessions.find(
    (s) => currentBooking && s.booking_id === currentBooking.id
  );
  // An ordinary booking can be linked to a tournament game, which can't be ended early. Until that is known, or when it can't be read, the lights can still be switched off.
  const { data: isTournamentGame = true } = useQuery({
    queryKey: ["booking-has-champ-match", currentBooking?.id],
    queryFn: async () => {
      const { data, error } = await fromExt("club_champs_matches").select("id").eq("booking_id", currentBooking!.id).limit(1);
      if (error) throw error;
      return (data || []).length > 0;
    },
    enabled: !!activeSession && !!currentBooking,
  });

  // If there's an active session without a matching current booking (orphan), still show it
  const orphanSession = !activeSession && activeSessions.length > 0 ? activeSessions[0] : null;
  // Clubs without lights integration (e.g. Nelspruit) never show a lights session.
  const displaySession = lightsIntegrationEnabled ? (activeSession || orphanSession) : null;
  const memberPilot = isRiversideMemberPilot(club as Parameters<typeof isRiversideMemberPilot>[0]);
  // Only when this specific court has a configured light relay, and once the lights have had time to go on by themselves.
  const courtHasLights = !!currentBooking && courtHasLightDevice(
    lightsIntegrationEnabled,
    courtsData?.find((c) => c.id === currentBooking.court_id),
  );
  const lightsNotOn = !!currentBooking && !displaySession && courtHasLights
    && now.getTime() >= new Date(`${currentBooking.date}T${currentBooking.start_time}`).getTime() + (memberPilot ? LIGHTS_COME_ON_MS : 0);
  // Hiding it before the game must not hide that the lights stayed off.
  const promptKey = displaySession ? `session:${displaySession.id}` : currentBooking ? `${lightsNotOn ? "booking" : "soon"}:${currentBooking.id}` : null;

  const cardPlace = usePlayingCardPlace();
  const { format: money } = useClubCurrency();
  // Leaving the page closes its windows, so they don't open again on the next one.
  useEffect(() => { if (memberPilot && !cardPlace) { setEndingGame(false); setTransferOpen(null); setConfirmEndOpen(null); } }, [memberPilot, cardPlace]);
  const { data: memberRules } = useMemberBookingRules(memberPilot && lightsNotOn ? currentBooking?.club_member_id : null);

  // Phone apps only: when the booking asked for lights, the court's switch is
  // reported offline and nothing is lit, switch on over Bluetooth once, quietly.
  const autoLights = useRef<(() => void) | null>(null);
  const autoLightsTried = useRef<string | null>(null);
  const autoBookingId = shouldAutoBluetoothLights({
    nativeApp: Capacitor.isNativePlatform(),
    lightsIntegrationEnabled,
    bleEnabled: !!(clubSecrets as any)?.ble_fallback_enabled,
    lightsRequested: (currentBooking as any)?.lights_requested === true,
    bookingHasStarted,
    hasSession: activeSessions.some((s) => s.booking_id === currentBooking?.id),
    lightsOffline: (offlineDevices ?? []).some((d) => !d.is_main_door),
  }) ? currentBooking!.id : null;
  useEffect(() => {
    if (!autoBookingId || autoLightsTried.current === autoBookingId) return;
    autoLightsTried.current = autoBookingId;
    autoLights.current?.();
  }, [autoBookingId]);

  // Nothing to show — must have lights integration OR door access to render
  if (!lightsIntegrationEnabled && !doorEnabled) return null;

  if (!promptKey) return null;
  if (dismissedKey === promptKey) return null;


  const handleTerminate = async (sessionId: string) => {
    setActionLoading(true);
    try {
      const resp = await supabase.functions.invoke("court-lights", {
        body: { action: "terminate", session_id: sessionId },
      });
      if (resp.error) throw resp.error;
      const result = resp.data;

      // The lights were already switched off (e.g. the booking just reached its end).
      if (result?.result === "already_ended") {
        toast.success(`The lights were already switched off. R${(result?.fee_charged || 0).toFixed(2)} charged for ${result?.duration_minutes || 0} min`);
        refetchSessions();
        queryClient.invalidateQueries({ queryKey: ["my-active-light-sessions"] });
        queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
        setDismissedKey(`session:${sessionId}`);
        return;
      }

      // Also end the booking early so the "Turn On Lights" prompt stops reappearing.
      // We shorten end_time to "now" (rounded up to the next 5 minutes) without cancelling.
      // Only the booking these lights belong to: an administrator can have lights on at another court.
      if (currentBooking && activeSession?.id === sessionId) {
        try {
          const n = new Date();
          n.setSeconds(0, 0);
          const mins = n.getMinutes();
          const bump = Math.ceil((mins + 1) / 5) * 5;
          if (bump >= 60) {
            n.setHours(n.getHours() + 1);
            n.setMinutes(0);
          } else {
            n.setMinutes(bump);
          }
          const hh = String(n.getHours()).padStart(2, "0");
          const mm = String(n.getMinutes()).padStart(2, "0");
          await supabase
            .from("bookings")
            .update({ end_time: `${hh}:${mm}:00` })
            .eq("id", currentBooking.id);
        } catch (e) {
          console.warn("Failed to shorten booking on session end", e);
        }
      }

      toast.success(`Session ended. R${(result?.fee_charged || 0).toFixed(2)} charged for ${result?.duration_minutes || 0} min`);
      refetchSessions();
      for (const key of ["my-active-light-sessions", "bookings", "my-bookings"]) queryClient.invalidateQueries({ queryKey: [key] });
      queryClient.invalidateQueries({ queryKey: ["credit-transactions"] });
      setDismissedKey(`session:${sessionId}`);
    } catch (e) {
      toast.error(await functionErrorMessage(e, "Could not end the session"));
    } finally {
      setActionLoading(false);
    }
  };

  const handleTransfer = async (sessionId: string, targetCourtId: number) => {
    setActionLoading(true);
    try {
      const resp = await supabase.functions.invoke("court-lights", {
        body: { action: "transfer", session_id: sessionId, target_court_id: targetCourtId },
      });
      if (resp.error) throw resp.error;
      const result = resp.data;
      toast.success(`Transferred! R${(result?.fee_charged || 0).toFixed(2)} charged. Lights on at ${getCourtName(targetCourtId)}.`);
      refetchSessions();
      for (const key of ["my-active-light-sessions", "bookings", "my-bookings"]) queryClient.invalidateQueries({ queryKey: [key] });
      setTransferOpen(null);
    } catch (e) {
      toast.error(await functionErrorMessage(e, "Could not move the lights"));
    } finally {
      setActionLoading(false);
    }
  };

  const handleTurnOnLights = async (silent = false) => {
    if (!currentBooking || !user || !club?.id) return;
    setActionLoading(true);
    try {
      const s: any = clubSecrets || {};
      const court = courtsData?.find((c) => c.id === currentBooking.court_id);
      const res = await triggerShellyLights({
        clubId: club.id,
        bookingId: currentBooking.id,
        courtId: currentBooking.court_id,
        courtName: court?.name,
        clubMemberId: activeMember?.id ?? null,
        courtRelayBleMac: resolveBleMac(court?.relay_ble_mac, court?.relay_device_id),
        ble: {
          enabled: !!s.ble_fallback_enabled,
          password: s.shelly_ble_control_password,
          // One Shelly can switch two courts: use this court's own output.
          channel: court?.relay_channel ?? 0,
          pulseMs: 3600_000,
        },
        bookingEndsAt: new Date(`${currentBooking.date}T${currentBooking.end_time}`),
      });
      if (!silent) toast.success(res.message);
      refetchSessions();
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["live-light-sessions", user.id] });
    } catch (e) {
      if (silent) {
        console.warn("[lights] automatic Bluetooth switch-on did not succeed", e);
      } else if (!offerBleRetry(e, LIGHTS_BLE_DONE, () => refetchSessions())) {
        toast.error(errorMessage(e, "Failed to turn on lights"));
      }
    } finally {
      setActionLoading(false);
    }
  };

  autoLights.current = () => { void handleTurnOnLights(true); };

  const handleOpenDoor = async () => {
    if (!currentBooking || !club?.id) return;
    setDoorLoading(true);
    // The bar goes away. The member's card only loses its door button: the lights and End game are still needed.
    const opened = () => {
      markDoorOpened(currentBooking.id);
      if (memberPilot) setNow(new Date());
      else setDismissedKey(promptKey);
    };
    try {
      if (shellyEnabled) {
        const s: any = clubSecrets || {};
        const res = await triggerShellyDoor({
          clubId: club.id,
          doorName: "Main door",
          clubMemberId: activeMember?.id ?? null,
          ble: {
            enabled: !!s.ble_fallback_enabled,
            mac: s.shelly_door_ble_mac,
            password: s.shelly_ble_control_password,
            channel: s.shelly_door_channel,
            pulseMs: s.shelly_door_pulse_ms,
            // A magnetic lock is released by switching the relay off.
            inverted: s.shelly_door_inverted === true,
          },
        });
        toast.success(res.message || "Door opening… 🚪");
      } else {
        const resp = await supabase.functions.invoke("fluss-trigger", {
          body: { club_id: club.id, court_id: currentBooking.court_id, booking_id: currentBooking.id },
        });
        if (resp.error) throw resp.error;
        toast.success("Door opening… 🚪");
      }
      opened();
    } catch (e) {
      if (!offerBleRetry(e, "Door opened over Bluetooth 🚪", opened)) {
        toast.error(errorMessage(e, "Failed to open door"));
      }
    } finally {
      setDoorLoading(false);
    }
  };


  // Calculate elapsed time for active session

  const elapsedMin = displaySession
    ? Math.round((Date.now() - new Date(displaySession.started_at).getTime()) / 60000)
    : 0;
  const currentCost = displaySession
    ? Math.round(((elapsedMin / 60) * Number(displaySession.fee_per_hour || 0)) * 100) / 100
    : 0;

  // "Open Door" prompt rules (per user spec):
  //  • Show from 15 min before start until pressed.
  //  • If never pressed, stop showing 5 min after start.
  //  • Never show if the member already opened the door for this booking
  //    (e.g. via the always-visible dashboard tile after arriving early).
  const startMs = currentBooking
    ? new Date(`${currentBooking.date}T${currentBooking.start_time}`).getTime()
    : 0;
  const doorPromptActive =
    doorEnabled &&
    nearDoor &&
    !!currentBooking &&
    !wasDoorOpenedForBooking(currentBooking.id) &&
    now.getTime() <= startMs + 5 * 60 * 1000;

  // If nothing actionable to show (e.g. pre-booking window but door already
  // opened via the dashboard tile), don't render at all.
  if (!displaySession && !lightsNotOn && !doorPromptActive) return null;

  // Other sessions (GoBook, an event, a tournament game, a court moved to) keep the switch-off below.
  const gameOn = !!activeSession && !!currentBooking && isGameOn({ ...currentBooking, is_champ: isTournamentGame }, now.getTime());

  const endGame = endingGame && gameOn && currentBooking && (
    <EndGameSheet bookingId={currentBooking.id} about={`Today, ${currentBooking.start_time.slice(0, 5)}, ${getCourtName(currentBooking.court_id)}`}
      players={currentBooking.opponent_name ? `you or ${currentBooking.opponent_name}` : "you"} close={() => setEndingGame(false)} />
  );

  // In the member design it is a card on Home and Courts, part of the page. Every other page stays clear.
  if (memberPilot) {
    if (!cardPlace) return null;
    // Lights at another court than the booking of now are not that game's.
    const booking = orphanSession ? undefined : currentBooking;
    const courtName = getCourtName((displaySession || currentBooking)!.court_id);
    const until = booking?.end_time.slice(0, 5);
    const about = ["Today", booking?.start_time.slice(0, 5), courtName].filter(Boolean).join(", ");
    const perHour = lightsNotOn && currentBooking
      ? memberLightFeePerHour(memberRules, club, isPeakSlot(new Date(`${currentBooking.date}T12:00:00`), currentBooking.start_time, club)) : 0;
    const soFar = currentCost > 0 ? money(currentCost, 2) : null;
    return <>
      {createPortal(
        <PlayingCard moment={displaySession ? "on" : lightsNotOn ? "off" : "soon"} court={courtName} start={currentBooking?.start_time.slice(0, 5)} until={until}
          other={currentBooking?.opponent_name || currentBooking?.guest_name} minutes={elapsedMin} cost={displaySession ? soFar : perHour > 0 ? money(perHour, 2) : null}
          door={doorPromptActive ? { open: handleOpenDoor, busy: doorLoading, notConnected: doorNotConnected } : null} busy={actionLoading}
          lightsOn={() => handleTurnOnLights()} changeCourt={() => setTransferOpen(displaySession!.id)} game={gameOn}
          end={() => (gameOn ? setEndingGame(true) : setConfirmEndOpen(displaySession!.id))} hide={() => setDismissedKey(promptKey)} />, cardPlace)}
      {endGame}
      {displaySession && transferOpen === displaySession.id && <ChangeCourtSheet about={about} busy={actionLoading} close={() => setTransferOpen(null)}
        courts={(courtsData || []).filter((court) => court.id !== displaySession.court_id)} choose={(courtId) => handleTransfer(displaySession.id, courtId)} />}
      {displaySession && confirmEndOpen === displaySession.id && <LightsOffSheet about={about} endsBooking={!!activeSession} minutes={elapsedMin} cost={soFar} busy={actionLoading}
        close={() => setConfirmEndOpen(null)} off={() => { void handleTerminate(displaySession.id).then(() => setConfirmEndOpen(null)); }} />}
    </>;
  }

  return (
    <>
      {endGame}
      <AnimatePresence>
        <motion.div
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -60, opacity: 0 }}
          className="live-session-banner fixed top-0 left-0 right-0 z-[60] safe-area-top"
        >
          <div className={cn(
            "mx-2 mt-[max(0.5rem,env(safe-area-inset-top))] rounded-xl border shadow-lg backdrop-blur-md p-3",
            displaySession
              ? "bg-amber-500/15 border-amber-500/30"
              : "bg-primary/10 border-primary/30"
          )}>
            <div className="flex items-center gap-3">
              {/* Icon */}
              <div className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                displaySession ? "bg-amber-500/20" : "bg-primary/20"
              )}>
                {displaySession ? (
                  <Zap className="w-5 h-5 text-amber-500 animate-pulse" />
                ) : (
                  <Lightbulb className="w-5 h-5 text-primary" />
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                {displaySession ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">Lights Active</span>
                      <Badge variant="secondary" className="text-[9px] px-1.5 py-0 bg-amber-500/20 text-amber-700 dark:text-amber-300 border-0">
                        {getCourtName(displaySession.court_id)}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {elapsedMin} min · R{currentCost.toFixed(2)} so far
                    </p>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-semibold">
                      {bookingHasStarted ? "Playing Now" : "Booking starting soon"}
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {getCourtName(currentBooking!.court_id)}
                      {bookingHasStarted ? (courtHasLights ? " · Lights are off" : "") : ` · Starts at ${currentBooking!.start_time.slice(0, 5)}`}
                    </p>
                  </>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                {displaySession ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs gap-1"
                      disabled={actionLoading}
                      onClick={() => setTransferOpen(displaySession.id)}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-8 px-3 text-xs gap-1"
                      disabled={actionLoading}
                      onClick={() => (gameOn ? setEndingGame(true) : setConfirmEndOpen(displaySession.id))}
                    >
                      <ZapOff className="w-3.5 h-3.5" />
                      {gameOn ? "End game" : "End Session"}
                    </Button>
                  </>
                ) : lightsNotOn ? (
                  <Button
                    size="sm"
                    className="h-8 px-3 text-xs gap-1"
                    disabled={actionLoading}
                    onClick={() => handleTurnOnLights()}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Turn On Lights
                  </Button>
                ) : null}
                {doorPromptActive && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 px-3 text-xs gap-1"
                    disabled={doorLoading}
                    onClick={handleOpenDoor}
                  >
                    <DoorOpen className="w-3.5 h-3.5" />
                    Open Door
                    {doorNotConnected && <span className="font-semibold text-destructive" data-testid="banner-door-offline">· not connected</span>}
                  </Button>
                )}

                <button
                  className="p-1 rounded-full hover:bg-foreground/10 transition-colors"
                  onClick={() => setDismissedKey(promptKey)}
                >
                  <X className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* Booking info inline */}
            {currentBooking && (
              <div className="mt-2 pt-2 border-t border-foreground/10 flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">{getCourtName(currentBooking.court_id)}</span>
                <span>{currentBooking.start_time?.slice(0, 5)} – {currentBooking.end_time?.slice(0, 5)}</span>
                {currentBooking.guest_name && <span>vs {currentBooking.guest_name}</span>}
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Transfer Court Dialog */}
      <Dialog open={!!transferOpen} onOpenChange={() => setTransferOpen(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">Transfer Court</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <p className="text-sm text-muted-foreground">
              Current court lights will turn off and you'll be charged for actual usage. New court lights will turn on.
            </p>
            <div className="grid gap-2">
              {(courtsData || [])
                .filter((c) => c.id !== (displaySession?.court_id ?? -1))
                .map((court) => (
                  <Button
                    key={court.id}
                    variant="outline"
                    className="justify-start gap-2"
                    disabled={actionLoading}
                    onClick={() => {
                      if (transferOpen) handleTransfer(transferOpen, court.id);
                    }}
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    {court.name}
                  </Button>
                ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(null)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm End Session Dialog */}
      <Dialog open={!!confirmEndOpen} onOpenChange={() => setConfirmEndOpen(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <ZapOff className="w-4 h-4" /> End Session?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will turn off the lights and end your booking early (your booking stays on record).
            You'll be charged based on actual usage
            {displaySession ? ` (${elapsedMin} min · R${currentCost.toFixed(2)} so far)` : ""}.
          </p>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmEndOpen(null)} disabled={actionLoading}>
              Keep Playing
            </Button>
            <Button
              variant="destructive"
              disabled={actionLoading}
              onClick={() => {
                if (confirmEndOpen) {
                  handleTerminate(confirmEndOpen);
                  setConfirmEndOpen(null);
                }
              }}
            >
              <ZapOff className="w-3.5 h-3.5 mr-1" />
              End Session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
