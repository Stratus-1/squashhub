import { useMemo, useRef, useState } from "react";
import { Download, FileUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { gameSlotKey, isLocked, slotKey, type Slot } from "@/lib/tournaments/daily-schedule";
import { importCourtId, matchingScheduleGames, parseScheduleSheet, previewScheduleImport, type ImportChange, type ImportGame, type ScheduleSheet } from "@/lib/tournaments/day-schedule-import";

type Props = { day: string; games: ImportGame[]; slots: Slot[]; minutes: number; names: ReadonlyMap<string, string>; courts: ReadonlyMap<number, string>; categories: ReadonlyMap<number, string>; label: (game: ImportGame) => string; disabled: boolean; onReview: (changes: ImportChange[]) => void };
type Selection = { gameId: string; slot: string };

export function DayScheduleImportDialog({ day, games, slots, minutes, names, courts, categories, label, disabled, onReview }: Props) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Record<string, unknown[][]>>({});
  const [sheetName, setSheetName] = useState("");
  const [sheet, setSheet] = useState<ScheduleSheet | null>(null);
  const [selected, setSelected] = useState<Selection[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const reset = () => { setSheet(null); setSelected([]); setSheets({}); setFileName(""); setSheetName(""); };
  const loadSheet = (name: string, data: Record<string, unknown[][]>) => {
    const parsed = parseScheduleSheet(data[name] ?? []);
    setSheetName(name); setSheet(parsed);
    setSelected(parsed.rows.map((row) => {
      const matches = matchingScheduleGames(row, games, names, categories);
      const courtId = importCourtId(row.court, courts);
      const target = slots.find((s) => s.courtId === courtId && s.time === row.time);
      return { gameId: matches.length === 1 ? matches[0].id : "", slot: target ? slotKey(target) : "" };
    }));
  };
  const readFile = async (file: File) => {
    reset(); setReading(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Please choose a spreadsheet smaller than 10 MB.");
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", raw: true, cellDates: true });
      const data = Object.fromEntries(workbook.SheetNames.map((name) => [name, XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], { header: 1, defval: "" })]));
      if (!workbook.SheetNames.length) throw new Error("The spreadsheet has no sheets.");
      setSheets(data); setFileName(file.name); loadSheet(workbook.SheetNames[0], data);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read the spreadsheet."); }
    finally { setReading(false); }
  };
  const preview = useMemo(() => {
    const errors = [...(sheet?.errors ?? [])];
    if (sheet?.weekday !== undefined && sheet.weekday !== new Date(day + "T12:00").getDay()) errors.push("The sheet names a different day. Select the matching day in Daily schedule first.");
    const placements = selected.flatMap((choice, index) => {
      const row = sheet?.rows[index];
      if (row?.date && row.date !== day) errors.push(`Row ${row.row}: date differs from ${day}.`);
      if (!choice.gameId) errors.push(`Row ${row?.row ?? index + 1}: select the matching fixture.`);
      const target = slots.find((s) => slotKey(s) === choice.slot);
      if (!target) errors.push(`Row ${row?.row ?? index + 1}: select a valid court and time.`);
      return choice.gameId && target ? [{ id: choice.gameId, slot: target }] : [];
    });
    const result = previewScheduleImport(placements, games, slots, minutes);
    return { changes: result.changes, errors: [...new Set([...errors, ...result.errors])] };
  }, [sheet, selected, games, slots, minutes, day]);
  const template = async () => {
    const XLSX = await import("xlsx");
    const rows = games.filter((g) => !isLocked(g) && (!g.scheduled_date || g.scheduled_date === day)).map((g) => ({ "Fixture ID": g.id, Date: day, Time: g.scheduled_date === day ? g.scheduled_time?.slice(0, 5) ?? "" : "", Court: g.scheduled_date === day ? courts.get(g.court_id ?? 0) ?? "" : "", Category: categories.get(g.group_number ?? 0) ?? "", Pool: g.pool_number ?? "", "Side A": [g.player_a_member_id, g.partner_a_member_id].filter(Boolean).map((id) => names.get(id ?? "") ?? "").join(" & "), "Side B": [g.player_b_member_id, g.partner_b_member_id].filter(Boolean).map((id) => names.get(id ?? "") ?? "").join(" & ") }));
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows, { header: ["Fixture ID", "Date", "Time", "Court", "Category", "Pool", "Side A", "Side B"] });
    worksheet["!cols"] = [38, 14, 10, 14, 18, 8, 36, 36].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, worksheet, "Day schedule");
    XLSX.writeFile(workbook, `day-schedule-${day}.xlsx`);
  };
  const update = (index: number, patch: Partial<Selection>) => setSelected((old) => old.map((v, i) => i === index ? { ...v, ...patch } : v));
  const dateLabel = new Date(day + "T12:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
  return <>
    <Button size="sm" variant="outline" disabled={disabled || !slots.length || !games.length} onClick={() => { reset(); setOpen(true); }}><FileUp className="mr-1 h-4 w-4" />Import day schedule</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90dvh] max-w-4xl flex-col overflow-hidden">
        <DialogHeader><DialogTitle>Import day schedule · {dateLabel}</DialogTitle><DialogDescription>Existing fixtures only · No automatic release or messages · Omitted games keep their slots</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" aria-label="Schedule spreadsheet" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void readFile(file); }} />
          <Button variant="outline" size="sm" disabled={reading} onClick={() => fileInput.current?.click()}><FileUp className="mr-1 h-4 w-4" />{reading ? "Reading…" : "Choose spreadsheet"}</Button>
          <Button variant="outline" size="sm" onClick={() => void template().catch(() => toast.error("Could not download the template."))}><Download className="mr-1 h-4 w-4" />Download template</Button>
          <span className="min-w-0 break-all text-xs text-muted-foreground">{fileName || "Excel or CSV"}</span>
          {Object.keys(sheets).length > 1 && <select aria-label="Spreadsheet sheet" className="rounded border bg-background p-1 text-xs" value={sheetName} onChange={(e) => loadSheet(e.target.value, sheets)}>{Object.keys(sheets).map((name) => <option key={name}>{name}</option>)}</select>}
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto text-xs">
          {sheet && <p className="font-semibold">{sheet.rows.length} fixtures · {preview.changes.length} allocation changes</p>}
          {sheet?.rows.map((row, index) => {
            const choice = selected[index];
            const game = games.find((g) => g.id === choice?.gameId);
            const candidates = matchingScheduleGames(row, games, names, categories);
            return <div key={index} className="space-y-1 border-b pb-2">
              <div className="flex items-start justify-between gap-2"><span className="break-words font-semibold">Row {row.row} · {row.time || "Invalid time"} · {row.court} · {row.category} {row.pool}<br />{row.sideA} v {row.sideB}</span><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" title="Exclude this row" aria-label={`Exclude row ${index + 1}`} onClick={() => { setSheet({ ...sheet, rows: sheet.rows.filter((_, i) => i !== index) }); setSelected(selected.filter((_, i) => i !== index)); }}><Trash2 className="h-4 w-4" /></Button></div>
              <select aria-label={`Fixture for row ${index + 1}`} className="w-full min-w-0 rounded border bg-background p-1" value={choice?.gameId ?? ""} onChange={(e) => update(index, { gameId: e.target.value })}>
                <option value="">{candidates.length > 1 ? "Several matches — choose fixture" : "No exact match — choose fixture"}</option>
                {games.map((g) => <option key={g.id} value={g.id}>{categories.get(g.group_number ?? 0)} · Pool {g.pool_number ?? "—"} · {label(g)}{isLocked(g) ? " · played/started" : ""}</option>)}
              </select>
              {game && <p className="break-words font-medium">{label(game)}</p>}
              <select aria-label={`Slot for row ${index + 1}`} className="w-full rounded border bg-background p-1" value={choice?.slot ?? ""} onChange={(e) => update(index, { slot: e.target.value })}><option value="">Select court and time</option>{slots.map((s) => <option key={slotKey(s)} value={slotKey(s)}>{s.time} · {courts.get(s.courtId)}</option>)}</select>
              {game && <p className="text-muted-foreground">{gameSlotKey(game) ? `Currently: ${game.scheduled_date} · ${game.scheduled_time?.slice(0, 5)} · ${courts.get(game.court_id ?? 0)}` : "Currently: unassigned"}</p>}
            </div>;
          })}
          {sheet && preview.errors.length > 0 && <ul className="space-y-1 text-destructive" role="alert">{preview.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
          {sheet && !preview.errors.length && !preview.changes.length && <p className="text-muted-foreground">No changes needed.</p>}
        </div>
        <div className="flex shrink-0 justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Close</Button><Button disabled={reading || disabled || !sheet || !!preview.errors.length || !preview.changes.length} onClick={() => { onReview(preview.changes); setOpen(false); }}>Review allocation</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}