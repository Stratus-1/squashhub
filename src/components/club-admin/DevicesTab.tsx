import { useMemo, useState } from "react";
import { IotConnectivityAlerts } from "./IotConnectivityAlerts";
import { ShellyCloudAccountCard } from "./ShellyCloudAccountCard";
import { ClubLocationCard } from "./ClubLocationCard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { CAPABILITY_META } from "@/lib/capabilities";
import { ChevronRight, CircleCheck, CircleDashed, Download, Eye, Loader2, Pencil, Plus, ShieldCheck, Trash2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { fromExt } from "@/lib/supabase-ext";
import {
  DEVICE_CATEGORY_LIST,
  DEVICE_CATEGORY_META,
  DEVICE_ICONS,
  type ClubDevice,
  type DeviceCategory,
  describeDeviceSchedule,
  deviceIcon,
  describeDeviceBehaviour,
  defaultShowOnDashboard,
} from "@/lib/devices";
import { usePermissionRoles } from "@/hooks/use-club-permissions";
import {
  useClubDevices,
  useDeleteDevice,
  useDeviceControl,
  useSaveDevice,
} from "@/hooks/use-club-devices";
import { useClubSecrets, useUpdateClubSecrets } from "@/hooks/use-club-secrets";
import { triggerShellyDoor } from "@/lib/shelly-door";
import { sharedShellyServer, shellyClubSettings } from "@/lib/shelly-club-settings";
import { bleMacForDeviceIdChange, resolveBleMac } from "@/lib/shelly-ble-mac";

type DeviceSource = "registry" | "court" | "main-access";

type IoTDevice = ClubDevice & {
  source: DeviceSource;
  configured: boolean;
  court_id?: number;
  server_url?: string | null;
  auth_key?: string | null;
};

type CourtRow = {
  id: number;
  name: string;
  club_id: string;
  relay_device_id: string | null;
  relay_channel?: number | null;
  relay_ble_mac?: string | null;
  relay_server?: string | null;
};

type DeviceForm = {
  id?: string;
  source: DeviceSource;
  court_id?: number;
  category: DeviceCategory;
  name: string;
  icon: string;
  location: string;
  notes: string;
  enabled: boolean;
  control_mode: "toggle" | "pulse";
  provider: "shelly" | "other";
  shelly_device_id: string;
  shelly_channel: string;
  pulse_ms: string;
  ble_mac: string;
  auto_off_minutes: string;
  schedule_enabled: boolean;
  schedule_timezone: string;
  schedule_days: number[];
  schedule_on_time: string;
  schedule_off_time: string;
  sort_order: string;
  server_url: string;
  auth_key: string;
  show_on_dashboard: boolean;
  dashboard_role_ids: string[];
  geofence_enabled: boolean;
  geofence_lat: string;
  geofence_lng: string;
  geofence_radius: string;
  geofence_auto_radius: string;
  geofence_auto: boolean;
  auto_seconds: string;
  near_only: boolean;
  button_radius: string;
  output_inverted: boolean;
  age_restricted: boolean;
  min_age: string;
};

const emptyForm = (category: DeviceCategory): DeviceForm => ({
  source: "registry",
  category,
  name: "",
  icon: "",
  location: "",
  notes: "",
  enabled: true,
  control_mode: DEVICE_CATEGORY_META[category].defaultControlMode,
  provider: "shelly",
  shelly_device_id: "",
  shelly_channel: "0",
  pulse_ms: "3",
  ble_mac: "",
  auto_off_minutes: "",
  schedule_enabled: false,
  schedule_timezone: "Africa/Johannesburg",
  schedule_days: [1, 2, 3, 4, 5, 6, 7],
  schedule_on_time: "",
  schedule_off_time: "",
  sort_order: "0",
  server_url: "",
  auth_key: "",
  show_on_dashboard: defaultShowOnDashboard(category),
  dashboard_role_ids: [],
  geofence_enabled: false,
  geofence_lat: "",
  geofence_lng: "",
  geofence_radius: "50",
  geofence_auto_radius: "50",
  geofence_auto: false,
  auto_seconds: "12",
  near_only: false,
  button_radius: "150",
  output_inverted: false,
  age_restricted: false,
  min_age: "18",
});

const toForm = (d: IoTDevice): DeviceForm => ({
  id: d.id,
  source: d.source,
  court_id: d.court_id,
  category: d.category,
  name: d.name,
  icon: d.icon || "",
  location: d.location || "",
  notes: d.notes || "",
  enabled: d.enabled,
  control_mode: d.control_mode,
  provider: d.provider,
  shelly_device_id: d.shelly_device_id || "",
  shelly_channel: String(d.shelly_channel ?? 0),
  pulse_ms: String((d.pulse_ms ?? 3000) / 1000),
  ble_mac: resolveBleMac(d.ble_mac, d.provider === "shelly" ? d.shelly_device_id : null) || "",
  auto_off_minutes: d.auto_off_minutes == null ? "" : String(d.auto_off_minutes),
  schedule_enabled: !!d.schedule_enabled,
  schedule_timezone: d.schedule_timezone || "Africa/Johannesburg",
  schedule_days: d.schedule_days?.length ? d.schedule_days : [1, 2, 3, 4, 5, 6, 7],
  schedule_on_time: d.schedule_on_time?.slice(0, 5) || "",
  schedule_off_time: d.schedule_off_time?.slice(0, 5) || "",
  sort_order: String(d.sort_order ?? 0),
  server_url: d.server_url || "",
  auth_key: d.auth_key || "",
  show_on_dashboard: d.show_on_dashboard !== false,
  dashboard_role_ids: d.dashboard_role_ids || [],
  geofence_enabled: !!d.geofence_enabled,
  geofence_lat: d.geofence_latitude == null ? "" : String(d.geofence_latitude),
  geofence_lng: d.geofence_longitude == null ? "" : String(d.geofence_longitude),
  geofence_radius: String(d.geofence_radius_m ?? 50),
  geofence_auto_radius: String(d.geofence_radius_m ?? 50),
  geofence_auto: !!d.auto_unlock_enabled,
  auto_seconds: String(d.auto_unlock_seconds ?? 12),
  near_only: !!(d as any).button_near_door_only,
  button_radius: String(d.geofence_radius_m ?? 50),
  output_inverted: !!(d as any).output_inverted,
  age_restricted: (d as any).min_age != null,
  min_age: String((d as any).min_age ?? 18),
});

const ADD_OPTIONS: Array<{ category: DeviceCategory; title: string; description: string }> = [
  {
    category: "lights",
    title: "Set up court lights",
    description: "Configure the next court from the club's existing court list.",
  },
  {
    category: "access",
    title: "Add access device",
    description: "Add another door, gate or turnstile beyond the main entrance.",
  },
  {
    category: "gadgets",
    title: "Add a gadget",
    description: "Geysers, air conditioners, pumps, heaters, signage and other equipment.",
  },
];

const ADD_OPTION_STYLES: Record<DeviceCategory, { icon: string; surface: string; ring: string }> = {
  lights: {
    icon: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
    surface: "hover:border-amber-400/70 hover:bg-amber-500/[0.06]",
    ring: "group-focus-visible:ring-amber-400/60",
  },
  access: {
    icon: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    surface: "hover:border-emerald-400/70 hover:bg-emerald-500/[0.06]",
    ring: "group-focus-visible:ring-emerald-400/60",
  },
  gadgets: {
    icon: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
    surface: "hover:border-sky-400/70 hover:bg-sky-500/[0.06]",
    ring: "group-focus-visible:ring-sky-400/60",
  },
};

const CATEGORY_THUMBNAIL_BG: Record<DeviceCategory, string> = {
  lights: "from-amber-500/30 via-amber-400/20 to-transparent",
  access: "from-emerald-500/30 via-emerald-400/20 to-transparent",
  gadgets: "from-sky-500/30 via-sky-400/20 to-transparent",
};

/**
 * Admin surface for the club device registry.
 *
 * Devices are added under the group a member would look for them in.
 * Court lights are generated from the court list; access and gadgets are
 * managed alongside them without losing their separate operational meaning.
 */
export function DevicesTab({ clubId }: { clubId: string }) {
  const queryClient = useQueryClient();
  const { data: devices, isLoading, error: devicesError } = useClubDevices(clubId);
  const { data: secrets, isLoading: secretsLoading } = useClubSecrets(clubId);
  const updateSecrets = useUpdateClubSecrets();
  const { data: courts = [], isLoading: courtsLoading } = useQuery({
    queryKey: ["iot-courts", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("courts")
        .select("id, name, club_id, relay_device_id, relay_channel, relay_ble_mac, relay_server")
        .eq("club_id", clubId)
        .eq("is_external", false)
        .order("name");
      if (error) throw error;
      return (data || []) as CourtRow[];
    },
    enabled: !!clubId,
  });
  const { data: permissionRoles = [] } = usePermissionRoles(clubId);
  const { data: clubDoor } = useQuery({
    queryKey: ["iot-club-door", clubId],
    queryFn: async () => {
      const { data, error } = await fromExt("clubs")
        .select(
          "id, door_show_on_dashboard, door_dashboard_role_ids, door_geofence_enabled, door_latitude, door_longitude, door_geofence_radius_m, door_auto_unlock_radius_m, door_auto_unlock_enabled, door_auto_unlock_seconds, door_button_near_only",
        )
        .eq("id", clubId)
        .maybeSingle();
      if (error) throw error;
      return data as any;
    },
    enabled: !!clubId,
  });

  const save = useSaveDevice();
  const del = useDeleteDevice(clubId);
  const control = useDeviceControl(clubId);

  const [form, setForm] = useState<DeviceForm | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<IoTDevice | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<IoTDevice | null>(null);
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [mobileCategory, setMobileCategory] = useState<DeviceCategory>("lights");

  const allDevices = useMemo(() => {
    // Court lights belong to court records so bookings, billing and relay
    // automation always refer to the same source of truth.
    const doorId = secrets?.shelly_door_device_id || null;
    const registered = ((devices || []) as ClubDevice[])
      .filter((device) => device.category !== "lights")
      .filter((device) => !(doorId && device.category === "access" && device.shelly_device_id === doorId))
      .map((device): IoTDevice => ({
        ...device,
        source: "registry",
        configured: device.provider !== "shelly" || !!device.shelly_device_id,
        auth_key: secrets?.shelly_auth_key || null,
        server_url: secrets?.shelly_server_url || null,
      }));
    const infrastructure: IoTDevice[] = [];

    infrastructure.push({
        id: `legacy-door-${clubId}`,
        club_id: clubId,
        category: "access",
        name: "Main door",
        icon: "door",
        location: "Main entrance",
        notes: doorId
          ? "Main entrance Shelly relay."
          : "Set up the Shelly relay used for the club's main entrance.",
        enabled: true,
        sort_order: -100,
        control_mode: "pulse",
        provider: "shelly",
        shelly_device_id: doorId,
        shelly_channel: Number(secrets?.shelly_door_channel ?? 0),
        pulse_ms: Math.max(Number(secrets?.shelly_door_pulse_ms ?? 3000), 200),
        ble_mac: secrets?.shelly_door_ble_mac || null,
        auto_off_minutes: null,
        last_state: null,
        last_state_at: null,
        last_error: null,
        created_at: "",
        updated_at: "",
        source: "main-access",
        configured: !!doorId,
        output_inverted: secrets?.shelly_door_inverted === true,
        server_url: secrets?.shelly_server_url || null,
        auth_key: secrets?.shelly_auth_key || null,
    });

    for (const court of courts) {
      const deviceId = court.relay_device_id;
      infrastructure.push({
        id: `legacy-court-light-${court.id}`,
        club_id: clubId,
        category: "lights",
        name: `${court.name} court lights`,
        icon: "lightbulb",
        location: court.name,
        notes: deviceId
          ? "Court light relay used by booking automation and light-fee billing."
          : `Shelly court-light relay still needs to be configured for ${court.name}.`,
        enabled: true,
        sort_order: court.id,
        control_mode: "toggle",
        provider: "shelly",
        shelly_device_id: deviceId,
        shelly_channel: Number(court.relay_channel ?? 0),
        pulse_ms: 3000,
        ble_mac: court.relay_ble_mac || null,
        auto_off_minutes: null,
        last_state: null,
        last_state_at: null,
        last_error: null,
        created_at: "",
        updated_at: "",
        source: "court",
        configured: !!deviceId,
        court_id: court.id,
        server_url: sharedShellyServer(secrets?.shelly_server_url, court.relay_server),
        auth_key: secrets?.shelly_auth_key || null,
      });
    }

    return [...infrastructure, ...registered];
  }, [clubId, courts, devices, secrets]);

  const grouped = useMemo(() => {
    const result: Record<DeviceCategory, IoTDevice[]> = { lights: [], access: [], gadgets: [] };
    for (const device of allDevices) result[device.category].push(device);
    for (const rows of Object.values(result)) {
      rows.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    }
    return result;
  }, [allDevices]);

  const set = <K extends keyof DeviceForm>(key: K, value: DeviceForm[K]) =>
    setForm((p) => (p ? {
      ...p, [key]: value,
      ...(key === "shelly_device_id" && p.provider === "shelly"
        ? { ble_mac: bleMacForDeviceIdChange(p.ble_mac, p.shelly_device_id, String(value)) }
        : {}),
    } : p));

  const toggleScheduleDay = (day: number) => {
    setForm((p) => {
      if (!p) return p;
      const schedule_days = p.schedule_days.includes(day)
        ? p.schedule_days.filter((d) => d !== day)
        : [...p.schedule_days, day].sort((a, b) => a - b);
      return { ...p, schedule_days };
    });
  };

  const openEditor = (device: IoTDevice) => {
    // Never open the main door with default (geofence off) values before its saved settings load —
    // saving that form would overwrite the real settings.
    if (device.source === "main-access" && !clubDoor) {
      toast.error("Door settings are still loading — try again in a moment.");
      return;
    }
    setSelectedDevice(null);
    const next = toForm(device);
    if (device.source === "main-access" && clubDoor) {
      next.show_on_dashboard = clubDoor.door_show_on_dashboard !== false;
      next.dashboard_role_ids = clubDoor.door_dashboard_role_ids || [];
      next.geofence_enabled = !!clubDoor.door_geofence_enabled;
      next.geofence_lat = clubDoor.door_latitude == null ? "" : String(clubDoor.door_latitude);
      next.geofence_lng = clubDoor.door_longitude == null ? "" : String(clubDoor.door_longitude);
      next.geofence_radius = String(clubDoor.door_auto_unlock_radius_m ?? 30);
      next.button_radius = String(clubDoor.door_geofence_radius_m ?? 150);
      next.near_only = !!clubDoor.door_button_near_only;
      next.geofence_auto = !!clubDoor.door_auto_unlock_enabled;
      next.auto_seconds = String(clubDoor.door_auto_unlock_seconds ?? 12);
    }
    setForm(next);
  };

  const handleSave = async () => {
    if (!form) return;
    if (!form.name.trim()) {
      toast.error("Give the device a name members will recognise.");
      return;
    }
    if (form.provider === "shelly" && !form.shelly_device_id.trim()) {
      toast.error("A Shelly device needs its device ID, or SquashHub can't switch it.");
      return;
    }
    if (form.provider === "shelly" && !form.auth_key.trim()) {
      toast.error("Enter the club's Shelly Cloud auth key.");
      return;
    }
    const pulseMs = Math.round(Number(form.pulse_ms) * 1000);
    if (form.control_mode === "pulse" && (!Number.isFinite(pulseMs) || pulseMs < 200 || pulseMs > 120000)) {
      toast.error(
        form.category === "access"
          ? "Manual unlock duration must be between 0.2 and 120 seconds."
          : "Pulse length must be between 0.2 and 120 seconds.",
      );
      return;
    }
    const geoRadius = Math.round(Number(form.geofence_radius));
    const autoSeconds = Math.round(Number(form.auto_seconds));
    const hasGeofenceSettings = form.source === "main-access" || (form.source === "registry" && form.category === "access");
    if (hasGeofenceSettings && form.geofence_enabled) {
      if (!Number.isFinite(parseFloat(form.geofence_lat)) || !Number.isFinite(parseFloat(form.geofence_lng))) {
        toast.error("Set the door's location (latitude and longitude) for the geofence.");
        return;
      }
      if (!Number.isFinite(geoRadius) || geoRadius < 5 || geoRadius > 5000) {
        toast.error("Geofence radius must be between 5 and 5000 metres.");
        return;
      }
      if (form.geofence_auto && (!Number.isFinite(autoSeconds) || autoSeconds < 1 || autoSeconds > 120)) {
        toast.error("Auto-unlock duration must be between 1 and 120 seconds.");
        return;
      }
    }
    const autoOff = form.auto_off_minutes.trim() === "" ? null : Number(form.auto_off_minutes);
    if (autoOff != null && (!Number.isFinite(autoOff) || autoOff < 1 || autoOff > 1440)) {
      toast.error("Auto-off must be between 1 and 1440 minutes.");
      return;
    }
    if (form.schedule_enabled) {
      if (form.source !== "registry" || form.category !== "gadgets" || form.control_mode !== "toggle") {
        toast.error("Schedules are only available for on/off gadgets.");
        return;
      }
      if (!form.schedule_on_time || !form.schedule_off_time) {
        toast.error("Set both the on time and off time for the schedule.");
        return;
      }
      if (form.schedule_on_time === form.schedule_off_time) {
        toast.error("On time and off time must be different.");
        return;
      }
      if (form.schedule_days.length === 0) {
        toast.error("Choose at least one day for the schedule.");
        return;
      }
    }

    setSavingForm(true);
    try {
      if (form.source === "court") {
        if (!form.court_id) throw new Error("This court could not be identified.");
        // Saving from a court shares both settings, including on the first setup.
        await updateSecrets.mutateAsync({
          club_id: clubId,
          ...shellyClubSettings(form.auth_key, form.server_url),
        });
        const { error } = await fromExt("courts")
          .update({
            relay_device_id: form.shelly_device_id.trim(),
            relay_channel: Number(form.shelly_channel) || 0,
            relay_ble_mac: resolveBleMac(form.ble_mac, form.shelly_device_id),
            relay_server: form.server_url.trim() || null,
          })
          .eq("id", form.court_id)
          .eq("club_id", clubId);
        if (error) throw error;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["iot-courts", clubId] }),
          queryClient.invalidateQueries({ queryKey: ["club-courts", clubId] }),
        ]);
        toast.success(`${form.name} setup saved`);
        setForm(null);
        return;
      }

      if (form.source === "main-access") {
        const lat = parseFloat(form.geofence_lat);
        const lng = parseFloat(form.geofence_lng);
        const { data: savedClub, error: clubErr } = await fromExt("clubs")
          .update({
            door_show_on_dashboard: form.show_on_dashboard,
            door_dashboard_role_ids: form.dashboard_role_ids,
            door_geofence_enabled: form.geofence_enabled,
            door_latitude: Number.isFinite(lat) ? lat : null,
            door_longitude: Number.isFinite(lng) ? lng : null,
            door_geofence_radius_m: Math.round(Number(form.button_radius)) || 150,
            door_auto_unlock_radius_m: geoRadius || 30,
            door_button_near_only: form.geofence_enabled && form.near_only,
            door_auto_unlock_enabled: form.geofence_enabled && form.geofence_auto,
            door_auto_unlock_seconds: Number.isFinite(autoSeconds) && autoSeconds >= 1 ? autoSeconds : 12,
          })
          .eq("id", clubId)
          .select("door_geofence_enabled, door_latitude, door_longitude");
        if (clubErr) throw clubErr;
        const row = (savedClub as any[] | null)?.[0];
        if (!row) throw new Error("Door settings were not saved — you may not have permission to change club settings.");
        if (form.geofence_enabled && (!row.door_geofence_enabled || row.door_latitude == null || row.door_longitude == null)) {
          throw new Error("Geofence did not save correctly (location missing). Please try again.");
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["iot-club-door", clubId] }),
          queryClient.invalidateQueries({ queryKey: ["my-club"] }),
        ]);
        await updateSecrets.mutateAsync({
          club_id: clubId,
          ...shellyClubSettings(form.auth_key, form.server_url),
          shelly_door_device_id: form.shelly_device_id.trim(),
          shelly_door_channel: Number(form.shelly_channel) || 0,
          shelly_door_pulse_ms: Number.isFinite(pulseMs) ? pulseMs : 3000,
          shelly_door_inverted: form.output_inverted,
          shelly_door_ble_mac: resolveBleMac(form.ble_mac, form.shelly_device_id),
        });
        toast.success("Main entrance setup saved");
        setForm(null);
        return;
      }

      if (form.provider === "shelly") {
        await updateSecrets.mutateAsync({
          club_id: clubId,
          ...shellyClubSettings(form.auth_key, form.server_url),
        });
      }

      const savedDevice = await save.mutateAsync({
        id: form.id,
        club_id: clubId,
        category: form.category,
        name: form.name.trim(),
        icon: form.icon || null,
        location: form.location.trim() || null,
        notes: form.notes.trim() || null,
        enabled: form.enabled,
        show_on_dashboard: form.show_on_dashboard,
        dashboard_role_ids: form.dashboard_role_ids,
        control_mode: form.control_mode,
        provider: form.provider,
        shelly_device_id: form.shelly_device_id.trim() || null,
        shelly_channel: Number(form.shelly_channel) || 0,
        pulse_ms: Number.isFinite(pulseMs) ? pulseMs : 3000,
        output_inverted: form.control_mode === "pulse" ? form.output_inverted : false,
        // Optional Access-only age gate; NULL = unrestricted (existing behaviour).
        ...(form.source === "registry"
          ? {
              min_age:
                form.category === "access" && form.age_restricted && Number(form.min_age) >= 1
                  ? Math.min(120, Math.round(Number(form.min_age)))
                  : null,
            }
          : {}),
        ble_mac: form.provider === "shelly"
          ? resolveBleMac(form.ble_mac, form.shelly_device_id)
          : form.ble_mac.trim() || null,
        auto_off_minutes: form.control_mode === "pulse" ? null : autoOff,
        ...(hasGeofenceSettings
          ? {
              geofence_enabled: form.geofence_enabled,
              geofence_latitude: Number.isFinite(parseFloat(form.geofence_lat)) ? parseFloat(form.geofence_lat) : null,
              geofence_longitude: Number.isFinite(parseFloat(form.geofence_lng)) ? parseFloat(form.geofence_lng) : null,
              geofence_radius_m: Number.isFinite(geoRadius) && geoRadius >= 5 ? geoRadius : 50,
              auto_unlock_enabled: form.geofence_enabled && form.geofence_auto,
              button_near_door_only: form.geofence_enabled && form.near_only,
              auto_unlock_seconds: Number.isFinite(autoSeconds) && autoSeconds >= 1 ? autoSeconds : 12,
            }
          : {}),
        schedule_enabled: form.source === "registry" && form.category === "gadgets" && form.control_mode === "toggle"
          ? form.schedule_enabled
          : false,
        schedule_timezone: form.schedule_timezone || "Africa/Johannesburg",
        schedule_days: form.schedule_days,
        schedule_on_time: form.schedule_enabled ? form.schedule_on_time : null,
        schedule_off_time: form.schedule_enabled ? form.schedule_off_time : null,
        sort_order: Number(form.sort_order) || 0,
      });
      toast.success(form.id ? "Device updated" : "Device added");
      const activated = (savedDevice as any)?.activated_capabilities as string[] | undefined;
      if (activated?.length) {
        const labels = activated
          .map((slug) => (CAPABILITY_META as any)[slug]?.label || slug)
          .join(", ");
        toast.info(`Switched on for members: ${labels}`);
      }
      setForm(null);
    } catch (e: any) {
      toast.error(e?.message || "Could not save the device");
    } finally {
      setSavingForm(false);
    }
  };

  const handleTest = async (device: IoTDevice) => {
    setTesting(device.id);
    try {
      if (device.source === "main-access") {
        const result = await triggerShellyDoor({ clubId, doorName: "Admin test" });
        toast.success(result.message);
        return;
      }
      const res = await control.mutateAsync({
        deviceId: device.id,
        action: device.control_mode === "pulse" ? "pulse" : "status",
      });
      toast.success(
        device.control_mode === "pulse"
          ? `${device.name} pulsed`
          : `${device.name} is ${res?.online === false ? "offline" : res?.state === true ? "on" : res?.state === false ? "off" : "unknown"}`,
      );
    } catch (e: any) {
      toast.error(e?.message || "Test failed");
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="space-y-3 md:mt-4 md:space-y-4">
      <ClubLocationCard clubId={clubId} />
      <Card className="border-0 shadow-none md:border md:shadow-sm">
        <CardHeader className="px-1 pb-2 pt-1 md:px-6 md:pb-3 md:pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="w-4 h-4 text-primary" /> IoT / Shelly Connections
              </CardTitle>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground md:text-sm">
                Configure one Shelly relay per court, manage club access, and add other connected
                equipment such as geysers, air conditioners and pumps.
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 px-3"
                asChild
              >
                <a
                  href="/downloads/shelly-club-setup-guide.pdf"
                  download="Shelly Club Setup Guide.pdf"
                  aria-label="Download the Shelly club setup guide"
                >
                  <Download className="w-3.5 h-3.5" /> Setup guide
                </a>
              </Button>
              <Button
                size="sm"
                className="h-9 shrink-0 gap-1.5 px-3"
                onClick={() => setAddPickerOpen(true)}
                aria-label="Add an IoT device"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      <ShellyCloudAccountCard clubId={clubId} />
      <IotConnectivityAlerts clubId={clubId} />

      {(isLoading || secretsLoading || courtsLoading) && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading devices…
        </div>
      )}

      {devicesError && allDevices.length === 0 && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-sm">
            <p className="font-medium text-destructive">The IoT device registry could not be loaded.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Existing Shelly setup is still being checked from the legacy configuration. If this
              message remains, the database migration needs to be applied.
            </p>
          </CardContent>
        </Card>
      )}

      <Tabs
        value={mobileCategory}
        onValueChange={(value) => setMobileCategory(value as DeviceCategory)}
        className="md:hidden"
      >
        <TabsList className="grid h-auto w-full grid-cols-3 rounded-xl p-1">
          {DEVICE_CATEGORY_LIST.map((group) => {
            const Icon = group.icon;
            return (
              <TabsTrigger key={group.slug} value={group.slug} className="gap-1.5 px-2 py-2 text-xs">
                <Icon className={cn("size-3.5", group.accent)} />
                <span className="truncate">{group.label}</span>
                <span className="text-[10px] text-muted-foreground">{grouped[group.slug].length}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="overflow-hidden rounded-xl border bg-card md:grid md:grid-cols-3 md:items-start md:gap-4 md:overflow-visible md:rounded-none md:border-0 md:bg-transparent">
        {DEVICE_CATEGORY_LIST.map((group) => {
        const Icon = group.icon;
        const rows = grouped[group.slug];
        const configuredCount = rows.filter((device) => device.configured).length;
        return (
          <Card
            key={group.slug}
            className={cn(
              "h-full rounded-none border-0 shadow-none md:block md:rounded-xl md:border md:shadow-sm",
              mobileCategory !== group.slug && "hidden",
            )}
          >
            <CardHeader className="px-3 pb-2 pt-3 md:px-6 md:pt-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Icon className={cn("w-4 h-4", group.accent)} />
                    {group.label}
                    {group.restricted && (
                      <Badge variant="outline" className="hidden h-5 gap-1 text-[10px] font-normal sm:inline-flex">
                        <ShieldCheck className="w-3 h-3" /> Admin & staff only
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="mt-1 hidden text-xs text-muted-foreground md:block">{group.description}</p>
                </div>
                <Badge variant="secondary" className="shrink-0 text-[10px]">
                  {rows.length === 0 ? "No devices" : `${configuredCount}/${rows.length} set up`}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-1 px-2 pb-3 md:space-y-3 md:px-6 md:pb-6">
              {rows.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">{group.emptyHint}</p>
              ) : (
                rows.map((device) => {
                  const DeviceIcon = deviceIcon(device);
                  const behaviour = describeDeviceSchedule(device) ?? describeDeviceBehaviour(device);
                  return (
                    <div
                      key={device.id}
                      className="relative overflow-hidden rounded-lg border-0 bg-card/80 md:rounded-xl md:border md:shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDevice(device)}
                        className="absolute inset-0 z-10 md:hidden"
                        aria-label={`Open ${device.name}`}
                      />
                      <div className="grid min-h-14 grid-cols-[40px_minmax(0,1fr)_16px] items-center gap-2.5 px-1 py-1.5 md:grid-cols-[64px_1fr] md:items-start md:gap-3 md:p-3">
                        <button
                          type="button"
                          onClick={() => setSelectedDevice(device)}
                          aria-label={`View details for ${device.name}`}
                          title={`View ${device.name}`}
                          className={cn(
                            "relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border md:h-14 md:w-14 md:rounded-2xl",
                            "bg-gradient-to-br from-muted/80 to-muted/40",
                            "transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          )}
                        >
                          <div
                            className={cn(
                              "absolute inset-0 opacity-100 bg-gradient-to-br",
                              CATEGORY_THUMBNAIL_BG[device.category],
                            )}
                          />
                          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.35),transparent_60%)]" />
                          <div className="absolute inset-x-1 bottom-1 hidden rounded-full bg-background/80 px-1 py-0.5 text-center text-[8px] font-medium uppercase tracking-wide text-muted-foreground md:block">
                            {group.label}
                          </div>
                          <DeviceIcon className="relative z-10 h-5 w-5 text-foreground drop-shadow-sm md:h-7 md:w-7" />
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <p className="min-w-0 flex-1 truncate text-sm font-semibold">{device.name}</p>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "h-5 shrink-0 gap-1 px-1.5 text-[9px]",
                                    device.configured
                                      ? "border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                                      : "border-amber-500/30 text-amber-700 dark:text-amber-400",
                                  )}
                                >
                                  {device.configured ? <CircleCheck className="size-3" /> : <CircleDashed className="size-3" />}
                                  {device.configured ? "Ready" : "Not set up"}
                                </Badge>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {[
                                  device.location,
                                  device.control_mode === "pulse" ? "Momentary" : "On / off",
                                  behaviour,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                              <p className="hidden text-[11px] text-muted-foreground md:block md:truncate">
                                {device.configured && device.shelly_device_id
                                  ? `Shelly ${device.shelly_device_id}:${device.shelly_channel}`
                                  : "Shelly relay details required"}
                              </p>
                            </div>

                            <div className="hidden shrink-0 items-center gap-1 sm:flex">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => setSelectedDevice(device)}
                                aria-label={`View ${device.name}`}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => openEditor(device)}
                                aria-label={`Edit ${device.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              {device.source === "registry" && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => setConfirmDelete(device)}
                                  aria-label={`Delete ${device.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 hidden items-center gap-2 md:flex">
                            {device.configured ? <Button
                              size="sm"
                              variant="outline"
                              className="h-8 shrink-0 gap-1.5 px-3"
                              disabled={testing === device.id || device.provider !== "shelly"}
                              onClick={() => handleTest(device)}
                            >
                              {testing === device.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                "Test"
                              )}
                            </Button> : (
                              <Button size="sm" onClick={() => openEditor(device)}>Set up</Button>
                            )}
                            {device.last_error && (
                              <p className="text-[11px] text-destructive truncate">
                                {device.last_error}
                              </p>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="size-4 text-muted-foreground md:hidden" />
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        );
        })}
      </div>

      {/* ── Add / edit ─────────────────────────────────────────────── */}
      <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg overflow-y-auto p-4 sm:p-6">
          {form && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {form.source === "court"
                    ? `Set up ${form.name}`
                    : form.source === "main-access"
                      ? "Set up main entrance"
                      : form.id ? "Edit device" : "Add device"}
                </DialogTitle>
                <DialogDescription>
                  {form.source === "court"
                    ? "This relay stays linked to the court for booking automation and light-fee billing."
                    : DEVICE_CATEGORY_META[form.category].description}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Group</Label>
                    <Select
                      value={form.category}
                      disabled={form.source !== "registry"}
                      onValueChange={(v) => {
                        const category = v as DeviceCategory;
                        setForm((p) =>
                          p
                            ? {
                                ...p,
                                category,
                                control_mode: p.id
                                  ? p.control_mode
                                  : DEVICE_CATEGORY_META[category].defaultControlMode,
                              }
                            : p,
                        );
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DEVICE_CATEGORY_LIST.map((g) => (
                          <SelectItem key={g.slug} value={g.slug}>
                            {g.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Icon</Label>
                    <Select value={form.icon} onValueChange={(v) => set("icon", v)} disabled={form.source !== "registry"}>
                      <SelectTrigger>
                        <SelectValue placeholder="Group default" />
                      </SelectTrigger>
                      <SelectContent>
                        {DEVICE_ICONS.map((i) => (
                          <SelectItem key={i.value} value={i.value}>
                            <span className="flex items-center gap-2">
                              <i.icon className="w-3.5 h-3.5" />
                              {i.label}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Name</Label>
                  <Input
                    value={form.name}
                    disabled={form.source !== "registry"}
                    placeholder="Clubhouse geyser"
                    onChange={(e) => set("name", e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {form.source === "court"
                      ? "Court names are managed under Courts & Bookings."
                      : form.source === "main-access"
                        ? "The primary entrance is created automatically for every club."
                        : "This is what appears on the dashboard — use the name members already say."}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label>Location (optional)</Label>
                  <Input
                    value={form.location}
                    disabled={form.source !== "registry"}
                    placeholder="Men's change room"
                    onChange={(e) => set("location", e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>How it switches</Label>
                  <Select
                    value={form.control_mode}
                    disabled={form.source !== "registry"}
                    onValueChange={(v) => set("control_mode", v as "toggle" | "pulse")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="toggle">
                        On / off — stays on until switched off
                      </SelectItem>
                      <SelectItem value="pulse">
                        Momentary — closes briefly, then releases
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {form.control_mode === "pulse"
                      ? "Shown as a button. Right for gates, door strikes and anything that self-closes."
                      : "Shown as a switch. Right for court lights and gadgets such as geysers, pumps and heaters."}
                  </p>
                </div>

                {form.control_mode === "pulse" ? (
                  <div className="space-y-1.5">
                    <Label>
                      {form.category === "access" ? "Manual unlock duration (seconds)" : "Pulse length (seconds)"}
                    </Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0.2}
                      max={120}
                      step={0.5}
                      value={form.pulse_ms}
                      onChange={(e) => set("pulse_ms", e.target.value)}
                    />
                    {form.category === "access" && (
                      <p className="text-[11px] text-muted-foreground">
                        How long the lock stays released after a member taps Open Door (the Shelly
                        relay's on / auto-off time). Around 3 seconds suits most doors. The door itself
                        can stay physically open after the lock re-engages.
                      </p>
                    )}
                    {form.category === "access" && form.source === "registry" && (
                      <div className="rounded-xl border bg-muted/20 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <Label className="text-sm">Age restriction</Label>
                            <p className="text-[11px] text-muted-foreground">
                              Members still see this door, but Open Door only unlocks for members whose ID
                              number or date of birth shows they meet the minimum age. Members with no age
                              details are asked to complete their profile.
                            </p>
                          </div>
                          <Switch
                            checked={form.age_restricted}
                            onCheckedChange={(v) => set("age_restricted", v)}
                          />
                        </div>
                        {form.age_restricted && (
                          <div className="flex items-center gap-2">
                            <Label className="text-xs">Minimum age</Label>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={120}
                              className="w-24 h-8"
                              value={form.min_age}
                              onChange={(e) => set("min_age", e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3">
                      <div className="min-w-0">
                        <Label className="text-sm">Invert relay output</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Switch this on if pressing the button locks the door instead of releasing it
                          (the lock is wired so the relay being on keeps it locked). The pulse then
                          switches the relay off for the unlock duration and back on.
                        </p>
                      </div>
                      <Switch
                        checked={form.output_inverted}
                        onCheckedChange={(v) => set("output_inverted", v)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Switch itself off after (minutes)</Label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1440}
                      placeholder="Leave blank to stay on until switched off"
                      value={form.auto_off_minutes}
                      onChange={(e) => set("auto_off_minutes", e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Set on a geyser. The relay counts down itself, so it still switches off if the
                      phone, the app or the network drops out.
                    </p>
                  </div>
                )}

                {form.source === "registry" && form.category === "gadgets" && form.control_mode === "toggle" && (
                  <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Label className="text-sm">Daily timer</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Automatically switch this gadget on and off at fixed club times.
                        </p>
                      </div>
                      <Switch
                        checked={form.schedule_enabled}
                        onCheckedChange={(v) => set("schedule_enabled", v)}
                      />
                    </div>

                    {form.schedule_enabled && (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label>Turn on</Label>
                            <Input
                              type="time" step={300}
                              value={form.schedule_on_time}
                              onChange={(e) => set("schedule_on_time", e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label>Turn off</Label>
                            <Input
                              type="time" step={300}
                              value={form.schedule_off_time}
                              onChange={(e) => set("schedule_off_time", e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Days</Label>
                          <div className="grid grid-cols-7 gap-1">
                            {[
                              [1, "M"],
                              [2, "T"],
                              [3, "W"],
                              [4, "T"],
                              [5, "F"],
                              [6, "S"],
                              [7, "S"],
                            ].map(([day, label]) => (
                              <Button
                                key={day}
                                type="button"
                                variant={form.schedule_days.includes(Number(day)) ? "default" : "outline"}
                                className="h-9 px-0 text-xs"
                                onClick={() => toggleScheduleDay(Number(day))}
                              >
                                {label}
                              </Button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Timezone</Label>
                          <Input
                            value={form.schedule_timezone}
                            placeholder="Africa/Johannesburg"
                            onChange={(e) => set("schedule_timezone", e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label>Controlled by</Label>
                  <Select
                    value={form.provider}
                    onValueChange={(v) => set("provider", v as "shelly" | "other")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="shelly">Shelly relay (via Shelly Cloud)</SelectItem>
                      <SelectItem value="other">Other / not connected yet</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {form.provider === "shelly" ? (
                  <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-3">
                    <div className={secrets?.shelly_auth_key ? "hidden" : "space-y-1.5 sm:col-span-3"}>
                      <Label>Shelly Cloud auth key</Label>
                      <Input
                        type="password"
                        value={form.auth_key}
                        placeholder="Paste the club's Shelly Cloud auth key"
                        className="font-mono text-xs"
                        onChange={(e) => set("auth_key", e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="iot-shelly-device-id">Shelly device ID</Label>
                      <Input
                        id="iot-shelly-device-id"
                        value={form.shelly_device_id}
                        placeholder="e8db84xxxxxx"
                        className="font-mono text-xs"
                        onChange={(e) => set("shelly_device_id", e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Channel</Label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={form.shelly_channel}
                        onChange={(e) => set("shelly_channel", e.target.value)}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground sm:col-span-3">
                      {secrets?.shelly_auth_key
                        ? "This device uses the club's Shelly Cloud account saved at the top of this page. Only the device ID, channel and BLE MAC are specific to this device."
                        : "Shared by every Shelly door, court light and gadget at this club. Saving the auth key or server URL here updates the club settings for all devices. Device ID, channel and BLE MAC stay specific to this device."}
                    </p>
                    <div className={secrets?.shelly_auth_key ? "hidden" : "space-y-1.5 sm:col-span-3"}>
                      <Label>Server URL (optional)</Label>
                      <Input
                        value={form.server_url}
                        placeholder="https://shelly-44-eu.shelly.cloud"
                        className="font-mono text-xs"
                        onChange={(e) => set("server_url", e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-3">
                      <Label htmlFor="iot-ble-mac">BLE MAC (optional)</Label>
                      <Input
                        id="iot-ble-mac"
                        value={form.ble_mac}
                        placeholder="AA:BB:CC:DD:EE:FF"
                        className="font-mono text-xs"
                        onChange={(e) => set("ble_mac", e.target.value)}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Filled automatically from a full Shelly device ID and saved with this device. Change it only if the device uses a different Bluetooth address.
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    The device is listed on the dashboard but can't be switched yet. SquashHub only
                    talks to Shelly relays at the moment.
                  </p>
                )}

                <div className="space-y-1.5">
                  <Label>Notes (optional)</Label>
                  <Textarea
                    rows={2}
                    value={form.notes}
                    placeholder="Breaker 4 in the DB board"
                    onChange={(e) => set("notes", e.target.value)}
                  />
                </div>

                {form.source === "registry" && <div className="grid items-end gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Order</Label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      value={form.sort_order}
                      onChange={(e) => set("sort_order", e.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-2.5">
                    <div className="min-w-0">
                      <Label className="text-sm">Device in use</Label>
                      <p className="text-[11px] text-muted-foreground">Switch off to retire it without deleting</p>
                    </div>
                    <Switch
                      checked={form.enabled}
                      onCheckedChange={(v) => set("enabled", v)}
                    />
                  </div>
                </div>}

                {form.source !== "court" && (
                  <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Label className="text-sm">Show on dashboard</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Give members a button for this device on their dashboard.
                        </p>
                      </div>
                      <Switch
                        checked={form.show_on_dashboard}
                        onCheckedChange={(v) => set("show_on_dashboard", v)}
                      />
                    </div>

                    {form.show_on_dashboard && (
                      <div className="space-y-1.5">
                        <Label className="text-sm">Who may use it</Label>
                        {permissionRoles.length === 0 ? (
                          <p className="text-[11px] text-muted-foreground">
                            Everyone at the club. Create roles under Permissions to limit this device
                            to certain people.
                          </p>
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-1.5">
                              {permissionRoles.map((role) => {
                                const on = form.dashboard_role_ids.includes(role.id);
                                return (
                                  <Button
                                    key={role.id}
                                    type="button"
                                    size="sm"
                                    variant={on ? "default" : "outline"}
                                    className="h-7 px-2.5 text-xs"
                                    onClick={() =>
                                      set(
                                        "dashboard_role_ids",
                                        on
                                          ? form.dashboard_role_ids.filter((id) => id !== role.id)
                                          : [...form.dashboard_role_ids, role.id],
                                      )
                                    }
                                  >
                                    {role.role_name}
                                  </Button>
                                );
                              })}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {form.dashboard_role_ids.length === 0
                                ? "No role picked — every eligible member sees this control."
                                : "Only members with a selected role (and club admins) see and use this control."}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(form.source === "main-access" || (form.source === "registry" && form.category === "access")) && (
                  <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Label className="text-sm">GPS geofence</Label>
                        <p className="text-[11px] text-muted-foreground">
                          When enabled, members must be within range to open the door.
                          The button stays visible and explains location problems when tapped.
                          Club admins keep remote access.
                        </p>
                      </div>
                      <Switch
                        checked={form.geofence_enabled}
                        onCheckedChange={(v) => set("geofence_enabled", v)}
                      />
                    </div>

                    {form.geofence_enabled && (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label>Latitude</Label>
                            <Input
                              value={form.geofence_lat}
                              placeholder="-25.474"
                              onChange={(e) => set("geofence_lat", e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label>Longitude</Label>
                            <Input
                              value={form.geofence_lng}
                              placeholder="30.970"
                              onChange={(e) => set("geofence_lng", e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5 sm:col-span-2">
                            <Label>Auto-unlock geofence radius (metres)</Label>
                            <Input
                              type="number"
                              min={5}
                              max={5000}
                              value={form.geofence_radius}
                              onChange={(e) => set("geofence_radius", e.target.value)}
                            />
                            <p className="text-[11px] text-muted-foreground">
                              Phone GPS is usually accurate to 5–20 m outdoors and worse indoors, so
                              30–75 m is a practical range.
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            if (!navigator.geolocation) {
                              toast.error("This device can't report its location.");
                              return;
                            }
                            navigator.geolocation.getCurrentPosition(
                              (pos) => {
                                set("geofence_lat", pos.coords.latitude.toFixed(6));
                                set("geofence_lng", pos.coords.longitude.toFixed(6));
                                toast.success("Location captured");
                              },
                              () => toast.error("Could not get your location"),
                              { enableHighAccuracy: true, timeout: 15000 },
                            );
                          }}
                        >
                          Use my current location (stand at the door)
                        </Button>
                        <div className="space-y-2 rounded-md border p-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <Label className="text-sm">Door button location check</Label>
                              <p className="text-[11px] text-muted-foreground">
                                The Open Door button stays visible to members allowed to use this door.
                                Tapping it checks their location and asks them to enable GPS or move closer
                                if needed. Club admins keep remote access.
                              </p>
                            </div>
                          </div>
                          {form.source === "main-access" && (
                            <div className="space-y-1.5">
                              <Label>Button radius (metres)</Label>
                              <Input
                                type="number"
                                min={10}
                                max={5000}
                                value={form.button_radius}
                                onChange={(e) => set("button_radius", e.target.value)}
                              />
                            </div>
                          )}
                          {form.source === "registry" && (
                            <p className="text-[11px] text-muted-foreground">Uses the geofence radius above.</p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                          <div className="min-w-0">
                            <Label className="text-sm">Automatically unlock when an authorised member enters the geofence</Label>
                            <p className="text-[11px] text-muted-foreground">
                              Opens once when an authorised member arrives inside the circle. It won't
                              open again while they stay inside — only after they have clearly left and
                              come back.
                            </p>
                          </div>
                          <Switch
                            checked={form.geofence_auto}
                            onCheckedChange={(v) => set("geofence_auto", v)}
                          />
                        </div>
                        {form.geofence_auto && (
                          <div className="space-y-1.5">
                            <Label>Geofence auto-unlock duration (seconds)</Label>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={120}
                              value={form.auto_seconds}
                              onChange={(e) => set("auto_seconds", e.target.value)}
                            />
                            <p className="text-[11px] text-muted-foreground">
                              How long the lock stays released after an automatic unlock. Set this
                              longer than the manual duration (about 12 seconds) because GPS can fire
                              before the member reaches the door. The door can stay physically open
                              after the lock re-engages.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setForm(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={savingForm}>
                  {savingForm && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                  {form.source === "registry"
                    ? (form.id ? "Save changes" : "Add device")
                    : "Save setup"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Delete ─────────────────────────────────────────────────── */}
      <AlertDialog open={!!confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirmDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The device disappears from the dashboard and can no longer be switched from SquashHub.
              The relay itself is untouched. To take it off the dashboard temporarily, switch off
              "Show on dashboard" instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (!confirmDelete) return;
                try {
                  await del.mutateAsync(confirmDelete.id);
                  toast.success("Device removed");
                } catch (e: any) {
                  toast.error(e?.message || "Could not remove the device");
                } finally {
                  setConfirmDelete(null);
                }
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={addPickerOpen} onOpenChange={setAddPickerOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Plus className="h-5 w-5" />
              </span>
              Add an IoT device
            </DialogTitle>
            <DialogDescription>
              Court-light slots come from the court list. Access and gadgets can be added as needed.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 pt-2 sm:grid-cols-3 sm:gap-3">
            {ADD_OPTIONS.map((option) => {
              const Icon = DEVICE_CATEGORY_META[option.category].icon;
              return (
                <button
                key={option.category}
                type="button"
                className={cn(
                  "group grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-muted/15 p-3 text-left transition-colors sm:block sm:min-h-40 sm:rounded-2xl sm:p-4",
                  "focus-visible:outline-none focus-visible:ring-2",
                  ADD_OPTION_STYLES[option.category].surface,
                  ADD_OPTION_STYLES[option.category].ring,
                )}
                onClick={() => {
                  if (option.category === "lights") {
                    const nextCourt = grouped.lights.find((device) => !device.configured);
                    if (!nextCourt) {
                      toast.info(
                        grouped.lights.length === 0
                          ? "Add the club's courts under Courts & Bookings first."
                          : "Every court light is already configured. Use Edit on a court to change it.",
                      );
                      setAddPickerOpen(false);
                      return;
                    }
                    openEditor(nextCourt);
                  } else {
                    setForm({
                      ...emptyForm(option.category),
                      auth_key: secrets?.shelly_auth_key || "",
                      server_url: secrets?.shelly_server_url || "",
                    });
                  }
                  setAddPickerOpen(false);
                }}
              >
                <div
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl sm:mb-5 sm:rounded-2xl",
                    ADD_OPTION_STYLES[option.category].icon,
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{option.title}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground sm:mt-2 sm:line-clamp-none">{option.description}</p>
                </div>
                <span className="text-muted-foreground transition-transform group-hover:translate-x-0.5">→</span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedDevice} onOpenChange={(open) => !open && setSelectedDevice(null)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-xl overflow-hidden p-4 sm:p-6">
          {selectedDevice && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {(() => {
                    const Icon = deviceIcon(selectedDevice);
                    return <Icon className="w-5 h-5 text-primary" />;
                  })()}
                  {selectedDevice.name}
                </DialogTitle>
                <DialogDescription>
                  {selectedDevice.source === "court"
                    ? "Court-linked Shelly relay details"
                    : selectedDevice.source === "main-access"
                      ? "Main entrance Shelly relay details"
                      : `${DEVICE_CATEGORY_META[selectedDevice.category].label} device details`}
                </DialogDescription>
              </DialogHeader>
              <div className="grid max-h-[calc(90dvh-8rem)] gap-4 overflow-y-auto pr-1 sm:grid-cols-[132px_1fr]">
                <div
                  className={cn(
                    "flex h-24 items-center justify-center rounded-xl border p-5 sm:aspect-square sm:h-auto sm:self-start",
                    "bg-gradient-to-br from-muted/80 to-muted/40",
                    "relative overflow-hidden",
                  )}
                >
                  <div
                    className={cn(
                      "absolute inset-0 bg-gradient-to-br opacity-100",
                      CATEGORY_THUMBNAIL_BG[selectedDevice.category],
                    )}
                  />
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.35),transparent_60%)]" />
                  <div className="absolute inset-x-3 bottom-2 rounded-full bg-background/80 px-2 py-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {DEVICE_CATEGORY_META[selectedDevice.category].label}
                  </div>
                  {(() => {
                    const Icon = deviceIcon(selectedDevice);
                    return <Icon className="relative z-10 h-10 w-10 text-foreground drop-shadow-sm sm:h-12 sm:w-12" />;
                  })()}
                </div>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Group</p>
                      <p className="font-medium">{DEVICE_CATEGORY_META[selectedDevice.category].label}</p>
                    </div>
                    <div className="rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Switching</p>
                      <p className="font-medium">
                        {selectedDevice.control_mode === "pulse" ? "Momentary" : "On / off"}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Provider</p>
                      <p className="font-medium capitalize">{selectedDevice.provider}</p>
                    </div>
                    <div className="rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Status</p>
                      <p className="font-medium">{selectedDevice.configured ? "Configured" : "Not set up"}</p>
                    </div>
                    <div className="col-span-2 rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Managed from</p>
                      <p className="font-medium">
                        {selectedDevice.source === "court"
                          ? "Court configuration"
                          : selectedDevice.source === "main-access"
                            ? "Main entrance configuration"
                            : "IoT device registry"}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-xl border bg-muted/25 p-3">
                      <p className="text-xs text-muted-foreground">Behaviour</p>
                      <p className="font-medium">
                        {describeDeviceSchedule(selectedDevice) ??
                          describeDeviceBehaviour(selectedDevice) ??
                          (selectedDevice.control_mode === "pulse" ? "Momentary" : "On / off")}
                      </p>
                    </div>
                    {selectedDevice.provider === "shelly" && (
                      <div className="col-span-2 rounded-xl border bg-muted/25 p-3">
                        <p className="text-xs text-muted-foreground">Shelly device</p>
                        <p className="font-medium">
                          {selectedDevice.shelly_device_id
                            ? `Device ${selectedDevice.shelly_device_id}, channel ${selectedDevice.shelly_channel}`
                            : "Not linked"}
                        </p>
                      </div>
                    )}
                    {selectedDevice.server_url && (
                      <div className="col-span-2 rounded-xl border bg-muted/25 p-3">
                        <p className="text-xs text-muted-foreground">Shelly server</p>
                        <p className="break-all font-mono text-xs font-medium">{selectedDevice.server_url}</p>
                      </div>
                    )}
                    {selectedDevice.ble_mac && (
                      <div className="col-span-2 rounded-xl border bg-muted/25 p-3">
                        <p className="text-xs text-muted-foreground">BLE fallback MAC</p>
                        <p className="font-mono text-xs font-medium">{selectedDevice.ble_mac}</p>
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Location</p>
                    <p className="text-sm">{selectedDevice.location || "Not set"}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Notes</p>
                    <p className="text-sm whitespace-pre-wrap">{selectedDevice.notes || "No notes added"}</p>
                  </div>
                  {selectedDevice.last_error && (
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Last error</p>
                      <p className="text-sm text-destructive whitespace-pre-wrap">
                        {selectedDevice.last_error}
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <DialogFooter className="grid grid-cols-2 gap-2 sm:flex sm:justify-between">
                <div className="flex gap-2">
                  {selectedDevice.source === "registry" && (
                    <Button
                      variant="ghost"
                      className="flex-1 text-destructive hover:text-destructive sm:flex-none"
                      onClick={() => {
                        setSelectedDevice(null);
                        setConfirmDelete(selectedDevice);
                      }}
                    >
                      <Trash2 className="mr-1.5 size-4" /> Remove
                    </Button>
                  )}
                  {selectedDevice.configured && (
                    <Button
                      variant="outline"
                      className="flex-1 sm:flex-none"
                      disabled={testing === selectedDevice.id || selectedDevice.provider !== "shelly"}
                      onClick={() => handleTest(selectedDevice)}
                    >
                      {testing === selectedDevice.id && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                      Test
                    </Button>
                  )}
                </div>
                <div className="col-span-2 flex gap-2 sm:col-auto">
                  <Button className="flex-1 sm:flex-none" variant="outline" onClick={() => setSelectedDevice(null)}>
                    Close
                  </Button>
                  <Button className="flex-1 sm:flex-none" onClick={() => openEditor(selectedDevice)}>
                    {selectedDevice.configured ? "Edit setup" : "Set up device"}
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
