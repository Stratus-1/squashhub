import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowDown, ArrowUp, Download, FileText, ListOrdered, Paperclip, Plus, Trash2 } from "lucide-react";
import { AGENDA_MAX_ITEMS, moveAgendaItem, standardAgenda, type AgendaItem } from "@/lib/agm/agenda";
import type { AgmDocument } from "@/lib/agm/ballot";

/** Agenda points for the AGM invitation: edit, reorder, add, remove, and attach a report to a point. */
export function AgmAgendaEditor({ items, onChange, docsByItem, onAttach, onRemoveDoc, onDownload, busy }: {
  items: AgendaItem[];
  onChange: (next: AgendaItem[]) => void;
  docsByItem: Record<string, AgmDocument[]>;
  onAttach: (itemId: string, files: FileList | null) => void;
  onRemoveDoc: (d: AgmDocument) => void;
  onDownload: () => void;
  busy: boolean;
}) {
  const patch = (id: string, p: Partial<AgendaItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const add = () => onChange([...items, { id: crypto.randomUUID(), title: "" }]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold flex items-center gap-1.5 flex-1"><ListOrdered className="w-3.5 h-3.5 text-primary" />Agenda</p>
        {!!items.length && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onDownload}><Download className="w-3.5 h-3.5 mr-1" />Download agenda (PDF)</Button>}
      </div>
      {!items.length && (
        <div className="rounded border border-dashed border-border p-2 flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground flex-1">No agenda yet. Start with the standard AGM points and change them to suit your club.</p>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onChange(standardAgenda())}>Use the standard agenda</Button>
        </div>
      )}
      {items.map((it, k) => (
        <div key={it.id} className="rounded border border-border px-2 py-1.5 space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="w-5 text-xs text-muted-foreground text-right shrink-0">{k + 1}.</span>
            <Input className="h-8 text-xs flex-1" value={it.title} maxLength={200} placeholder="Agenda point"
              aria-label={`Agenda point ${k + 1}`} onChange={(e) => patch(it.id, { title: e.target.value })} />
            <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === 0} aria-label={`Move point ${k + 1} up`} onClick={() => onChange(moveAgendaItem(items, k, -1))}><ArrowUp className="w-3.5 h-3.5" /></Button>
            <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === items.length - 1} aria-label={`Move point ${k + 1} down`} onClick={() => onChange(moveAgendaItem(items, k, 1))}><ArrowDown className="w-3.5 h-3.5" /></Button>
            <label className={`h-7 px-1 inline-flex items-center rounded hover:bg-accent ${busy || !it.title.trim() ? "opacity-50 pointer-events-none" : "cursor-pointer"}`} title="Attach a report to this point">
              <Paperclip className="w-3.5 h-3.5" /><span className="sr-only">Attach a report to point {k + 1}</span>
              <input type="file" multiple className="hidden" disabled={busy || !it.title.trim()} onChange={(e) => { onAttach(it.id, e.target.files); e.target.value = ""; }} />
            </label>
            <Button size="sm" variant="ghost" className="h-7 px-1" aria-label={`Remove point ${k + 1}`} onClick={() => onChange(items.filter((x) => x.id !== it.id))}><Trash2 className="w-3.5 h-3.5" /></Button>
          </div>
          <Input className="h-7 text-[11px] ml-6 w-[calc(100%-1.5rem)]" value={it.note ?? ""} maxLength={500} placeholder="Optional note, e.g. who presents it"
            aria-label={`Note for point ${k + 1}`} onChange={(e) => patch(it.id, { note: e.target.value })} />
          {(docsByItem[it.id] ?? []).map((d) => (
            <div key={d.path} className="ml-6 flex items-center gap-2 text-xs">
              <FileText className="w-3.5 h-3.5 text-primary shrink-0" /><span className="flex-1 truncate">{d.name}</span>
              <Button size="sm" variant="ghost" className="h-6 px-1" disabled={busy} onClick={() => onRemoveDoc(d)} aria-label={`Remove ${d.name}`}><Trash2 className="w-3.5 h-3.5" /></Button>
            </div>
          ))}
        </div>
      ))}
      {!!items.length && items.length < AGENDA_MAX_ITEMS && (
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={add}><Plus className="w-3.5 h-3.5 mr-1" />Add agenda point</Button>
      )}
      {!!items.length && <p className="text-[11px] text-muted-foreground">Members see the agenda in the invitation email and on their invitation page. Use the paperclip to attach a report (e.g. the Treasurer's report) to a point. Changes are kept when you save the meeting details.</p>}
    </div>
  );
}
