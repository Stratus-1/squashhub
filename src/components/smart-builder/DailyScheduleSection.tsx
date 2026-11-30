import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { daySlots, fillDay, gameSlotKey, isLocked, slotKey, clashAt, type DailyGame, type DayPlan, type Slot } from "@/lib/tournaments/daily-schedule";

type Game = DailyGame & { group_number?: number | null; pool_number?: number | null };
type Props = { tournamentId: string };

/** Manage Tournament → Daily schedule: pick which games play each day and place them in court slots. */
export function DailyScheduleSection({ tournamentId }: Props) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<DayPlan[]>([]);
  const [settings, setSettings] = useState<{ enabled?: boolean; released?: Record<string, string | null> }>({});
  const [slotMin, setSlotMin] = useState(25);
  const [day, setDay] = useState("");
  const [games, setGames] = useState<Game[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [courts, setCourts] = useState<Map<number, string>>(new Map());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [replacing, setReplacing] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [{ data: t }, { data: m }, { data: n }] = await Promise.all([
      fromExt("tournaments").select("beta_lifecycle,match_duration_minutes,club_id").eq("id", tournamentId).maybeSingle(),
      fromExt("club_champs_matches").select("id,status,winner_member_id,is_bye,scheduled_date,scheduled_time,court_id,player_a_member_id,partner_a_member_id,player_b_member_id,partner_b_member_id,group_number,pool_number").eq("champ_id", tournamentId),
      rpcExt("tournament_member_names", { p_champ_id: tournamentId }),
    ]);
    const d: DayPlan[] = t?.beta_lifecycle?.format_plan?.days ?? [];
    setDays(d); setSettings(t?.beta_lifecycle?.daily_schedule ?? {});
    if (t?.match_duration_minutes) setSlotMin(t.match_duration_minutes);
    setDay((cur) => cur || d[0]?.date || "");
    setGames((m ?? []) as Game[]);
    setNames(new Map(((n ?? []) as any[]).map((r) => [r.id, r.name])));
    if (t?.club_id) { const { data: c } = await fromExt("courts").select("id,name").eq("club_id", t.club_id); setCourts(new Map(((c ?? []) as any[]).map((r) => [Number(r.id), r.name]))); }
  };
  useEffect(() => { if (open) load().catch((e) => toast.error(e.message)); }, [open, tournamentId]);

  const dayPlan = days.find((d) => d.date === day);
  const slots = useMemo(() => (dayPlan ? daySlots(dayPlan, slotMin) : []), [dayPlan, slotMin]);
  const bySlot = useMemo(() => new Map(games.map((g) => [gameSlotKey(g), g] as const).filter(([k]) => k)), [games]);
  const unscheduled = games.filter((g) => !isLocked(g) && !g.scheduled_date);
  const label = (g: Game) => {
    const side = (a?: string | null, b?: string | null) => [a, b].filter(Boolean).map((id) => names.get(id!) ?? "?").join(" & ") || "TBD";
    return `${side(g.player_a_member_id, g.partner_a_member_id)} v ${side(g.player_b_member_id, g.partner_b_member_id)}`;
  };
  const remainingSlots = days.filter((d) => d.date >= day).reduce((n, d) => n + daySlots(d, slotMin).length, 0)
    - games.filter((g) => g.scheduled_date && g.scheduled_date >= day && !isLocked(g)).length;
  const released = !!settings.released?.[day];

  const write = async (id: string, s: Slot | null) => {
    const { error } = await rpcExt("champ_set_day_slot", { p_match: id, p_date: s?.date ?? null, p_time: s?.time ?? null, p_court: s?.courtId ?? null });
    if (error) throw error;
  };
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await load(); } catch (e: any) { toast.error(e.message ?? String(e)); } finally { setBusy(false); } };

  const addPicked = () => run(async () => {
    const list = unscheduled.filter((g) => picked.has(g.id));
    const r = fillDay(list, slots, games);
    for (const p of r.placed) await write(p.id, p.slot);
    setPicked(new Set());
    toast.success(`${r.placed.length} game(s) placed${r.unplaced.length ? ` · ${r.unplaced.length} did not fit (no free slot without a clash)` : ""}`);
  });
  const autoFill = () => run(async () => {
    const left = new Map<string, number>();
    for (const g of unscheduled) for (const p of [g.player_a_member_id, g.player_b_member_id]) if (p) left.set(p, (left.get(p) ?? 0) + 1);
    const order = [...unscheduled].sort((a, b) => ((left.get(b.player_a_member_id!) ?? 0) + (left.get(b.player_b_member_id!) ?? 0)) - ((left.get(a.player_a_member_id!) ?? 0) + (left.get(a.player_b_member_id!) ?? 0)));
    const r = fillDay(order, slots, games);
    for (const p of r.placed) await write(p.id, p.slot);
    toast.success(`${r.placed.length} game(s) suggested and placed — remove or replace any you don't want.`);
  });
  const toggle = (patch: { enabled?: boolean; date?: string; released?: boolean }) => run(async () => {
    const { error } = await rpcExt("champ_daily_schedule_set", { p_tournament: tournamentId, p_enabled: patch.enabled ?? !!settings.enabled, p_date: patch.date ?? null, p_released: patch.released ?? null });
    if (error) throw error;
  });

  const times = [...new Set(slots.map((s) => s.time))];
  const courtIds = [...new Set(slots.map((s) => s.courtId))];

  return (
    <Card><CardContent className="space-y-3 p-4 text-xs">
      <button type="button" className="flex w-full items-center justify-between font-semibold text-sm" onClick={() => setOpen(!open)}>
        <span>Daily schedule {settings.enabled ? "· day by day" : ""}</span><span>{open ? "Hide" : "Open"}</span>
      </button>
      {open && <>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!settings.enabled} disabled={busy} onChange={(e) => toggle({ enabled: e.target.checked })} />
          Plan games day by day (players only see times for days you release)
        </label>
        {!days.length ? <p className="text-muted-foreground">Add days and courts in Courts &amp; Dates first.</p> : <>
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded border bg-background px-2 py-1" value={day} onChange={(e) => { setDay(e.target.value); setReplacing(null); }} aria-label="Day">
              {days.map((d) => <option key={d.date} value={d.date}>{new Date(d.date + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })}{settings.released?.[d.date] ? " · released" : ""}</option>)}
            </select>
            <label className="flex items-center gap-1">Slot <input type="number" min={5} className="w-14 rounded border bg-background px-1 py-0.5" value={slotMin} onChange={(e) => setSlotMin(Number(e.target.value) || 25)} /> min</label>
            <span>{slots.length} slots · {slots.filter((s) => bySlot.has(slotKey(s))).length} filled</span>
            <span className="text-muted-foreground">{unscheduled.length} games left · {remainingSlots} free slots from this day on</span>
            <Button size="sm" variant="outline" disabled={busy || !unscheduled.length} onClick={autoFill}>Auto-fill day</Button>
            {settings.enabled && <Button size="sm" disabled={busy} variant={released ? "outline" : "default"} onClick={() => toggle({ date: day, released: !released })}>{released ? "Unrelease day" : "Release day"}</Button>}
          </div>
          {unscheduled.length > 0 && remainingSlots < unscheduled.length && <p className="text-destructive">Not enough free slots left for all unscheduled games.</p>}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <div className="space-y-1">
              <div className="flex items-center justify-between font-semibold">
                <span>{replacing ? "Choose the replacement game" : "Unscheduled games"}</span>
                {replacing ? <Button size="sm" variant="ghost" onClick={() => setReplacing(null)}>Cancel</Button>
                  : <Button size="sm" disabled={busy || !picked.size} onClick={addPicked}>Add {picked.size || ""} to day</Button>}
              </div>
              <div className="max-h-96 space-y-0.5 overflow-auto rounded border p-1">
                {unscheduled.map((g) => {
                  const clash = replacing ? clashAt(g, replacing.date, replacing.time, games.filter((o) => gameSlotKey(o) !== slotKey(replacing))) : false;
                  return replacing ? (
                    <button key={g.id} type="button" disabled={busy || clash} className="block w-full rounded px-1 py-0.5 text-left hover:bg-muted disabled:opacity-50"
                      onClick={() => run(async () => { const old = bySlot.get(slotKey(replacing)); if (old) await write(old.id, null); await write(g.id, replacing); setReplacing(null); })}>
                      {label(g)}{clash ? " · already plays then" : ""}</button>
                  ) : (
                    <label key={g.id} className="flex items-center gap-1 px-1">
                      <input type="checkbox" checked={picked.has(g.id)} onChange={(e) => { const n = new Set(picked); e.target.checked ? n.add(g.id) : n.delete(g.id); setPicked(n); }} />
                      <span className="text-muted-foreground">G{g.group_number ?? "?"}{g.pool_number ? `/P${g.pool_number}` : ""}</span> {label(g)}
                    </label>
                  );
                })}
                {!unscheduled.length && <p className="p-1 text-muted-foreground">Every game has a slot.</p>}
              </div>
            </div>
            <div className="overflow-auto">
              <table className="w-full border-collapse">
                <thead><tr><th className="p-1 text-left">Time</th>{courtIds.map((c) => <th key={c} className="p-1 text-left">{courts.get(c) ?? `Court ${c}`}</th>)}</tr></thead>
                <tbody>{times.map((t) => <tr key={t} className="border-t">
                  <td className="p-1 tabular-nums">{t}</td>
                  {courtIds.map((c) => { const s = { date: day, time: t, courtId: c }; const g = bySlot.get(slotKey(s));
                    return <td key={c} className="p-1 align-top">{g ? <div className="rounded border p-1">
                      <div>{label(g)}</div>
                      {!isLocked(g) && <div className="mt-0.5 flex gap-2">
                        <button type="button" className="underline" disabled={busy} onClick={() => run(() => write(g.id, null))}>Remove</button>
                        <button type="button" className="underline" disabled={busy} onClick={() => setReplacing(s)}>Replace with…</button>
                      </div>}
                    </div> : <button type="button" className="w-full rounded border border-dashed p-1 text-muted-foreground" disabled={busy || !unscheduled.length} onClick={() => setReplacing(s)}>Free · add game</button>}</td>; })}
                </tr>)}</tbody>
              </table>
            </div>
          </div>
        </>}
      </>}
    </CardContent></Card>
  );
}
