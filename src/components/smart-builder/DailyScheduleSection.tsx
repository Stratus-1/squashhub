import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GripVertical, Search } from "lucide-react";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { awayTimes } from "@/lib/tournaments/unavailability";
import { normaliseSchedulingPrefs } from "@/lib/tournaments/scheduling-prefs";
import { getGroupLabel } from "@/lib/tournament-formats/group-labels";
import { DayScheduleImportDialog } from "./DayScheduleImportDialog";
import { dayPlanPilot, type EditDay, type Window } from "@/lib/tournaments/day-plan-edit";
import { canonicalDays, saveDayPlan } from "@/lib/smart-builder/day-plan-store";
import { chronological, daySlots, fillDay, gameSlotKey, isLocked, isUnplaced, slotKey, gameSlot, moveProblem, inCategory, inPrimaryCategories, matchesPlayerName, restoreDayPlan, undoChanges, type DailyGame, type DayPlan, type Slot } from "@/lib/tournaments/daily-schedule";

type Game = DailyGame & { group_number?: number | null; pool_number?: number | null };
type Change = { id: string; date: string | null; time: string | null; courtId: number | null; expected: { date: string | null; time: string | null; courtId: number | null } };
type Props = { tournamentId: string; reloadKey?: number; /** The draw step itself (generate, provisional draw, confirm): shown above the day planner in the same box. */ top?: ReactNode };

/** Manage Tournament → Daily schedule: pick which games play each day and place them in court slots. */
export function DailyScheduleSection({ tournamentId, reloadKey, top }: Props) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<DayPlan[]>([]);
  const [settings, setSettings] = useState<{ enabled?: boolean; released?: Record<string, string | null>; defaults?: { id: string; date: string | null; time: string | null; courtId: number | null }[] }>({});
  const [slotMin, setSlotMin] = useState(25);
  const [savedDays, setSavedDays] = useState<EditDay[]>([]);
  const [day, setDay] = useState("");
  const [games, setGames] = useState<Game[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [courts, setCourts] = useState<Map<number, string>>(new Map());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [replacing, setReplacing] = useState<Slot | null>(null);
  const [listDay, setListDay] = useState("none");
  const [category, setCategory] = useState("all");
  const [playerName, setPlayerName] = useState("");
  const [dayPlayerName, setDayPlayerName] = useState("");
  const [primary, setPrimary] = useState<Record<string, string[]>>({});
  const [champ, setChamp] = useState<any>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<string | null>(null);
  const [pending, setPending] = useState<{ title: string; changes: Change[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Change[][]>([]);
  const fixtureList = useRef<HTMLDivElement>(null);

  const load = async () => {
    const [{ data: t }, { data: m }, { data: n }] = await Promise.all([
      fromExt("tournaments").select("beta_lifecycle,group_labels,match_duration_minutes,club_id").eq("id", tournamentId).maybeSingle(),
      fromExt("club_champs_matches").select("id,status,winner_member_id,is_bye,scheduled_date,scheduled_time,court_id,player_a_member_id,partner_a_member_id,player_b_member_id,partner_b_member_id,group_number,pool_number").eq("champ_id", tournamentId),
      rpcExt("tournament_member_names", { p_champ_id: tournamentId }),
    ]);
    const d: DayPlan[] = t?.beta_lifecycle?.format_plan?.days ?? [];
    setSavedDays(canonicalDays(t?.beta_lifecycle) ?? []);
    setChamp(t ?? null); setDays(d); setSettings(t?.beta_lifecycle?.daily_schedule ?? {});
    if (t?.match_duration_minutes) setSlotMin(t.match_duration_minutes);
    setDay((cur) => cur || d[0]?.date || "");
    setGames((m ?? []) as Game[]);
    setNames(new Map(((n ?? []) as any[]).map((r) => [r.id, r.name])));
    if (t?.club_id) { const { data: c } = await fromExt("courts").select("id,name").eq("club_id", t.club_id); setCourts(new Map(((c ?? []) as any[]).map((r) => [Number(r.id), r.name]))); }
  };
  useEffect(() => { if (open) load().catch((e) => toast.error(e.message)); }, [open, tournamentId, reloadKey]);

  const dayPlan = days.find((d) => d.date === day);
  const slots = useMemo(() => (dayPlan ? daySlots(dayPlan, slotMin) : []), [dayPlan, slotMin]);
  const allSlots = useMemo(() => days.flatMap((d) => daySlots(d, slotMin)), [days, slotMin]);
  const bySlot = useMemo(() => new Map(games.map((g) => [gameSlotKey(g), g] as const).filter(([k]) => k)), [games]);
  const available = chronological(games.filter((g) => !isLocked(g) && (!replacing || gameSlotKey(g) !== slotKey(replacing)) && inCategory(g, category) && matchesPlayerName(g, playerName, names) && (listDay === "all" || (listDay === "none" ? isUnplaced(g) : g.scheduled_date === listDay && !isUnplaced(g)))));
  const categories = useMemo(() => {
    const pools = new Map<number, Set<number>>();
    for (const g of games) if (g.group_number != null) { const set = pools.get(g.group_number) ?? new Set<number>(); if (g.pool_number != null) set.add(g.pool_number); pools.set(g.group_number, set); }
    return [...pools.entries()].sort((a, b) => a[0] - b[0]).flatMap(([n, set]) => {
      const name = getGroupLabel(champ, n);
      return [{ value: String(n), label: name }, ...(set.size > 1 ? [...set].sort((a, b) => a - b).map((p) => ({ value: `${n}:${p}`, label: `${name} · Pool ${String.fromCharCode(64 + p)}` })) : [])];
    });
  }, [games, champ]);
  const unscheduled = games.filter((g) => !isLocked(g) && isUnplaced(g));
  const mainCategories = categories.filter((c) => !c.value.includes(":"));
  // Starts from the categories chosen for this day in Dates, courts & times; ticks here only change this screen.
  const dayPrimary = primary[day] ?? ((savedDays.find((d) => d.date === day)?.categories ?? (days.find((d) => d.date === day) as any)?.categories ?? []) as string[]).map(String);
  const autoPool = unscheduled.filter((g) => inPrimaryCategories(g, dayPrimary));
  const label = (g: Game) => {
    const side = (a?: string | null, b?: string | null) => [a, b].filter((id): id is string => !!id).map((id) => names.get(id) ?? "?").join(" & ") || "TBD";
    return `${side(g.player_a_member_id, g.partner_a_member_id)} v ${side(g.player_b_member_id, g.partner_b_member_id)}`;
  };
  const remainingSlots = days.filter((d) => d.date >= day).reduce((n, d) => n + daySlots(d, slotMin).length, 0)
    - games.filter((g) => !isUnplaced(g) && g.scheduled_date! >= day && !isLocked(g)).length;
  const released = !!settings.released?.[day];
  const dayName = day ? new Date(day + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" }) : "this day";
  const dayGames = games.filter((g) => g.scheduled_date === day && gameSlot(g) && !isLocked(g));

  const change = (g: Game, s: Slot | null): Change => ({ id: g.id, date: s?.date ?? null, time: s?.time ?? null, courtId: s?.courtId ?? null, expected: { date: g.scheduled_date ?? null, time: g.scheduled_time?.slice(0, 5) ?? null, courtId: g.court_id ?? null } });
  const saveChanges = async (changes: Change[], record = true) => {
    if (!changes.length) return;
    const { error } = await rpcExt("champ_day_changes", { p_tournament: tournamentId, p_changes: changes });
    if (error) throw error;
    if (record) setHistory((h) => [...h, changes]);
  };
  const undo = () => run(async () => {
    const last = history[history.length - 1];
    if (!last) return;
    await saveChanges(undoChanges(last), false);
    setHistory((h) => h.slice(0, -1));
    toast.success(`Undone: ${last.length} game(s) put back`);
  });
  const location = (s: Slot | null) => s ? `${new Date(s.date + "T12:00").toLocaleDateString("en-ZA", { day: "numeric", month: "short" })} · ${s.time} · ${courts.get(s.courtId) ?? `Court ${s.courtId}`}` : "Unscheduled";
  const chooseSwitch = (slot: Slot) => {
    setReplacing(slot);
    setListDay(slot.date);
    setCategory("all");
    setPlayerName("");
    fixtureList.current?.scrollIntoView({ behavior: "instant", block: "nearest" });
  };
  const propose = (g: Game, target: Slot) => {
    const problem = moveProblem(g, target, games);
    if (problem) { toast.error(problem); return; }
    const other = bySlot.get(slotKey(target));
    setPending({ title: other ? "Confirm game swap" : "Confirm game move", changes: [change(g, target), ...(other ? [change(other, gameSlot(g))] : [])] });
    setDragging(null);
  };
  const removeGames = (list: Game[]) => setPending({ title: "Return games to the list?", changes: list.filter((g) => !isLocked(g) && gameSlot(g)).map((g) => change(g, null)) });
  const restoreDefaults = () => {
    const changes = restoreDayPlan(settings.defaults ?? [], games, day).flatMap((r) => { const g = games.find((g) => g.id === r.id); return g ? [change(g, r.target)] : []; });
    if (!changes.length) { toast.info(`The default schedule for ${dayName} is already in place.`); return; }
    setPending({ title: `Restore the default schedule for ${dayName}?`, changes });
  };
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await load(); } catch (e: any) { toast.error(e.message ?? String(e)); } finally { setBusy(false); } };

  /** The one rest rule (Manage → Draw generation → Rest between games), read fresh so a change just made there counts. */
  const restRule = async () => {
    const { data } = await fromExt("tournaments").select("beta_lifecycle").eq("id", tournamentId).maybeSingle();
    return { pref: normaliseSchedulingPrefs((data as any)?.beta_lifecycle?.scheduling_prefs).rest, minutes: slotMin };
  };
  /** Times players said they cannot play: Auto-fill and Add picked never use them (a hand move still can). */
  const awayRule = async () => {
    const { data } = await rpcExt("champ_unavailability_list", { p_champ_id: tournamentId });
    return { times: awayTimes((data ?? []) as any[]), minutes: slotMin };
  };
  const addPicked = () => run(async () => {
    const list = unscheduled.filter((g) => picked.has(g.id));
    const r = fillDay(list, slots, games, new Set(), await restRule(), await awayRule());
    await saveChanges(r.placed.flatMap((p) => { const g = games.find((g) => g.id === p.id); return g ? [change(g, p.slot)] : []; }));
    setPicked(new Set());
    toast.success(`${r.placed.length} game(s) placed${r.unplaced.length ? ` · ${r.unplaced.length} did not fit (no free slot without a clash)` : ""}`);
  });
  const autoFill = () => run(async () => {
    const left = new Map<string, number>();
    for (const g of autoPool) for (const p of [g.player_a_member_id, g.player_b_member_id]) if (p) left.set(p, (left.get(p) ?? 0) + 1);
    const order = [...autoPool].sort((a, b) => ((left.get(b.player_a_member_id ?? "") ?? 0) + (left.get(b.player_b_member_id ?? "") ?? 0)) - ((left.get(a.player_a_member_id ?? "") ?? 0) + (left.get(a.player_b_member_id ?? "") ?? 0)));
    const r = fillDay(order, slots, games, new Set(), await restRule(), await awayRule());
    await saveChanges(r.placed.flatMap((p) => { const g = games.find((g) => g.id === p.id); return g ? [change(g, p.slot)] : []; }));
    toast.success(`${r.placed.length} game(s) suggested and placed — remove or replace any you don't want.`);
  });
  /** Import review "Extend hours": an explicit organiser choice, saved to the one days record (never silent). */
  const extendHours = async (ext: { date: string; windows: Window[] }[]) => {
    setBusy(true);
    try {
      await saveDayPlan(tournamentId, savedDays.map((d) => { const e = ext.find((x) => x.date === d.date); return e ? { ...d, windows: e.windows } : d; }), savedDays);
      await load();
      toast.success("Court hours extended. No games were moved and no messages were sent.");
    } catch (e: any) { toast.error(e.message ?? String(e)); }
    finally { setBusy(false); }
  };
  const toggle = (patch: { enabled?: boolean; date?: string; released?: boolean }) => run(async () => {
    const { error } = await rpcExt("champ_daily_schedule_set", { p_tournament: tournamentId, p_enabled: patch.enabled ?? !!settings.enabled, p_date: patch.date ?? null, p_released: patch.released ?? null });
    if (error) throw error;
  });

  const matchingDayGames = games.filter((g) => g.scheduled_date === day && gameSlot(g) && matchesPlayerName(g, dayPlayerName, names));
  const times = [...new Set(slots.map((s) => s.time))].filter((time) => !dayPlayerName.trim() || matchingDayGames.some((g) => g.scheduled_time?.slice(0, 5) === time));
  const courtIds = [...new Set(slots.map((s) => s.courtId))];

  return (
    <Card className={top ? "border-primary/50" : undefined}><CardContent className="space-y-3 p-4 text-xs">
      {top && <div className="space-y-3 border-b border-border pb-3">{top}</div>}
      <Button variant="ghost" aria-expanded={open} className="flex h-auto w-full items-center justify-between rounded-md bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500 hover:text-white" onClick={() => setOpen(!open)}>
        <span>Daily schedule {settings.enabled ? "· day by day" : ""}</span><span>{open ? "Hide ▲" : "Open ▼"}</span>
      </Button>
      {open && <>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!settings.enabled} disabled={busy} onChange={(e) => toggle({ enabled: e.target.checked })} />
          Plan games day by day (players only see the games of days you release)
        </label>
        {!days.length ? <p className="text-muted-foreground">Add days and courts in Courts &amp; Dates first.</p> : <>
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded border bg-background px-2 py-1" value={day} onChange={(e) => { setDay(e.target.value); setReplacing(null); }} aria-label="Day">
              {days.map((d) => <option key={d.date} value={d.date}>{new Date(d.date + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })}{settings.released?.[d.date] ? " · released" : ""}</option>)}
            </select>
            <label className="flex items-center gap-1">Slot <input type="number" min={5} className="w-14 rounded border bg-background px-1 py-0.5" value={slotMin} onChange={(e) => setSlotMin(Number(e.target.value) || 25)} /> min</label>
            <span>{slots.length} slots · {slots.filter((s) => bySlot.has(slotKey(s))).length} filled</span>
            <span className="text-muted-foreground">{unscheduled.length} games left · {remainingSlots} free slots from this day on</span>
            <Button size="sm" variant="outline" disabled={busy || !history.length} onClick={undo} title="Each click undoes one more step, newest first">Undo last step{history.length ? ` (${history.length})` : ""}</Button>
            <Button size="sm" variant="outline" disabled={busy || !dayGames.length} onClick={() => setPending({ title: `Remove all games on ${dayName}?`, changes: dayGames.map((g) => change(g, null)) })}>Remove all for the day</Button>
            <Button size="sm" variant="outline" disabled={busy || !settings.defaults} onClick={restoreDefaults}>Restore default for the day</Button>
            <Button size="sm" variant="outline" disabled={busy || !autoPool.length} onClick={autoFill}>{dayPrimary.length ? "Auto-fill day with primary categories" : "Auto-fill day"}</Button>
            <DayScheduleImportDialog days={dayPlanPilot(champ?.club_id) ? savedDays : undefined} onExtendHours={extendHours} day={day} games={games} slots={slots} allSlots={allSlots} minutes={slotMin} names={names} courts={courts} categories={new Map(mainCategories.map((c) => [Number(c.value), c.label]))} label={label} disabled={busy} onReview={(changes) => setPending({ title: `Apply imported schedule for ${[...new Set(changes.map((c) => c.date))].sort().map((date) => date ? new Date(date + "T12:00").toLocaleDateString("en-ZA", { day: "numeric", month: "short" }) : "unassigned").join(", ")}?`, changes })} />
            {settings.enabled && <Button size="sm" disabled={busy} variant={released ? "outline" : "default"} onClick={() => toggle({ date: day, released: !released })}>{released ? "Unrelease day" : "Release day"}</Button>}
          </div>
          {mainCategories.length > 1 && <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="group" aria-label="Primary categories for the day">
            <span className="font-semibold">Primary categories for the day</span>
            {mainCategories.map((c) => <label key={c.value} className="flex items-center gap-1">
              <input type="checkbox" checked={dayPrimary.includes(c.value)} onChange={(e) => setPrimary({ ...primary, [day]: e.target.checked ? [...dayPrimary, c.value] : dayPrimary.filter((v) => v !== c.value) })} />
              {c.label}
            </label>)}
            <span className="text-muted-foreground">{dayPrimary.length ? `Auto-fill places only these on ${dayName}: ${autoPool.length} game(s) not placed yet` : "None ticked: Auto-fill day uses every category"}</span>
          </div>}
          {unscheduled.length > 0 && remainingSlots < unscheduled.length && <p className="text-destructive">Not enough free slots left for all unscheduled games.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
              <input aria-label="Search this day's games by player" type="search" placeholder="Search this day's games by player" className="h-8 w-full rounded border bg-background pl-8 pr-2 text-xs" value={dayPlayerName} onChange={(e) => setDayPlayerName(e.target.value)} />
            </div>
            {dayPlayerName.trim() && <span className="text-muted-foreground" role="status">{matchingDayGames.length} game(s) on {dayName}</span>}
          </div>
          <div className="grid gap-2 text-xs leading-4 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            <div ref={fixtureList} className="space-y-1" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const g = games.find((g) => g.id === e.dataTransfer.getData("text/plain")); if (g && gameSlot(g)) removeGames([g]); setDragging(null); }}>
              <div className="flex items-center justify-between font-semibold">
                <span>{replacing ? "Choose a game to switch with" : listDay === "none" ? "Unassigned games" : "Fixtures"}</span>
                {replacing ? <Button size="sm" variant="ghost" onClick={() => setReplacing(null)}>Cancel</Button>
                  : <Button size="sm" disabled={busy || !picked.size} onClick={addPicked}>Add {picked.size || ""} to day</Button>}
              </div>
              {replacing && <p role="status" className="rounded border border-primary bg-primary/10 p-2 text-xs">{location(replacing)}</p>}
              <select aria-label="Fixture day" className="w-full rounded border bg-background p-1" value={listDay} onChange={(e) => setListDay(e.target.value)}>
                <option value="none">Not placed yet</option><option value="all">Whole tournament (placed and not placed)</option>
                {days.map((d) => <option key={d.date} value={d.date}>{new Date(d.date + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })}</option>)}
              </select>
              {categories.length > 1 && <select aria-label="Category" className="w-full rounded border bg-background p-1" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="all">All categories</option>
                {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>}
              <input aria-label="Player name" type="search" placeholder="Filter by player name" className="w-full rounded border bg-background p-1" value={playerName} onChange={(e) => setPlayerName(e.target.value)} />
              <div className="max-h-[36rem] space-y-1 overflow-auto rounded border p-1">
                {available.map((g) => {
                  const problem = replacing ? moveProblem(g, replacing, games) : null;
                  const slot = gameSlot(g);
                  return <div key={g.id} draggable={!busy} onDragStart={(e) => { e.dataTransfer.setData("text/plain", g.id); e.dataTransfer.effectAllowed = "move"; setDragging(g.id); }} onDragEnd={() => setDragging(null)} className="rounded border p-1.5">
                    <div className="flex items-start gap-1"><GripVertical aria-label="Drag game" className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />
                      {replacing ? <Button variant="ghost" disabled={busy || !!problem} title={problem ?? undefined} className="h-auto whitespace-normal p-0 text-xs text-left justify-start" onClick={() => propose(g, replacing)}>{label(g)}</Button>
                        : <label className="flex items-start gap-1">{isUnplaced(g) && <input type="checkbox" checked={picked.has(g.id)} onChange={(e) => { const n = new Set(picked); e.target.checked ? n.add(g.id) : n.delete(g.id); setPicked(n); }} />}<span>{label(g)}</span></label>}
                    </div>
                    {(slot || problem) && <div className="mt-1 text-muted-foreground">{location(slot)}{problem ? ` · ${problem}` : ""}</div>}
                  </div>;
                })}
                {!available.length && <p className="p-1 text-muted-foreground">No games in this list.</p>}
              </div>
            </div>
            <div className="min-w-0 overflow-auto">
              <table aria-label="Day court schedule" className="w-full min-w-[24rem] table-fixed border-collapse text-xs leading-4">
                <thead><tr><th className="w-12 p-1 text-left">Time</th>{courtIds.map((c) => <th key={c} className="p-1 text-left">{courts.get(c) ?? `Court ${c}`}</th>)}</tr></thead>
                <tbody>{times.map((t) => <tr key={t} className="border-t">
                  <td className="p-1 tabular-nums">{t}</td>
                  {courtIds.map((c) => { const s = { date: day, time: t, courtId: c }; const g = bySlot.get(slotKey(s));
                    if (dayPlayerName.trim() && (!g || !matchesPlayerName(g, dayPlayerName, names))) return <td key={c} className="p-1 align-top text-muted-foreground">{g ? "Other game" : "—"}</td>;
                    const dragged = games.find((g) => g.id === dragging);
                    const invalid = dragged ? moveProblem(dragged, s, games) : null;
                    return <Tooltip key={c} open={!!dragged && !!invalid && hoveredSlot === slotKey(s)}><TooltipTrigger asChild><td data-slot={slotKey(s)} onDragOver={(e) => { setHoveredSlot(slotKey(s)); if (dragged && !busy && !invalid) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHoveredSlot(null); }} onDrop={(e) => { e.preventDefault(); setHoveredSlot(null); const incoming = games.find((g) => g.id === e.dataTransfer.getData("text/plain")); if (incoming && !busy) propose(incoming, s); }} className={`p-1 align-top ${dragged ? (invalid ? "bg-destructive/10" : "bg-muted") : ""}`}>{g ? <div draggable={!busy && !isLocked(g)} onDragStart={(e) => { e.dataTransfer.setData("text/plain", g.id); e.dataTransfer.effectAllowed = "move"; setDragging(g.id); }} onDragEnd={() => setDragging(null)} className="rounded border p-1">
                      <div className="flex gap-1">{!isLocked(g) && <GripVertical aria-label="Drag game" className="h-3 w-3 shrink-0 cursor-grab text-muted-foreground" />}<span className="min-w-0 break-words">{label(g)}</span></div>
                      {!isLocked(g) && <div className="mt-0.5 flex flex-wrap gap-2">
                        <Button size="sm" variant="link" className="h-auto p-0 text-xs" disabled={busy} onClick={() => removeGames([g])}>Remove</Button>
                        <Button size="sm" variant="link" className="h-auto whitespace-normal p-0 text-xs" disabled={busy} onClick={() => chooseSwitch(s)}>Switch with…</Button>
                      </div>}
                    </div> : <Button variant="ghost" className="h-auto w-full whitespace-normal rounded border border-dashed p-1 text-xs text-muted-foreground" disabled={busy} onClick={() => setReplacing(s)}>Free · add game</Button>}</td></TooltipTrigger><TooltipContent side="top" className="pointer-events-none max-w-64 text-xs">{invalid === "A player already plays at the destination time" ? "A player in this game is already playing in this time slot." : invalid}</TooltipContent></Tooltip>; })}
                </tr>)}</tbody>
              </table>
              {dayPlayerName.trim() && !times.length && <p className="p-2 text-muted-foreground">No games match this player on {dayName}.</p>}
            </div>
          </div>
        </>}
      </>}
      <AlertDialog open={!!pending} onOpenChange={(value) => { if (!value && !busy) setPending(null); }}>
        <AlertDialogContent className="max-h-[85dvh] overflow-auto">
          <AlertDialogHeader><AlertDialogTitle>{pending?.title}</AlertDialogTitle><AlertDialogDescription>{pending?.changes.length} game(s) will change. Players only see games on released days. Messages are not sent.</AlertDialogDescription></AlertDialogHeader>
          <div className="max-h-80 space-y-3 overflow-auto text-xs">{pending?.changes.map((c) => { const g = games.find((g) => g.id === c.id); return <div key={c.id}><div className="font-semibold">{g ? label(g) : "Game"}</div><div>{location(c.expected.date && c.expected.time && c.expected.courtId != null ? { date: c.expected.date, time: c.expected.time, courtId: c.expected.courtId } : null)} → {location(c.date && c.time && c.courtId != null ? { date: c.date, time: c.time, courtId: c.courtId } : null)}</div></div>; })}</div>
          <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><Button disabled={busy || !pending?.changes.length} onClick={() => run(async () => { if (!pending) return; await saveChanges(pending.changes); setPending(null); setReplacing(null); toast.success("Schedule updated"); })}>{busy ? "Saving…" : "Confirm"}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CardContent></Card>
  );
}
