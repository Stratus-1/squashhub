import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { gameSlotKey, isLocked, slotKey, type Slot } from "@/lib/tournaments/daily-schedule";
import { extendToFit, type EditDay, type Window } from "@/lib/tournaments/day-plan-edit";
import { combineScheduleSheets, importCourtId, matchingScheduleGames, parseScheduleSheet, previewScheduleImport, type ImportChange, type ImportGame, type ScheduleSheet } from "@/lib/tournaments/day-schedule-import";

type Props = { days?: EditDay[]; onExtendHours?: (ext: { date: string; windows: Window[] }[]) => Promise<void>; day: string; games: ImportGame[]; slots: Slot[]; allSlots: Slot[]; minutes: number; names: ReadonlyMap<string, string>; courts: ReadonlyMap<number, string>; categories: ReadonlyMap<number, string>; label: (game: ImportGame) => string; disabled: boolean; onReview: (changes: ImportChange[]) => void };
type Selection = { gameId: string; slot: string; date: string };

export function DayScheduleImportDialog({ days, onExtendHours, day, games, slots, allSlots, minutes, names, courts, categories, label, disabled, onReview }: Props) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"day" | "full">("day");
  const [included, setIncluded] = useState<string[]>([]);
  const activeSlots = scope === "full" ? allSlots : slots;
  const dates = [...new Set(allSlots.map((s) => s.date))].sort();
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Record<string, unknown[][]>>({});
  const [sheetName, setSheetName] = useState("");
  const [sheet, setSheet] = useState<ScheduleSheet | null>(null);
  const [selected, setSelected] = useState<Selection[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const reset = () => { setSheet(null); setSelected([]); setSheets({}); setFileName(""); setSheetName(""); setIncluded([]); };
  const loadSheet = (name: string, data: Record<string, unknown[][]>, selectedSheets = Object.keys(data), full = scope === "full") => {
    const parsed = full ? combineScheduleSheets(data, selectedSheets, dates) : parseScheduleSheet(data[name] ?? []);
    setSheetName(name); setSheet(parsed); setIncluded(selectedSheets);
    setSelected(parsed.rows.map((row) => {
      const matches = matchingScheduleGames(row, games, names, categories);
      const courtId = importCourtId(row.court, courts);
      const date = full ? row.date : day;
      const target = (full ? allSlots : slots).find((s) => s.date === date && s.courtId === courtId && s.time === row.time);
      return { gameId: matches.length === 1 ? matches[0].id : "", slot: target ? slotKey(target) : "", date };
    }));
  };
  const readFiles = async (files: File[]) => {
    reset(); setReading(true);
    try {
      if (files.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) throw new Error("Please choose spreadsheets totalling less than 10 MB.");
      const XLSX = await import("xlsx");
      const data: Record<string, unknown[][]> = {};
      for (const [index, file] of files.entries()) {
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", raw: true, cellDates: true, codepage: /\.csv$/i.test(file.name) ? 65001 : undefined });
        for (const name of workbook.SheetNames) {
          const worksheet = workbook.Sheets[name];
          if (worksheet) data[files.length > 1 ? `${index + 1}. ${file.name} · ${name}` : name] = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: "" });
        }
      }
      const first = Object.keys(data)[0];
      if (!first) throw new Error("The spreadsheets have no sheets.");
      setSheets(data); setFileName(files.map((file) => file.name).join(", ")); loadSheet(first, data);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read the spreadsheet."); }
    finally { setReading(false); }
  };
  const preview = useMemo(() => {
    const errors = [...(sheet?.errors ?? [])];
    if (scope === "day" && sheet?.weekday !== undefined && sheet.weekday !== new Date(day + "T12:00").getDay()) errors.push("The sheet names a different day. Select the matching day in Daily schedule first.");
    const placements = selected.flatMap((choice, index) => {
      const row = sheet?.rows[index];
      if (scope === "day" && row?.date && row.date !== day) errors.push(`Row ${row.row}: date differs from ${day}.`);
      if (!choice.gameId) errors.push(`Row ${row?.row ?? index + 1}: select the matching fixture.`);
      if (!dates.includes(choice.date)) errors.push(`${row?.source ? row.source + " · " : ""}Row ${row?.row ?? index + 1}: select a configured date.`);
      const target = activeSlots.find((s) => s.date === choice.date && slotKey(s) === choice.slot);
      if (!target) errors.push(`Row ${row?.row ?? index + 1}: select a valid court and time.`);
      return choice.gameId && target ? [{ id: choice.gameId, slot: target }] : [];
    });
    const result = previewScheduleImport(placements, games, activeSlots, minutes);
    return { changes: result.changes, errors: [...new Set([...errors, ...result.errors])] };
  }, [sheet, selected, games, activeSlots, minutes, day, scope]);
  // Rows the sheet places outside the saved court hours: offer to extend those days (never done silently).
  const extensions = useMemo(() => {
    if (!days?.length || !sheet) return [];
    const byDate = new Map<string, Window[]>();
    sheet.rows.forEach((row, index) => {
      const choice = selected[index];
      const date = choice?.date, d = days.find((x) => x.date === date);
      if (!d || choice?.slot || importCourtId(row.court, courts) == null) return;
      const windows = extendToFit({ windows: byDate.get(d.date) ?? d.windows }, row.time, minutes);
      if (windows) byDate.set(d.date, windows);
    });
    return [...byDate].map(([date, windows]) => ({ date, windows }));
  }, [days, sheet, selected, courts, minutes]);
  // After the hours change, map the sheet's rows onto the new slots again.
  const slotSig = allSlots.length + ":" + (allSlots[0] ? slotKey(allSlots[0]) : "");
  useEffect(() => { if (open && sheetName && Object.keys(sheets).length) loadSheet(sheetName, sheets, included); }, [slotSig]);
  const template = async () => {
    const XLSX = await import("xlsx");
    const rows = games.filter((g) => (scope === "full" || (!isLocked(g) && (!g.scheduled_date || g.scheduled_date === day)))).map((g) => ({ "Fixture ID": g.id, Date: scope === "full" ? g.scheduled_date ?? "" : day, Time: (scope === "full" || g.scheduled_date === day) ? g.scheduled_time?.slice(0, 5) ?? "" : "", Court: (scope === "full" || g.scheduled_date === day) ? courts.get(g.court_id ?? 0) ?? "" : "", Category: categories.get(g.group_number ?? 0) ?? "", Pool: g.pool_number ?? "", "Side A": [g.player_a_member_id, g.partner_a_member_id].filter(Boolean).map((id) => names.get(id ?? "") ?? "").join(" & "), "Side B": [g.player_b_member_id, g.partner_b_member_id].filter(Boolean).map((id) => names.get(id ?? "") ?? "").join(" & ") }));
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows, { header: ["Fixture ID", "Date", "Time", "Court", "Category", "Pool", "Side A", "Side B"] });
    worksheet["!cols"] = [38, 14, 10, 14, 18, 8, 36, 36].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, worksheet, scope === "full" ? "Full schedule" : "Day schedule");
    XLSX.writeFile(workbook, scope === "full" ? "full-schedule.xlsx" : `day-schedule-${day}.xlsx`);
  };
  const update = (index: number, patch: Partial<Selection>) => setSelected((old) => old.map((v, i) => i === index ? { ...v, ...patch } : v));
  const dateLabel = new Date(day + "T12:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
  return <>
    <Button size="sm" variant="outline" disabled={disabled || !allSlots.length || !games.length} onClick={() => { reset(); setOpen(true); }}><FileUp className="mr-1 h-4 w-4" />Import schedule</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90dvh] max-w-4xl flex-col overflow-hidden">
        <DialogHeader><DialogTitle>Import {scope === "full" ? "full schedule" : `day schedule · ${dateLabel}`}</DialogTitle><DialogDescription>Existing fixtures only · No automatic release or messages · Omitted games keep their slots</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Import scope" className="rounded border bg-background p-1 text-xs" value={scope} disabled={reading} onChange={(e) => {
            const next = e.target.value === "full" ? "full" : "day"; setScope(next);
            if (sheetName) loadSheet(sheetName, sheets, Object.keys(sheets), next === "full");
          }}><option value="day">Selected day</option><option value="full">Full schedule · all days</option></select>
          <input ref={fileInput} type="file" multiple={scope === "full"} accept=".xlsx,.xls,.csv" className="hidden" aria-label="Schedule spreadsheet" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) void readFiles(files); }} />
          <Button variant="outline" size="sm" disabled={reading} onClick={() => fileInput.current?.click()}><FileUp className="mr-1 h-4 w-4" />{reading ? "Reading…" : scope === "full" ? "Choose spreadsheets" : "Choose spreadsheet"}</Button>
          <Button variant="outline" size="sm" onClick={() => void template().catch(() => toast.error("Could not download the template."))}><Download className="mr-1 h-4 w-4" />Download template</Button>
          <span className="min-w-0 break-all text-xs text-muted-foreground">{fileName || "Excel or CSV"}</span>
          {scope === "day" && Object.keys(sheets).length > 1 && <select aria-label="Spreadsheet sheet" className="rounded border bg-background p-1 text-xs" value={sheetName} onChange={(e) => loadSheet(e.target.value, sheets)}>{Object.keys(sheets).map((name) => <option key={name}>{name}</option>)}</select>}
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto text-xs">
          {scope === "full" && Object.keys(sheets).length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Schedule sheets">
            {Object.keys(sheets).map((name) => <label key={name} className="flex min-w-0 items-center gap-1"><input type="checkbox" checked={included.includes(name)} onChange={(e) => loadSheet(sheetName, sheets, e.target.checked ? [...included, name] : included.filter((value) => value !== name))} /><span className="break-all">{name}</span></label>)}
          </div>}
          {sheet && <p className="font-semibold">{sheet.rows.length} fixtures · {new Set(selected.map((s) => s.date).filter(Boolean)).size} day(s) · {preview.changes.length} allocation changes</p>}
          {sheet?.rows.map((row, index) => {
            const choice = selected[index];
            const game = games.find((g) => g.id === choice?.gameId);
            const candidates = matchingScheduleGames(row, games, names, categories);
            return <div key={index} className="space-y-1 border-b pb-2">
              <div className="flex items-start justify-between gap-2"><span className="break-words font-semibold">{row.source ? `${row.source} · ` : ""}Row {row.row} · {row.time || "Invalid time"} · {row.court} · {row.category} {row.pool}<br />{row.sideA} v {row.sideB}</span><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" title="Exclude this row" aria-label={`Exclude row ${index + 1}`} onClick={() => { setSheet({ ...sheet, rows: sheet.rows.filter((_, i) => i !== index) }); setSelected(selected.filter((_, i) => i !== index)); }}><Trash2 className="h-4 w-4" /></Button></div>
              <select aria-label={`Fixture for row ${index + 1}`} className="w-full min-w-0 rounded border bg-background p-1" value={choice?.gameId ?? ""} onChange={(e) => update(index, { gameId: e.target.value })}>
                <option value="">{candidates.length > 1 ? "Several matches — choose fixture" : "No exact match — choose fixture"}</option>
                {games.map((g) => <option key={g.id} value={g.id}>{categories.get(g.group_number ?? 0)} · Pool {g.pool_number ?? "—"} · {label(g)}{isLocked(g) ? " · played/started" : ""}</option>)}
              </select>
              {game && <p className="break-words font-medium">{label(game)}</p>}
              {scope === "full" && <select aria-label={`Date for row ${index + 1}`} className="w-full rounded border bg-background p-1" value={choice?.date ?? ""} onChange={(e) => {
                const date = e.target.value;
                const previous = activeSlots.find((s) => slotKey(s) === choice?.slot);
                const target = activeSlots.find((s) => s.date === date && s.time === (previous?.time ?? row.time) && s.courtId === (previous?.courtId ?? importCourtId(row.court, courts)));
                update(index, { date, slot: target ? slotKey(target) : "" });
              }}><option value="">Select date</option>{dates.map((date) => <option key={date} value={date}>{new Date(date + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</option>)}</select>}
              <select aria-label={`Slot for row ${index + 1}`} className="w-full rounded border bg-background p-1" value={choice?.slot ?? ""} onChange={(e) => update(index, { slot: e.target.value })}><option value="">Select court and time</option>{activeSlots.filter((s) => s.date === choice?.date).map((s) => <option key={slotKey(s)} value={slotKey(s)}>{s.time} · {courts.get(s.courtId)}</option>)}</select>
              {game && <p className="text-muted-foreground">{gameSlotKey(game) ? `Currently: ${game.scheduled_date} · ${game.scheduled_time?.slice(0, 5)} · ${courts.get(game.court_id ?? 0)}` : "Currently: unassigned"}</p>}
            </div>;
          })}
          {sheet && onExtendHours && extensions.length > 0 && <div className="space-y-1 rounded border border-primary/60 p-2">
            <p className="font-semibold">Some games in this sheet start outside the saved court hours.</p>
            {extensions.map((e) => <p key={e.date}>{new Date(e.date + "T12:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })}: hours would become {e.windows.map((w) => `${w.from}–${w.to}`).join(", ")}</p>)}
            <Button size="sm" disabled={disabled} onClick={() => onExtendHours(extensions)}>Extend court hours to fit</Button>
          </div>}
          {sheet && preview.errors.length > 0 && <ul className="space-y-1 text-destructive" role="alert">{preview.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
          {sheet && !preview.errors.length && !preview.changes.length && <p className="text-muted-foreground">No changes needed.</p>}
        </div>
        <div className="flex shrink-0 justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Close</Button><Button disabled={reading || disabled || !sheet || !!preview.errors.length || !preview.changes.length} onClick={() => { onReview(preview.changes); setOpen(false); }}>Review allocation</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}