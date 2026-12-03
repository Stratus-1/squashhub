import { useState } from "react";
import { format } from "date-fns";
import { CalendarDays, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type ScheduleMatch = {
  champ_id: string;
  scheduled_date?: string | null;
  scheduled_time?: string | null;
  court?: { name?: string | null } | null;
};

export function printableDoublesMatch(match: { partner_a_member_id?: string | null; partner_b_member_id?: string | null; partner_a?: unknown; partner_b?: unknown }, matchType?: string): boolean {
  return matchType === "doubles" || !!(match.partner_a_member_id || match.partner_b_member_id || match.partner_a || match.partner_b);
}

export function filterPrintableSchedule<T extends ScheduleMatch>(
  matches: T[], tournament: string, date: string | string[], court: string,
): T[] {
  // A list of days keeps only those days; "all" or an empty list keeps every day.
  const days = Array.isArray(date) ? date : date === "all" ? [] : [date];
  return matches.filter((m) =>
    (tournament === "all" || m.champ_id === tournament) &&
    (!days.length || (!!m.scheduled_date && days.includes(m.scheduled_date))) &&
    (court === "all" || m.court?.name === court),
  ).sort((a, b) =>
    `${a.scheduled_date || "9999-12-31"} ${a.scheduled_time || "23:59:59"}`.localeCompare(
      `${b.scheduled_date || "9999-12-31"} ${b.scheduled_time || "23:59:59"}`,
    ) || (a.court?.name || "").localeCompare(b.court?.name || "", undefined, { numeric: true }),
  );
}

export function SchedulePrintDialog<T extends ScheduleMatch>({
  open, onOpenChange, tournaments, matches, initialTournament, initialDate, onPrint, onCsv, onCalendar,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tournaments: { id: string; name: string }[];
  matches: T[];
  initialTournament: string;
  initialDate: string;
  onPrint: (title: string, matches: T[]) => void;
  onCsv: (title: string, matches: T[]) => void;
  /** Court-by-time day grid as a PDF to share with members. */
  onCalendar?: (title: string, matches: T[]) => void;
}) {
  const [tournament, setTournament] = useState(initialTournament);
  const [days, setDays] = useState<string[]>(initialDate === "all" ? [] : [initialDate]);
  const [court, setCourt] = useState("all");
  const tournamentMatches = filterPrintableSchedule(matches, tournament, "all", "all");
  const dates = [...new Set(tournamentMatches.flatMap((m) => m.scheduled_date ? [m.scheduled_date] : []))].sort();
  const courts = [...new Set(filterPrintableSchedule(matches, tournament, days, "all").flatMap((m) => m.court?.name ? [m.court.name] : []))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const selected = filterPrintableSchedule(matches, tournament, days, court);
  const dayLabel = (d: string, pattern = "EEE dd MMM yyyy") => format(new Date(`${d}T12:00:00`), pattern);
  const picked = dates.filter((d) => days.includes(d));
  const toggleDay = (d: string, on: boolean) => { setDays(on ? [...days, d] : days.filter((x) => x !== d)); setCourt("all"); };
  const tournamentName = tournaments.find((t) => t.id === tournament)?.name || "All tournaments";
  const title = [tournamentName, !picked.length ? "All dates" : picked.length === 1 ? dayLabel(picked[0]) : picked.map((d) => dayLabel(d, "EEE dd MMM")).join(", "), court === "all" ? "All courts" : court].join(" – ");

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Print / Download schedule</DialogTitle></DialogHeader>
      <div className="grid gap-3">
        <div className="space-y-1">
          <label id="print-tournament-label" className="text-xs font-medium">Tournament</label>
          <Select value={tournament} onValueChange={(value) => { setTournament(value); setDays([]); setCourt("all"); }}>
            <SelectTrigger aria-labelledby="print-tournament-label"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All tournaments</SelectItem>{tournaments.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <p id="print-date-label" className="text-xs font-medium">Days</p>
          <div role="group" aria-labelledby="print-date-label" className="grid max-h-40 grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto rounded-md border p-2">
            <label className="col-span-2 flex items-center gap-2 text-xs">
              <Checkbox checked={!picked.length} onCheckedChange={() => { setDays([]); setCourt("all"); }} />All days
            </label>
            {dates.map((d) => (
              <label key={d} className="flex items-center gap-2 text-xs">
                <Checkbox checked={days.includes(d)} onCheckedChange={(on) => toggleDay(d, on === true)} />{dayLabel(d)}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <label id="print-court-label" className="text-xs font-medium">Court</label>
          <Select value={court} onValueChange={setCourt}>
            <SelectTrigger aria-labelledby="print-court-label"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All courts</SelectItem>{courts.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground" role="status">{selected.length ? `${selected.length} games` : "No games for this selection"}</p>
      <div className="flex flex-wrap gap-2 justify-end">
        <Button variant="outline" disabled={!selected.length} onClick={() => onCsv(title, selected)}><Download className="h-4 w-4 mr-2" />CSV</Button>
        {onCalendar && <Button variant="outline" disabled={!selected.length} onClick={() => onCalendar(title, selected)}><CalendarDays className="h-4 w-4 mr-2" />Calendar PDF</Button>}
        <Button disabled={!selected.length} onClick={() => onPrint(title, selected)}><Printer className="h-4 w-4 mr-2" />Print / Save PDF</Button>
      </div>
    </DialogContent>
  </Dialog>;
}