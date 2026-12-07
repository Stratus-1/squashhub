import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, LocateFixed, Lock, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { CLUB_RADIUS_DEFAULT, CLUB_RADIUS_MAX, CLUB_RADIUS_MIN } from "@/lib/booking-arrival";

/**
 * One club location for everything: doors, lights and every other Shelly device
 * of the club use these coordinates. Saving copies them to the main door and to
 * each device; their own on/off switches and distances are left as they are.
 */
export function ClubLocationCard({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const { data: saved } = useQuery({
    queryKey: ["club-location", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await fromExt("clubs").select("geo_latitude, geo_longitude, geo_radius_m").eq("id", clubId).maybeSingle();
      if (error) throw error;
      return data as { geo_latitude: number | null; geo_longitude: number | null; geo_radius_m: number | null } | null;
    },
  });
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radius, setRadius] = useState(String(CLUB_RADIUS_DEFAULT));
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  // A saved location is locked against accidental changes until Edit is pressed.
  const [editing, setEditing] = useState(false);
  const hasSaved = saved?.geo_latitude != null && saved?.geo_longitude != null;
  const locked = hasSaved && !editing;
  const resetToSaved = () => {
    setLat(saved?.geo_latitude == null ? "" : String(saved.geo_latitude));
    setLng(saved?.geo_longitude == null ? "" : String(saved.geo_longitude));
    setRadius(String(saved?.geo_radius_m ?? CLUB_RADIUS_DEFAULT));
  };

  useEffect(() => {
    setLat(saved?.geo_latitude == null ? "" : String(saved.geo_latitude));
    setLng(saved?.geo_longitude == null ? "" : String(saved.geo_longitude));
    setRadius(String(saved?.geo_radius_m ?? CLUB_RADIUS_DEFAULT));
  }, [saved?.geo_latitude, saved?.geo_longitude, saved?.geo_radius_m]);

  const dirty =
    lat !== (saved?.geo_latitude == null ? "" : String(saved.geo_latitude)) ||
    lng !== (saved?.geo_longitude == null ? "" : String(saved.geo_longitude)) ||
    radius !== String(saved?.geo_radius_m ?? CLUB_RADIUS_DEFAULT);

  const useMyPosition = () => {
    if (!navigator.geolocation) { toast.error("This device does not share its location"); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        toast.success(`Position read (accurate to about ${Math.round(pos.coords.accuracy)} m). Check it, then save.`);
      },
      () => { setLocating(false); toast.error("Could not read your position. Allow location for SquashHub and try again."); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  };

  const save = async () => {
    const la = Number(lat), lo = Number(lng), r = Math.round(Number(radius));
    if (lat.trim() === "" || lng.trim() === "" || !Number.isFinite(la) || !Number.isFinite(lo) || la < -90 || la > 90 || lo < -180 || lo > 180) {
      toast.error("Enter the club's coordinates, or use your current position while at the club"); return;
    }
    if (!Number.isFinite(r) || r < CLUB_RADIUS_MIN || r > CLUB_RADIUS_MAX) {
      toast.error(`The distance must be between ${CLUB_RADIUS_MIN} and ${CLUB_RADIUS_MAX} metres`); return;
    }
    setBusy(true);
    const { error } = await rpcExt("set_club_location", { _club_id: clubId, _latitude: la, _longitude: lo, _radius_m: r });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Club location saved for the door, lights and all devices");
    setEditing(false);
    for (const key of ["club-location", "iot-club-door", "club-devices", "my-club", "club-by-subdomain", "admin-club"]) qc.invalidateQueries({ queryKey: [key] });
  };

  return (
    <Card data-testid="club-location-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><MapPin className="h-4 w-4 text-primary" /> Club location</CardTitle>
        <p className="text-xs text-muted-foreground">
          One location for the whole club. The door, the lights and every other Shelly device use these coordinates.
          Each device keeps its own on/off switch and its own distance.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_140px]">
          <div className="space-y-1">
            <Label htmlFor="club-geo-lat" className="text-xs">Latitude</Label>
            <Input id="club-geo-lat" disabled={locked} inputMode="decimal" className="h-9 text-sm" placeholder="-25.746100" value={lat} onChange={(e) => setLat(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="club-geo-lng" className="text-xs">Longitude</Label>
            <Input id="club-geo-lng" disabled={locked} inputMode="decimal" className="h-9 text-sm" placeholder="28.188100" value={lng} onChange={(e) => setLng(e.target.value)} />
          </div>
          <div className="col-span-2 space-y-1 sm:col-span-1">
            <Label htmlFor="club-geo-radius" className="text-xs">Distance (metres)</Label>
            <Input id="club-geo-radius" disabled={locked} type="number" min={CLUB_RADIUS_MIN} max={CLUB_RADIUS_MAX} inputMode="numeric" className="h-9 text-sm" value={radius} onChange={(e) => setRadius(e.target.value)} />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          The distance is how close a player must be to count as "at the club" for the arrival check on courts (50 m is usual).
        </p>
        {locked ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="club-location-locked">
              <Lock className="h-3.5 w-3.5" /> Saved and locked. Press Edit to change it.
            </span>
            <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={useMyPosition} disabled={locating}>
              <LocateFixed className="h-3.5 w-3.5" /> {locating ? "Reading position…" : "Use my current position"}
            </Button>
            <Button type="button" size="sm" className="h-9" onClick={save} disabled={busy || !dirty}>
              {busy ? "Saving…" : "Save club location"}
            </Button>
            {hasSaved && (
              <Button type="button" size="sm" variant="ghost" className="h-9" onClick={() => { resetToSaved(); setEditing(false); }} disabled={busy}>
                Cancel
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
