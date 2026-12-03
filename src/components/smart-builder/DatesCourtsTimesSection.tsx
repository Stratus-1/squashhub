import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromExt, rpcExt } from "@/lib/supabase-ext";
import { getGroupLabel } from "@/lib/tournament-formats/group-labels";
import { type DailyGame } from "@/lib/tournaments/daily-schedule";
import { changedDates, dayProblems, displacedGames, normaliseDays, releasedDatesChanged, type EditDay } from "@/lib/tournaments/day-plan-edit";
import { canonicalDays, saveDayPlan, setDrawStatus, type DrawStatus } from "@/lib/smart-builder/day-plan-store";

type Game = DailyGame & { group_number?: number | null };
type Props = { clubId: string; tournamentId: string; period: boolean; reloadKey?: number; onEditSchedule?: () => void; onChanged?: () => void };
const fmt = (date: string) => date ? new Date(date + "T12:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" }) : "No date";
const json = (v: unknown) => JSON.stringify(v);

/**
 * Manage Tournament → Dates, courts & times: the one page (and one saved record) for a tournament's days, courts and
 * playing hours, plus each day's primary categories for the provisional draw. Nothing is written until Save.
 */
export function DatesCourtsTimesSection({ clubId, tournamentId, period, reloadKey, onEditSchedule, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [champ, setChamp] = useState<any>(null);
  const [saved, setSaved] = useState<EditDay[]>([]);
  const [days, setDays] = useState<EditDay[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [courts, setCourts] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<null | { released: string[]; move: Game[]; locked: Game[] }>(null);

  const load = async () => {
    const [{ data: t }, { data: m }, { data: c }] = await Promise.all([
      fromExt("tournaments").select("beta_lifecycle,group_labels,match_duration_minutes,club_id").eq("id", tournamentId).maybeSingle(),
      fromExt("club_champs_matches").select("id,status,winner_member_id,is_bye,scheduled_date,scheduled_time,court_id,player_a_member_id,partner_a_member_id,player_b_member_id,partner_b_member_id,group_number").eq("champ_id", tournamentId),
      fromExt("courts").select("id,name").eq("club_id", clubId).eq("is_external", false).order("name"),
    ]);
    const d = canonicalDays((t as any)?.beta_lifecycle) ?? [];
    setChamp(t ?? null); setSaved(d); setDays(d); setGames((m ?? []) as Game[]);
    setCourts(((c ?? []) as any[]).map((r) => ({ id: String(r.id), name: r.name })));
  };
  useEffect(() => { load().catch((e) => toast.error(e.message ?? String(e))); }, [tournamentId, clubId, reloadKey]);

  const life = champ?.beta_lifecycle ?? {};
  const minutes = Number(champ?.match_duration_minutes) || 25;
  const released: Record<string, string | null> = life.daily_schedule?.released ?? {};
  const categories = useMemo(() => {
    const ids = new Set<number>([...Object.keys(life.category_types ?? {}).map(Number), ...games.map((g) => g.group_number ?? NaN)].filter(Number.isFinite));
    return [...ids].sort((a, b) => a - b).map((n) => ({ value: String(n), label: getGroupLabel(champ, n) || `Category ${n}` }));
  }, [champ, games]);
  const clean = normaliseDays(days);
  const dirty = json(clean) !== json(saved);
  const problems = dirty ? dayProblems(clean) : [];
  /** The option to keep games back sits on the latest dated day only. */
  const lastDayIndex = days.reduce((best, d, i) => (d.date && (best < 0 || d.date > days[best].date) ? i : best), -1);
  const upd = (i: number, patch: Partial<EditDay>) => setDays((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const addDay = () => {
    const last = days[days.length - 1];
    const next = last?.date ? new Date(new Date(last.date + "T12:00").getTime() + 864e5).toISOString().slice(0, 10) : "";
    setDays([...days, { date: next, venue: last?.venue ?? "", courtIds: [...(last?.courtIds ?? courts.map((c) => c.id))], windows: last ? last.windows.map((w) => ({ ...w })) : [{ from: "18:00", to: "21:00" }] }]);
  };

  const commit = async (move: Game[]) => {
    setBusy(true);
    try {
      // Games left outside the new hours go back to the unassigned list first; played or started games never move.
      if (move.length) {
        const { error } = await rpcExt("champ_day_changes", { p_tournament: tournamentId, p_changes: move.map((g) => ({ id: g.id, date: null, time: null, courtId: null, expected: { date: g.scheduled_date ?? null, time: g.scheduled_time?.slice(0, 5) ?? null, courtId: g.court_id ?? null } })) });
        if (error) throw error;
      }
      await saveDayPlan(tournamentId, clean, saved);
      toast.success(`Dates, courts and times saved${move.length ? ` · ${move.length} game(s) returned to the unassigned list` : ""}. No messages were sent.`);
      setAsk(null);
      await load(); onChanged?.();
    } catch (e: any) { toast.error(e.message ?? String(e)); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (problems.length) { toast.error(problems[0]); return; }
    const r = displacedGames(saved, clean, games, minutes);
    const rel = releasedDatesChanged(saved, clean, released);
    if (rel.length || r.move.length || r.locked.length) setAsk({ released: rel, move: r.move, locked: r.locked });
    else commit([]);
  };

  return (<>
    <Card><CardContent className="space-y-3 p-4 text-xs">
      <Button variant="ghost" aria-expanded={open} className="flex h-auto w-full items-center justify-between rounded-md bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-400 hover:text-slate-900" onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4" />Dates, courts &amp; times{saved.length ? ` · ${saved.length} day${saved.length === 1 ? "" : "s"}` : ""}</span>
        <span className="flex items-center gap-1">{open ? "Hide" : "Open"}<ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} /></span>
      </Button>
      {open && <>
        <p className="text-muted-foreground">The single place for this tournament's playing days, courts and hours. The draw, court allocation, daily schedule and schedule import all use what is saved here.</p>
        {period && <p className="rounded border border-border bg-muted/40 p-2">Round play-by dates stay in Stages &amp; scheduling.{onEditSchedule && <> <button type="button" className="text-primary underline" onClick={onEditSchedule}>Open Stages &amp; scheduling</button></>} Add a day here only for games played on a fixed evening, such as finals night.</p>}
        <div className="space-y-3">
          {days.map((d, i) => {
            const count = games.filter((g) => g.scheduled_date === d.date).length;
            return (
              <div key={i} className="space-y-2 rounded-lg border border-border p-3" aria-label={fmt(d.date)}>
                <div className="flex flex-wrap items-center gap-3 rounded-md border-l-4 border-l-primary bg-muted/40 px-3 py-2">
                  <CalendarDays className="h-5 w-5 shrink-0 text-primary" />
                  <div className="text-sm font-bold">{fmt(d.date)}</div>
                  {released[d.date] && <span className="rounded-full border border-primary px-2 py-0.5 text-[11px] font-semibold text-primary">Released to players</span>}
                  {count > 0 && <span className="text-muted-foreground">{count} game{count === 1 ? "" : "s"} placed</span>}
                  <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" aria-label={`Remove ${fmt(d.date)}`} onClick={() => {
                    // Each day stands alone: name the day and ask first, because the next day slides up under the
                    // pointer once this one is gone and a second click would otherwise remove that one too.
                    if (!window.confirm(`Remove ${d.date ? fmt(d.date) : "this day"}?${count ? ` Its ${count} placed game${count === 1 ? "" : "s"} are dealt with when you save.` : ""} Other days are not affected.`)) return;
                    setDays((all) => all.filter((x) => x !== d));
                  }}><Trash2 className="h-4 w-4" /></Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1"><Label>Date</Label><Input type="date" aria-label={`Date of day ${i + 1}`} value={d.date} onChange={(e) => upd(i, { date: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Venue / club</Label><Input aria-label={`Venue of day ${i + 1}`} value={d.venue ?? ""} onChange={(e) => upd(i, { venue: e.target.value })} /></div>
                </div>
                <div className="space-y-1"><Label>Courts</Label>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {courts.map((c) => { const on = d.courtIds.includes(c.id); return (
                      <label key={c.id} className="flex cursor-pointer items-center gap-1.5"><Checkbox checked={on} aria-label={`${c.name} on day ${i + 1}`} onCheckedChange={() => upd(i, { courtIds: on ? d.courtIds.filter((x) => x !== c.id) : [...d.courtIds, c.id] })} />{c.name}</label>
                    ); })}
                    {!courts.length && <span className="text-muted-foreground">No club courts found.</span>}
                  </div>
                </div>
                <div className="space-y-1"><Label>Times courts are free</Label>
                  {d.windows.map((w, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <Input type="time" className="w-[120px]" aria-label={`From, day ${i + 1} slot ${k + 1}`} value={w.from} onChange={(e) => upd(i, { windows: d.windows.map((x, j) => (j === k ? { ...x, from: e.target.value } : x)) })} />
                      <span className="text-muted-foreground">to</span>
                      <Input type="time" className="w-[120px]" aria-label={`To, day ${i + 1} slot ${k + 1}`} value={w.to} onChange={(e) => upd(i, { windows: d.windows.map((x, j) => (j === k ? { ...x, to: e.target.value } : x)) })} />
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Remove time slot" disabled={d.windows.length === 1} onClick={() => upd(i, { windows: d.windows.filter((_, j) => j !== k) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="ghost" size="sm" onClick={() => upd(i, { windows: [...d.windows, { from: "", to: "" }] })}><Plus className="mr-1 h-4 w-4" />Add another time slot</Button>
                </div>
                {categories.length > 1 && (
                  <div className="space-y-1"><Label>Primary categories for the day <span className="font-normal text-muted-foreground">(optional — the provisional draw places these categories' games on this day)</span></Label>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {categories.map((c) => { const on = (d.categories ?? []).includes(c.value); return (
                        <label key={c.value} className="flex cursor-pointer items-center gap-1.5"><Checkbox checked={on} aria-label={`${c.label} on day ${i + 1}`} onCheckedChange={() => upd(i, { categories: on ? (d.categories ?? []).filter((x) => x !== c.value) : [...(d.categories ?? []), c.value] })} />{c.label}</label>
                      ); })}
                    </div>
                  </div>
                )}
                {categories.length > 1 && days.length > 1 && i === lastDayIndex && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-muted/30 p-2">
                    <Checkbox className="mt-0.5" checked={!!d.everyCategory} aria-label="Keep some games of every category for the last day" onCheckedChange={(v) => upd(i, { everyCategory: v === true })} />
                    <span><span className="font-semibold">Keep some games of every category for the last day</span>
                      <span className="block text-muted-foreground">The provisional draw holds back an even share of each category's games from the earlier days and fills this day with them, plus any game that did not fit earlier. Leave it off to finish each category on its own days.</span></span>
                  </label>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={addDay}><Plus className="mr-1 h-4 w-4" />{days.length ? "Add another day" : "Add a day"}</Button>
          <Button size="sm" disabled={busy || !dirty} onClick={save}>Save dates, courts &amp; times</Button>
          {dirty && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDays(saved)}>Discard changes</Button>}
          {dirty && <span className="text-muted-foreground">{changedDates(saved, clean).length || "No"} day(s) with changed courts or hours · not saved yet</span>}
        </div>
        {problems.length > 0 && <ul className="space-y-0.5 text-destructive" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      </>}
    </CardContent></Card>
    <AlertDialog open={!!ask} onOpenChange={(o) => { if (!o && !busy) setAsk(null); }}>
      <AlertDialogContent className="tournament-admin">
        <AlertDialogHeader><AlertDialogTitle>Confirm the change to dates, courts &amp; times</AlertDialogTitle>
          <AlertDialogDescription asChild><div className="space-y-2 text-sm">
            {!!ask?.released.length && <p>Players can already see {ask.released.map(fmt).join(", ")}. They will see the changed schedule straight away.</p>}
            {!!ask?.move.length && <p>{ask.move.length} game(s) fall outside the new courts or hours and will go back to the unassigned list.</p>}
            {!!ask?.locked.length && <p>{ask.locked.length} played or started game(s) fall outside the new hours. They stay exactly where they are.</p>}
            <p>No messages are sent.</p>
          </div></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep the current hours</AlertDialogCancel><Button disabled={busy} onClick={() => commit(ask?.move ?? [])}>Confirm and save</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>);
}

/**
 * The provisional draw's status and the two ways to make it final. Sits with the draw and the Daily schedule,
 * never with the player messages: confirming here sends nothing.
 */
export function ProvisionalDrawCard({ tournamentId, reloadKey, onChanged }: { tournamentId: string; reloadKey?: number; onChanged?: () => void }) {
  const [status, setStatus] = useState<DrawStatus | undefined>();
  const [games, setGames] = useState<Game[]>([]);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [{ data: t }, { data: m }] = await Promise.all([
      fromExt("tournaments").select("beta_lifecycle").eq("id", tournamentId).maybeSingle(),
      fromExt("club_champs_matches").select("id,scheduled_date,scheduled_time,court_id").eq("champ_id", tournamentId),
    ]);
    setStatus((t as any)?.beta_lifecycle?.draw_status); setGames((m ?? []) as Game[]);
  };
  useEffect(() => { load().catch(() => {}); }, [tournamentId, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = async (how: "as_is" | "daily") => {
    setBusy(true);
    try {
      if (how === "as_is") { const { error } = await rpcExt("champ_daily_schedule_set", { p_tournament: tournamentId, p_enabled: false, p_date: null, p_released: null }); if (error) throw error; }
      await setDrawStatus(tournamentId, "final");
      toast.success(how === "as_is" ? "Final draw confirmed — players can now see every game. No messages were sent." : "Daily release & manual allocation chosen — move games and release each day in the Daily schedule section below.");
      await load(); onChanged?.();
    } catch (e: any) { toast.error(e.message ?? String(e)); }
    finally { setBusy(false); }
  };
  if (status !== "provisional") return null;
  const placedCount = games.filter((g) => g.scheduled_date && g.scheduled_time && g.court_id != null).length;
  return (
    <div className="space-y-2 rounded border border-primary/60 bg-primary/5 p-3 text-sm" aria-label="Provisional draw">
      <div className="font-semibold">Provisional draw · {games.length} games, {placedCount} placed on courts, {games.length - placedCount} not placed yet</div>
      <p className="text-xs text-muted-foreground">Players cannot see this draw yet and no messages have been sent. Check it, then choose: confirm it as the final draw, or choose daily release & manual allocation to release one day at a time. You can move games by hand in the Daily schedule below either way.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => { if (confirm("Confirm the final draw as is? Players will see every game straight away. No messages are sent.")) finish("as_is"); }}>Confirm final draw as is</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (confirm("Use daily release & manual allocation? You move games by hand in the Daily schedule below, and players only see each day once you release it.")) finish("daily"); }}>Daily release &amp; manual allocation</Button>
      </div>
    </div>
  );
}
