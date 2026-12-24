import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { resolveAge, checkAgeGate } from "@/lib/member-age";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { checkDoorLocation } from "@/lib/door-location-message";
import { AlertTriangle, ChevronDown, DoorOpen, Loader2, MapPin, Power, ShieldCheck, Zap } from "lucide-react";
import { useOfflineDevices } from "@/hooks/use-offline-devices";
import { offlineDeviceWarnings, mainDoorOffline, androidBluetoothPrompt } from "@/lib/offline-devices";
import { ANDROID_PLAYER_URL } from "@/lib/android-player";
import { ClubControlNotice } from "@/components/ClubControlNotice";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { toast } from "sonner";
import { offerBleRetry } from "@/lib/ble-retry-toast";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { useMyClub, useIsClubAdmin } from "@/hooks/use-club";
import { useHasCapability } from "@/hooks/use-club-capabilities";
import { useClubDevices, useDeviceControl } from "@/hooks/use-club-devices";
import { useDoorControl, type DoorControl } from "@/hooks/use-door-control";
import { useClubSecrets } from "@/hooks/use-club-secrets";
import { useMemberContext } from "@/contexts/MemberContext";
import { pulseAccessDeviceBle } from "@/lib/shelly-door";
import { formatLatLngDM } from "@/lib/geo-format";
import { useGeofenceAutoUnlock } from "@/hooks/use-geofence-auto-unlock";
import { useMemberAccessGate } from "@/hooks/use-member-access-gate";
import { DoorCompatibilityCheck } from "@/components/DoorCompatibilityCheck";
import {
  DEVICE_CATEGORY_LIST,
  DEVICE_CATEGORY_META,
  type ClubDevice,
  type DeviceCategory,
  describeDeviceSchedule,
  deviceIcon,
  describeDeviceBehaviour,
  groupDevices,
} from "@/lib/devices";

/**
 * "Club Controls" — the single place every switchable thing at the club is
 * rendered, grouped by what a member calls it: Court lights, Access, Gadgets.
 *
 * Before this existed the door was a standalone card under the tile grid, the
 * court lights only appeared inside a live booking banner, and mobile and
 * desktop drew the same devices in different orders. Both dashboards now
 * render this one component.
 *
 * `menu` is the member pilot's top-bar version: one control is a single button,
 * more than one is a drop-down.
 */
export function DashboardDeviceControls({ className, compact = false, menu = false }: { className?: string; compact?: boolean; menu?: boolean }) {
  const { data: clubData } = useMyClub();
  const clubId = (clubData?.club as { id?: string } | undefined)?.id;

  const door = useDoorControl();
  const { data: devices } = useClubDevices(clubId);
  const courtLightsOn = useHasCapability("lights", clubId);
  const accessControlOn = useHasCapability("access_control", clubId);
  const gate = useMemberAccessGate();
  const isClubAdmin = useIsClubAdmin();
  const { data: offline } = useOfflineDevices(clubId);
  const doorOffline = mainDoorOffline(offline);
  const doorLocationEnabled = accessControlOn && (door.proximity.active || (devices || []).some(
    (device) => device.enabled && device.category === "access" && device.geofence_enabled &&
      device.geofence_latitude != null && device.geofence_longitude != null,
  ));

  const grouped = groupDevices((devices || []) as ClubDevice[]);
  // Dashboard actions are only for direct-access devices and staff gadgets.
  // Court lights are intentionally booking-driven so light fees stay billable.
  // "Show on dashboard" is the admin's switch for whether a configured device
  // gets a manual control here at all. RLS + can_operate_device enforce who may
  // actually use it; this only decides what we draw.
  const enabledIn = (c: DeviceCategory) =>
    grouped[c].filter((d) => d.enabled && d.show_on_dashboard !== false);


  const groupHasContent = (c: DeviceCategory) => {
    if (c === "lights") return courtLightsOn;
    if (c === "access" && !accessControlOn) return false;
    if (enabledIn(c).length > 0) return true;
    if (c === "access") return door.available;
    return false;
  };

  const visibleGroups = DEVICE_CATEGORY_LIST.filter((g) => groupHasContent(g.slug));
  if (!clubId || (visibleGroups.length === 0 && !doorLocationEnabled)) return null;

  // Suspended/resigned or manually held members may not use any club device
  // (server: member_access_blocked). Arrears-only suspension is left to the
  // club's configured blocks (e.g. the door check in useDoorControl).
  if (gate.membershipBlocked && !isClubAdmin) {
    if (menu) return (
      <DeviceMenu label="Door">
        <p>Your membership is suspended, so club doors, lights and other controls are unavailable. Please contact the club committee.</p>
      </DeviceMenu>
    );
    return (
      <section className={cn("space-y-2", className)} aria-label="Club controls">
        <div className="flex items-center gap-1.5">
          <Zap className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold font-heading">Club Controls</h2>
        </div>
        <p className="text-[12px] text-muted-foreground">
          Your membership is suspended, so club doors, lights and other controls are unavailable.
          Please contact the club committee.
        </p>
      </section>
    );
  }

  const rowsIn = (slug: DeviceCategory) => slug === "lights"
    ? []
    : enabledIn(slug).filter((device) => {
        if (slug !== "access" || !door.available) return true;
        return !/^main\s+door$/i.test(device.name.trim());
      });

  if (menu) {
    const showMainDoor = accessControlOn && door.available;
    const devicesShown = visibleGroups.flatMap((group) => rowsIn(group.slug));
    const pill = devicesShown.length + (showMainDoor ? 1 : 0) === 1;
    const controls = <>
      {showMainDoor && <DoorRow door={door} compact pill={pill} offline={doorOffline} />}
      {devicesShown.map((device) => <DeviceRow key={device.id} device={device} clubId={clubId} compact pill={pill} />)}
    </>;
    if (pill) return <div className="member-pilot-doors">{controls}</div>;
    if (devicesShown.length === 0) return null;
    return (
      <DeviceMenu label={showMainDoor || devicesShown.some((device) => device.category === "access") ? "Door" : "Controls"}>
        {controls}
        {courtLightsOn && <p>Lights follow your booking.</p>}
        <ClubControlNotice clubId={clubId} />
      </DeviceMenu>
    );
  }

  return (
    <section className={cn("space-y-3", className)} aria-label="Club controls">
      <div className="flex items-center gap-1.5">
        <Zap className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold font-heading">Club Controls</h2>
      </div>

      <DeviceOfflineWarning clubId={clubId} />

      <ClubControlNotice clubId={clubId} />

      <div className={compact ? "flex flex-wrap items-start gap-x-2 gap-y-2" : "space-y-3"}>
      {visibleGroups.map((group) => {
        const Icon = group.icon;
        const rows = rowsIn(group.slug);
        return (
          <div key={group.slug} className={cn("space-y-1.5", compact && (group.slug === "lights" ? "order-last basis-full" : "contents"))}>
            <div className={cn("flex items-center gap-1.5", compact && group.slug !== "lights" && "sr-only")}>
              <Icon className={cn("w-3.5 h-3.5", group.accent)} />
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {group.label}
              </h3>
              {group.restricted && (
                <Badge variant="outline" className="h-4 px-1 text-[9px] gap-0.5 font-normal">
                  <ShieldCheck className="w-2.5 h-2.5" />
                  Staff
                </Badge>
              )}
            </div>

            <div className={compact ? "contents" : "space-y-1.5"}>
              {group.slug === "access" && door.available && <DoorRow door={door} compact={compact} offline={doorOffline} />}
              {rows.map((device) => (
                <DeviceRow key={device.id} device={device} clubId={clubId} compact={compact} />
              ))}
            </div>

            {group.slug === "lights" && courtLightsOn && (
              <p className="text-[11px] text-muted-foreground pl-0.5">
                Court lights switch on from your booking, so the per-hour light fee is billed
                correctly.
              </p>
            )}
          </div>
        );
      })}
      </div>
    </section>
  );
}

/**
 * Says which club devices have lost their connection; nothing when all are fine.
 * `notice` shows it as one of the member Home's short notices.
 */
export function DeviceOfflineWarning({ clubId, notice = false }: { clubId: string; notice?: boolean }) {
  const { data: offline } = useOfflineDevices(clubId);
  const { data: offlineSecrets } = useClubSecrets(clubId);
  const offlineWarnings = offlineDeviceWarnings(offline, !!(offlineSecrets as any)?.ble_fallback_enabled);
  const androidPrompt = androidBluetoothPrompt(offline);
  if (offlineWarnings.length === 0) return null;
  if (notice) return (
    <HomeNotice id={`offline:${(offline ?? []).map((device) => `${device.label}@${device.offline_since}`).sort().join()}`} priority={2} problem
      title={(offline ?? []).length === 1 ? `${offline![0].is_main_door ? "Main door" : offline![0].label} not connected` : `${offlineWarnings.length} devices not connected`}
      detail={[...offlineWarnings, androidPrompt].filter(Boolean).join(" ")}>
      {androidPrompt && <a href={ANDROID_PLAYER_URL} target="_blank" rel="noopener noreferrer" aria-label="Get the Android app">Get app</a>}
    </HomeNotice>
  );
  return (
    <div role="alert" data-testid="device-offline-warning"
      className="flex items-start gap-2 rounded-md border border-destructive/60 bg-destructive/10 p-2 text-[12px] leading-snug text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <div className="space-y-0.5">
        {androidPrompt && (
          <p data-testid="device-offline-android-prompt" className="font-semibold">
            {androidPrompt}{" "}
            <a href={ANDROID_PLAYER_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              Get the Android app
            </a>
          </p>
        )}
        {offlineWarnings.map((w) => <p key={w}>{w}</p>)}
      </div>
    </div>
  );
}

/**
 * The rows stay mounted while the list is closed: they watch for a member
 * arriving at a door, so a closed list must never unmount them.
 */
function DeviceMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="member-pilot-doors" ref={box}>
      <button type="button" ref={button} className="member-pilot-door" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <DoorOpen aria-hidden />{label}<ChevronDown aria-hidden />
      </button>
      <div id={id} className="member-pilot-door-list" hidden={!open}>{children}</div>
    </div>
  );
}

/** Main clubhouse door — geofence state, auto-unlock, admin remote override. */
function DoorRow({ door, compact, pill = false, offline = false }: { door: DoorControl; compact: boolean; pill?: boolean; offline?: boolean }) {
  const { proximity, nearDoor, adminOverride, loading, club } = door;

  if (compact) return (
    <CompactDeviceButton name="Main door" action="Open" busy={loading} icon={DoorOpen} prominentDoor pill={pill} offline={offline}
      onActivate={() => door.openDoor("manual")} />
  );

  return (
    <Card className="p-3 flex items-center gap-3 border-primary/30 bg-primary/5">
      <div className="flex items-center justify-center w-9 h-9 rounded-full bg-primary/15 shrink-0">
        {nearDoor ? (
          <DoorOpen className="w-5 h-5 text-primary" />
        ) : (
          <MapPin className="w-5 h-5 text-muted-foreground" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">Main door{offline && <span className="ml-1.5 text-[11px] font-semibold text-destructive">Not connected</span>}</p>
        <p className="text-xs text-muted-foreground">
          {adminOverride
            ? "Remote unlock (admin) — you're not at the club"
            : (club as any)?.door_auto_unlock_enabled && proximity.active
            ? "Unlock the clubhouse door · opens automatically when you arrive"
            : "Unlock the clubhouse door"}
        </p>
        <DoorCompatibilityCheck className="mt-1.5" />
        {proximity.active && (
          <>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5 tabular-nums">
              GPS: {proximity.state}
              {proximity.distance != null && ` · ${Math.round(proximity.distance)} m from door`}
              {proximity.accuracy != null && ` · ±${Math.round(proximity.accuracy)} m accuracy`}
              {` · geofence ${club?.door_geofence_radius_m ?? 150} m`}
            </p>
            {proximity.coords && (
              <p className="text-[11px] text-muted-foreground/80 tabular-nums">
                You: {formatLatLngDM(proximity.coords.lat, proximity.coords.lng)}
              </p>
            )}
            {club?.door_latitude != null && club?.door_longitude != null && (
              <p className="text-[11px] text-muted-foreground/80 tabular-nums">
                Door: {formatLatLngDM(club.door_latitude, club.door_longitude)}
              </p>
            )}
          </>
        )}
      </div>
      <Button
        size="lg"
        onClick={() => door.openDoor("manual")}
        disabled={loading}
        aria-busy={loading}
        data-door-sending={loading || undefined}
        className={cn(
          "h-12 px-6 text-base font-semibold gap-2 shrink-0 border-2 shadow-md",
          // Red while the open signal is on its way, so a tap is visibly registered.
          loading ? "border-destructive bg-destructive text-destructive-foreground disabled:opacity-100" : "border-door-action-border bg-door-action text-door-action-foreground hover:bg-door-action/90 hover:text-door-action-foreground",
        )}
      >
        {loading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <DoorOpen className="w-5 h-5" />
        )}
        Open
      </Button>
    </Card>
  );
}

/**
 * One registry device.
 *
 * The control matches what the relay actually does: a `toggle` device gets a
 * switch (it stays on until switched off), a `pulse` device gets a button
 * (it closes the relay momentarily). Using a switch for a pulse device would
 * show an "on" state that isn't real a second later.
 */
function DeviceRow({ device, clubId, compact, pill = false }: { device: ClubDevice; clubId: string; compact: boolean; pill?: boolean }) {
  const control = useDeviceControl(clubId);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [bleBusy, setBleBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [compactState, setCompactState] = useState<boolean | null>(null);
  const [compactUnavailable, setCompactUnavailable] = useState(false);
  const Icon = deviceIcon(device);
  const { data: clubSecrets } = useClubSecrets(clubId);
  const { activeMember } = useMemberContext();
  const d = device as any;

  const minAge = device.category === "access" ? Number(d.min_age) || null : null;

  /** Age-gate feedback: underage gets a plain refusal, unknown age a path to fix it. */
  const showAgeDenied = (code: string, message?: string) => {
    if (code === "age_unknown") {
      toast.error(
        message || "We don't have your age information yet. Please complete your ID/date-of-birth information in your profile to access this area.",
        { duration: 10000, action: { label: "Complete profile", onClick: () => window.location.assign("/profile") } },
      );
    } else {
      toast.error(message || `Access restricted. You must be ${minAge} or older to enter this area.`, { duration: 8000 });
    }
  };

  // The switch flips immediately so it feels responsive, but any fresh reading
  // from the relay wins — otherwise a device that reported a different state
  // (or was switched by someone else) would keep showing our guess.
  const serverReadingAt = device.last_state_at;
  useEffect(() => {
    setOptimistic(null);
    setCompactState(null);
    setCompactUnavailable(false);
  }, [serverReadingAt, device.last_state, device.last_error]);

  const isPulse = device.control_mode === "pulse";
  const state = (compact ? compactState : optimistic) ?? device.last_state ?? false;
  const behaviour = describeDeviceSchedule(device) ?? describeDeviceBehaviour(device);
  const busy = control.isPending || bleBusy || locating;

  /**
   * Access relays get the same Bluetooth rescue as the main door: when the
   * club's internet (or the relay's Wi-Fi) is down, a member standing at the
   * door still opens it over BLE. Other categories deliberately don't — a
   * geyser can wait for the network.
   */
  /**
   * Bluetooth rescue for every access door and light: when the club's internet
   * (or the relay's Wi-Fi) is down, a member at the club still works the relay
   * over BLE. Only attempted after the internet path fails.
   */
  const bleCapable = device.category === "access" || device.category === "lights";
  const bleRescue = async (
    cloudError: string,
    trigger: "manual" | "geofence" = "manual",
    action: "on" | "off" | "pulse" = "pulse",
  ) => {
    const secrets: any = clubSecrets || {};
    if (!bleCapable || !secrets.ble_fallback_enabled) {
      toast.error(cloudError);
      return false;
    }
    if (minAge) {
      const m: any = activeMember || {};
      const gate = checkAgeGate(minAge, resolveAge({ dob: m.date_of_birth ?? null, idNumbers: [m.id_number] }));
      if (!gate.allowed) {
        showAgeDenied((gate as { reason?: string }).reason === "underage" ? "age_restricted" : "age_unknown");
        return false;
      }
    }
    const autoOff = Number(d.auto_off_seconds) || 0;
    setBleBusy(true);
    try {
      await pulseAccessDeviceBle({
        clubId,
        doorName: device.name,
        clubMemberId: activeMember?.id ?? null,
        mac: d.ble_mac,
        shellyDeviceId: d.shelly_device_id,
        password: secrets.shelly_ble_control_password,
        channel: d.shelly_channel ?? 0,
        // An inverted door (e.g. a magnetic lock) is released by switching off.
        turn: action === "off" || (action === "pulse" && d.output_inverted) ? "off" : "on",
        pulseMs:
          action === "off" ? 0
          : action === "on" ? (autoOff > 0 ? autoOff * 1000 : 0)
          : trigger === "geofence"
            ? Math.min(120, Math.max(1, Number(d.auto_unlock_seconds ?? 12))) * 1000
            : d.pulse_ms ?? 3000,
        cloudError,
      });
      if (action !== "pulse") {
        if (compact) { setCompactState(action === "on"); setCompactUnavailable(false); }
        else setOptimistic(action === "on");
      }
      toast.success(
        action === "pulse"
          ? `${device.name} opened over Bluetooth (club internet is down)`
          : `${device.name} switched ${action} over Bluetooth (club internet is down)`,
      );
      return true;
    } catch (e) {
      const done = action === "pulse" ? `${device.name} opened over Bluetooth` : `${device.name} switched ${action} over Bluetooth`;
      if (!offerBleRetry(e, done)) toast.error(e instanceof Error ? e.message : cloudError);
      return false;
    } finally {
      setBleBusy(false);
    }
  };

  const run = async (action: "on" | "off" | "pulse", trigger: "manual" | "geofence" = "manual") => {
    const fenced = device.category === "access" && !!device.geofence_enabled;
    const needsFix = fenced && !isAdmin && proximity.state !== "inside" && proximity.state !== "disabled";
    // Only fenced doors wait for a fresh fix; every other control stays synchronous.
    if (needsFix) {
      setLocating(true);
      const locationMessage = await checkDoorLocation(
        { enabled: fenced, admin: isAdmin, state: proximity.state },
        proximity.refresh,
      );
      setLocating(false);
      if (locationMessage) {
        toast.error(locationMessage);
        return false;
      }
    }
    if (action !== "pulse" && !compact) setOptimistic(action === "on");
    try {
      const res = await control.mutateAsync({ deviceId: device.id, action, trigger });
      if (action === "pulse") {
        if (res && res.ok === false) {
          return await bleRescue(`${device.name} is offline.`, trigger);
        }
        toast.success(
          trigger === "geofence"
            ? `You've arrived — ${device.name} unlocked automatically`
            : `${device.name} triggered`,
        );
      } else {
        if (compact) {
          if (res?.ok === false || res?.online === false) {
            if (bleCapable) return await bleRescue(`${device.name} is unavailable.`, trigger, action);
            setCompactUnavailable(true);
            toast.error(`${device.name} is unavailable.`);
            return false;
          }
          setCompactState(typeof res?.state === "boolean" ? res.state : null);
        }
        toast.success(
          `${device.name} switched ${action}${
            action === "on" && res?.auto_off_seconds
              ? ` — off again in ${Math.round(res.auto_off_seconds / 60)} min`
              : ""
          }`,
        );
      }
      return true;
    } catch (e) {
      setOptimistic(null);
      const msg = e instanceof Error ? e.message : `Could not switch ${device.name}`;
      const code = (e as any)?.code;
      if (code === "age_restricted" || code === "age_unknown") {
        showAgeDenied(code, msg);
        return false;
      }
      if (bleCapable) {
        return await bleRescue(msg, trigger, action);
      }
      toast.error(msg);
      return false;
    }
  };

  // Geofence auto-unlock for access devices. The manual Open button below is
  // unaffected — it stays available per the member's access permissions.
  const autoOn =
    device.category === "access" &&
    isPulse &&
    device.enabled !== false &&
    !!device.geofence_enabled &&
    !!device.auto_unlock_enabled &&
    device.geofence_latitude != null &&
    device.geofence_longitude != null;
  const hasFence =
    device.category === "access" &&
    !!device.geofence_enabled &&
    device.geofence_latitude != null &&
    device.geofence_longitude != null;
  const isAdmin = useIsClubAdmin();
  const proximity = useGeofenceAutoUnlock({
    id: `device-${device.id}`,
    enabled: autoOn,
    watch: hasFence,
    fence: {
      enabled: hasFence,
      latitude: device.geofence_latitude ?? null,
      longitude: device.geofence_longitude ?? null,
      radiusM: device.geofence_radius_m ?? 50,
    },
    onEnter: async () => { await run("pulse", "geofence"); },
  });

  if (compact) {
    const action = isPulse ? (device.category === "access" ? "Open" : "Trigger") : state ? "Turn Off" : "Turn On";
    return <CompactDeviceButton name={device.name} action={action} busy={busy} icon={Icon}
      prominentDoor={isPulse && device.category === "access"} pill={pill}
      error={device.last_error || (compactUnavailable ? "Unavailable" : null)} isOn={isPulse ? undefined : state}
      onActivate={() => run(isPulse ? "pulse" : state ? "off" : "on")} />;
  }

  return (
    <Card className="p-3 flex items-center gap-3">
      <div
        className={cn(
          "flex items-center justify-center w-9 h-9 rounded-full shrink-0 transition-colors",
          !isPulse && state ? "bg-amber-500/20" : "bg-muted",
        )}
      >
        <Icon
          className={cn(
            "w-4 h-4",
            !isPulse && state
              ? "text-amber-600 dark:text-amber-400"
              : DEVICE_CATEGORY_META[device.category].accent,
          )}
        />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{device.name}</p>
        <p className="text-xs text-muted-foreground truncate">
          {[device.location, behaviour].filter(Boolean).join(" · ") || " "}
        </p>
        {device.last_error ? (
          <p className="text-[11px] text-destructive truncate">{device.last_error}</p>
        ) : (
          !isPulse &&
          device.last_state_at && (
            <p className="text-[11px] text-muted-foreground/70">
              {state ? "On" : "Off"} · updated{" "}
              {formatDistanceToNow(new Date(device.last_state_at), { addSuffix: true })}
            </p>
          )
        )}
      </div>

      {isPulse ? (
        <Button
          size={device.category === "access" ? "lg" : "sm"}
          variant={device.category === "access" ? "default" : "outline"}
          className={cn(
            "shrink-0",
            device.category === "access"
              ? cn("h-12 px-6 text-base font-semibold gap-2 border-2 shadow-md", busy ? "border-destructive bg-destructive text-destructive-foreground disabled:opacity-100" : "border-door-action-border bg-door-action text-door-action-foreground hover:bg-door-action/90 hover:text-door-action-foreground")
              : "gap-1.5",
          )}
          disabled={busy}
          data-door-sending={(device.category === "access" && busy) || undefined}
          onClick={() => run("pulse")}
        >
          {busy ? (
            <Loader2 className={device.category === "access" ? "w-5 h-5 animate-spin" : "w-3.5 h-3.5 animate-spin"} />
          ) : device.category === "access" ? (
            <DoorOpen className="w-5 h-5" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          {device.category === "access" ? "Open" : "Trigger"}
        </Button>
      ) : (
        <div className="flex items-center gap-2 shrink-0">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
          <Switch
            checked={state}
            disabled={busy}
            aria-label={`Switch ${device.name} ${state ? "off" : "on"}`}
            onCheckedChange={(next) => run(next ? "on" : "off")}
          />
        </div>
      )}
    </Card>
  );
}

/**
 * Mobile-only manual entry point; automatic and desktop commands stay unchanged.
 *
 * Compact smart-home style control: a round push/toggle button on top with the
 * device name directly below, so several controls sit side by side and wrap.
 * Stateful devices colour the button by real state (green = on, red = off,
 * grey = unreachable); momentary devices flash green briefly on success and
 * then return to rest — a door is never "on".
 */
function CompactDeviceButton({ name, action, busy, icon: Icon, error, isOn, prominentDoor = false, pill = false, offline = false, onActivate }: {
  name: string; action: string; busy: boolean; icon: typeof DoorOpen;
  error?: string | null; isOn?: boolean; prominentDoor?: boolean; pill?: boolean; offline?: boolean; onActivate: () => Promise<void | boolean>;
}) {
  const [pressing, setPressing] = useState(false);
  const [justSucceeded, setJustSucceeded] = useState(false);
  const isToggle = typeof isOn === "boolean";
  const unavailable = !!error;

  const handleActivate = async () => {
    // A stored error may be stale, so an "Unavailable" button stays tappable as a retry.
    if (pressing || busy) return;
    setPressing(true);
    try {
    const succeeded = await onActivate();
    if (!isToggle && succeeded === true) {
      setJustSucceeded(true);
      window.setTimeout(() => setJustSucceeded(false), 2500);
    }
    } finally { setPressing(false); }
  };

  const buttonClass = unavailable
    ? "border-border bg-muted text-muted-foreground hover:bg-muted hover:text-muted-foreground"
    : isToggle
      ? isOn
        ? "border-win bg-win/15 text-win hover:bg-win/15 hover:text-win"
        : "border-destructive bg-destructive/15 text-destructive hover:bg-destructive/15 hover:text-destructive"
      : prominentDoor && (busy || pressing)
        // Red while the open signal is on its way, so a tap is visibly registered.
        ? "border-destructive bg-destructive text-destructive-foreground"
      : prominentDoor
        ? cn(
            "border-door-action-border bg-door-action text-door-action-foreground hover:bg-door-action/90 hover:text-door-action-foreground",
            justSucceeded && "ring-4 ring-door-action/45",
          )
      : justSucceeded
        ? "border-win bg-win/15 text-win hover:bg-win/15 hover:text-win"
        : "border-primary/50 bg-primary/5 text-primary hover:bg-primary/5 hover:text-primary";

  return (
    <div className={cn("flex shrink-0 flex-col items-center gap-1.5", prominentDoor ? "w-[76px]" : "w-16")} data-device-control>
      <Button
        type="button"
        variant="outline"
        disabled={busy || pressing}
        onClick={() => { void handleActivate(); }}
        aria-label={`${name}: ${unavailable ? "Unavailable" : action}`}
        aria-busy={busy || pressing}
        data-door-sending={(prominentDoor && (busy || pressing)) || undefined}
        aria-pressed={isToggle ? isOn : undefined}
        title={`${name}: ${unavailable ? "Unavailable" : action}`}
        className={cn(
          "member-device-push flex shrink-0 items-center justify-center rounded-full border-2 p-0",
          prominentDoor ? "h-16 w-16" : "h-12 w-12",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "disabled:cursor-not-allowed disabled:opacity-100",
          buttonClass,
        )}
      >
        {busy || pressing
          ? <Loader2 className={cn("animate-spin", prominentDoor ? "h-7 w-7" : "h-5 w-5")} />
          : isToggle
            ? <Power className="h-5 w-5" />
            : <Icon className={prominentDoor ? "h-7 w-7" : "h-5 w-5"} />}
        {pill
          ? <span>{prominentDoor ? "Door" : name}</span>
          : <span className="member-device-inline-label hidden">{isToggle ? (isOn ? "Turn off" : "Turn on") : action}<span>{name}</span></span>}
      </Button>
      <span className={cn("member-device-name w-full text-center font-medium leading-tight text-foreground", prominentDoor ? "text-xs" : "text-[11px]")}>
        {name}
      </span>
      {unavailable && <span className="text-center text-[10px] leading-tight text-muted-foreground">Unavailable</span>}
      {offline && !unavailable && <span className="text-center text-[10px] font-semibold leading-tight text-destructive">Not connected</span>}
    </div>
  );
}
