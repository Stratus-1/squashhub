import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link, useSearchParams } from "react-router-dom";
import { EditLock, useEditLock } from "./setup/EditLock";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Club, useUpdateClub } from "@/hooks/use-club";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { useClubCurrency } from "@/hooks/use-currency";
import { ARRIVAL_GRACE_MAX, ARRIVAL_GRACE_MIN, ArrivalPenaltyScope, arrivalPenaltyScope, clampGraceMinutes } from "@/lib/booking-arrival";

type CourtRow = { id: number; name: string; arrival_check_enabled?: boolean | null };
type ArrivalRow = {
  booking_id: string; court_name: string; date: string; start_time: string; end_time: string;
  booker: string | null; opponent: string | null; status: string; released_at: string | null;
  no_show_at: string | null; arrived_source: string | null; penalty: string | null;
};

const ARRIVED_BY: Record<string, string> = {
  geofence: "arrived (phone at the club)", manual: "arrived (tapped I'm here)", door: "arrived (opened the door)", admin: "marked arrived by an admin",
};

/** Hourly light fee from what the admin typed: never negative, cents at most, blank or junk = 0 (no fee). */
export function lightFeeFromInput(raw: string): number {
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

/**
 * Booking rules: court lights that go on with every booking, and the arrival
 * check per court. Automatic lights are standard for integrated clubs; arrival
 * checks remain opt-in and unticked courts behave exactly as before.
 */
export function LightsArrivalCard({ club }: { club: Club }) {
  const c = club as any;
  const qc = useQueryClient();
  const updateClub = useUpdateClub();
  const { symbol } = useClubCurrency();
  const [searchParams] = useSearchParams();
  const penaltiesSearch = (() => { const next = new URLSearchParams(searchParams); next.set("rule", "penalties"); return next.toString(); })();
  const noShowFee = Number(c.peak_no_show_fee ?? 0);
  const penaltiesOn = !!c.peak_penalties_enabled && noShowFee > 0;
  const PENALTY_CHOICES: { value: ArrivalPenaltyScope; label: string }[] = [
    { value: "none", label: "No penalty" },
    { value: "peak", label: "Charge the penalty only in peak time" },
    { value: "any", label: "Charge the penalty at any time" },
  ];
  const { data: courts = [] } = useQuery({
    queryKey: ["club-courts", club.id],
    queryFn: async () => {
      const { data, error } = await fromExt("courts").select("*").eq("club_id", club.id).eq("is_external", false).order("name");
      if (error) throw error;
      return data as CourtRow[];
    },
  });
  const savedAny = courts.some((x) => x.arrival_check_enabled);
  // Nothing is saved until the admin clicks Edit and then Save, so a stray click cannot change a fee or a rule.
  const saved = () => ({
    fee: String(Number(c.light_fee_per_hour ?? 0)),
    minutes: String(c.arrival_grace_minutes ?? 10),
    lightsOff: c.arrival_lights_off !== false,
    release: c.arrival_release_slot !== false,
    scope: arrivalPenaltyScope(c.arrival_penalty_scope),
    courts: Object.fromEntries(courts.map((x) => [x.id, !!x.arrival_check_enabled])) as Record<number, boolean>,
  });
  const [f, setF] = useState(saved);
  const lock = useEditLock(() => setF(saved()));
  const [saving, setSaving] = useState(false);
  const courtsKey = courts.map((x) => `${x.id}:${x.arrival_check_enabled ? 1 : 0}`).join(",");
  useEffect(() => { if (!lock.editing) setF(saved()); }, [club.id, c.light_fee_per_hour, c.arrival_grace_minutes, c.arrival_lights_off, c.arrival_release_slot, c.arrival_penalty_scope, courtsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const anyCourt = courts.some((x) => f.courts[x.id]);
  const scope = f.scope;
  const hasLocation = c.geo_latitude != null && c.geo_longitude != null;

  const { data: today = [] } = useQuery({
    queryKey: ["club-arrival-today", club.id],
    enabled: savedAny,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await rpcExt("club_arrival_today", { _club_id: club.id });
      if (error) throw error;
      return (Array.isArray(data) ? data : []) as ArrivalRow[];
    },
  });

  const saveAll = async () => {
    setSaving(true);
    try {
      const fee = lightFeeFromInput(f.fee);
      await updateClub.mutateAsync({
        id: club.id,
        light_fee_per_hour: fee,
        arrival_grace_minutes: clampGraceMinutes(f.minutes),
        arrival_lights_off: f.lightsOff || f.release,
        arrival_release_slot: f.release,
        arrival_penalty_scope: f.scope,
      } as any);
      for (const court of courts.filter((x) => !!x.arrival_check_enabled !== !!f.courts[x.id])) {
        const { error } = await fromExt("courts").update({ arrival_check_enabled: !!f.courts[court.id] }).eq("id", court.id);
        if (error) throw error;
      }
      qc.invalidateQueries({ queryKey: ["club-courts"] });
      toast.success("Court lights and arrival check saved");
      lock.done();
    } catch (e: any) { toast.error(e.message || "Failed to save"); }
    finally { setSaving(false); }
  };
  const act = async (fn: string, row: ArrivalRow, done: string) => {
    const { error } = await rpcExt(fn, { _booking_id: row.booking_id });
    if (error) { toast.error(error.message); return; }
    toast.success(done);
    qc.invalidateQueries({ queryKey: ["club-arrival-today"] });
  };

  if (!c.lights_integration_enabled) return null;

  return (
    <Card className="space-y-3 p-4" data-testid="lights-arrival-card">
      <div>
        <Label className="text-xs font-semibold">6. Court lights and arrival check</Label>
        <p className="text-[10px] text-muted-foreground">Lights are automatic. Arrival checks stay off until you switch them on.</p>
      </div>

      <div className="text-[11px] leading-tight">
        Lights go on automatically with every booking
        <p className="text-[10px] text-muted-foreground">
          Automatic for every ordinary member booking at clubs using SquashHub lights. Events, tournaments and maintenance bookings keep their own setting.
        </p>
      </div>

      <EditLock editing={lock.editing} onEdit={lock.edit} onCancel={lock.cancel} onSave={saveAll} saving={saving} title="court lights and arrival check" className="border-t pt-3">
      <div className="space-y-1">
        <label className="flex flex-wrap items-center gap-2 text-[11px]">
          Light fee charged to members
          <span className="text-muted-foreground">{symbol}</span>
          <input
            type="number" min={0} step="0.01" inputMode="decimal" value={f.fee}
            aria-label="Light fee per hour"
            onChange={(e) => setF((p) => ({ ...p, fee: e.target.value }))}
            className="h-7 w-20 rounded-md border border-input bg-background px-1 text-xs text-foreground"
          />
          per hour
        </label>
        <p className="text-[10px] text-muted-foreground">
          Charged to the member's account for the time the lights were on. Enter 0 if members do not pay for lights.
        </p>
      </div>

      <div className="space-y-2 border-t pt-3">
        <p className="text-[11px] leading-tight">
          Check that players arrive (geofence)
          <span className="block text-[10px] text-muted-foreground">
            Tick the courts to check. If neither player is at the club in time, the lights go off and the slot opens for others.
            A court that is not ticked works as before and needs no location.
          </span>
        </p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4" data-testid="arrival-courts">
          {courts.map((court) => (
            <label key={court.id} className="flex cursor-pointer items-center gap-2 text-[11px]">
              <input
                type="checkbox"
                checked={!!f.courts[court.id]}
                onChange={(e) => setF((p) => ({ ...p, courts: { ...p.courts, [court.id]: e.target.checked } }))}
                aria-label={`${court.name}: check that players arrive`}
              />
              {court.name}
            </label>
          ))}
        </div>

        {anyCourt && !hasLocation && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive" role="alert">
            No club location is saved yet, so nothing is checked. Set it under IoT / Shelly → Club location.
          </p>
        )}

        {anyCourt && (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
            <label className="flex flex-wrap items-center gap-2 text-[11px]">
              Minutes after the booking's start time before we check
              <input
                type="number" min={ARRIVAL_GRACE_MIN} max={ARRIVAL_GRACE_MAX} inputMode="numeric" value={f.minutes}
                aria-label="Minutes to wait after the start time"
                onChange={(e) => setF((p) => ({ ...p, minutes: e.target.value }))}
                className="h-7 w-14 rounded-md border border-input bg-background px-1 text-xs text-foreground"
              />
              <span className="text-[10px] text-muted-foreground">({ARRIVAL_GRACE_MIN}–{ARRIVAL_GRACE_MAX})</span>
            </label>
            <p className="text-[10px] text-muted-foreground">
              Example: a 18:00 booking is checked at {`18:${String(clampGraceMinutes(f.minutes)).padStart(2, "0")}`}. If neither player is at the club by then, this happens:
            </p>
            <label className="flex items-center justify-between gap-3 text-[11px]">
              Switch the lights off if nobody arrives
              <Switch
                aria-label="Switch the lights off if nobody arrives"
                checked={f.lightsOff || f.release}
                disabled={f.release}
                onCheckedChange={(on) => setF((p) => ({ ...p, lightsOff: on }))}
              />
            </label>
            <label className="flex items-start justify-between gap-3 text-[11px]">
              <span className="leading-tight">
                Open the slot for other members
                <span className="block text-[10px] text-muted-foreground">
                  The booking is released (the lights then go off too). Only the minutes the lights were on are charged and both players get
                  a notice in SquashHub.
                </span>
              </span>
              <Switch
                aria-label="Open the slot for other members"
                checked={f.release}
                onCheckedChange={(on) => setF((p) => ({ ...p, release: on }))}
              />
            </label>

            <fieldset className="space-y-1 border-t pt-2" data-testid="arrival-penalty">
              <legend className="text-[11px] font-medium">No-show penalty when nobody arrives</legend>
              {PENALTY_CHOICES.map((o) => (
                <label key={o.value} className="flex cursor-pointer items-center gap-2 text-[11px]">
                  <input
                    type="radio" name="arrival-penalty-scope" value={o.value} checked={scope === o.value}
                    onChange={() => setF((p) => ({ ...p, scope: o.value }))}
                  />
                  {o.label}
                </label>
              ))}
              <p className="text-[10px] text-muted-foreground">
                {penaltiesOn
                  ? `The amount is your no-show penalty of ${symbol}${noShowFee}, charged once per booking to the member who booked.`
                  : scope === "none"
                    ? "The amount comes from your no-show penalty."
                    : "Nothing is charged yet: penalties are switched off or the no-show penalty is 0."}{" "}
                <Link to={{ search: penaltiesSearch }} replace className="pointer-events-auto underline">Set it under Late cancellations &amp; penalties</Link>
              </p>
            </fieldset>
          </div>
        )}
      </div>
      </EditLock>

      <div className="space-y-2">

        {savedAny && today.length > 0 && (
          <div className="space-y-1" data-testid="arrival-today">
            <p className="text-[11px] font-medium">Today and yesterday</p>
            {today.map((row) => {
              const released = row.status === "cancelled" && !!row.released_at;
              const state = released
                ? `released ${new Date(row.released_at!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}, nobody arrived${row.penalty === "charged" ? " · penalty charged" : ""}`
                : row.arrived_source
                  ? ARRIVED_BY[row.arrived_source] ?? "arrived"
                  : row.no_show_at ? "nobody arrived, lights off" : "waiting";
              return (
                <div key={row.booking_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-2 py-1 text-[11px]">
                  <span className="min-w-0">
                    <b>{row.court_name} {row.start_time.slice(0, 5)}</b> · {row.booker || "Member"}{row.opponent ? ` v ${row.opponent}` : ""}
                    <span className="block text-[10px] text-muted-foreground">{row.date} · {state}</span>
                  </span>
                  {released ? (
                    <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => act("admin_restore_released_booking", row, "Booking restored")}>Restore</Button>
                  ) : !row.arrived_source && row.status === "active" ? (
                    <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => act("admin_mark_booking_arrived", row, "Marked as arrived")}>Mark arrived</Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
