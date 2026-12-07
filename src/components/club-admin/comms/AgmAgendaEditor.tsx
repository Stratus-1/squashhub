import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowDown, ArrowUp, CornerDownRight, CornerUpLeft, Download, Eye, FileText, GripVertical, ListOrdered, Paperclip, Plus, Trash2 } from "lucide-react";
import { AGENDA_MAX_ITEMS, agendaNumbers, moveAgendaItem, reorderAgenda, standardAgenda, toggleAgendaSub, type AgendaItem } from "@/lib/agm/agenda";
import type { AgmDocument } from "@/lib/agm/ballot";

type Props = {
  items: AgendaItem[];
  onChange: (next: AgendaItem[]) => void;
  docsByItem: Record<string, AgmDocument[]>;
  onAttach: (itemId: string, files: FileList | null) => void;
  onRemoveDoc: (d: AgmDocument) => void;
  onDownload: () => void;
  /** Opens the agenda exactly as it downloads. */
  onPreview?: () => void;
  busy: boolean;
  /** Standard points offered for an empty agenda (AGM points unless another meeting type passes its own). */
  standard?: () => AgendaItem[];
  emptyText?: string;
  footnote?: string;
  onOpenDoc?: (d: AgmDocument) => void;
};

/**
 * Agenda points for a meeting: edit, add, remove, drag (or use the arrows) to any position, turn a
 * point into a sub-point of the one above it, and attach a file to a point.
 */
export function AgmAgendaEditor({ items, onChange, docsByItem, onAttach, onRemoveDoc, onDownload, onPreview, busy, standard = standardAgenda, emptyText, footnote, onOpenDoc }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const numbers = agendaNumbers(items);
  const add = () => onChange([...items, { id: crypto.randomUUID(), title: "" }]);
  const dropped = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) onChange(reorderAgenda(items, String(e.active.id), String(e.over.id)));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold flex items-center gap-1.5 flex-1"><ListOrdered className="w-3.5 h-3.5 text-primary" />Agenda</p>
        {!!items.length && onPreview && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onPreview}><Eye className="w-3.5 h-3.5 mr-1" />Preview agenda</Button>}
        {!!items.length && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onDownload}><Download className="w-3.5 h-3.5 mr-1" />Download agenda (PDF)</Button>}
      </div>
      {!items.length && (
        <div className="rounded border border-dashed border-border p-2 flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground flex-1">{emptyText ?? "No agenda yet. Start with the standard AGM points and change them to suit your club."}</p>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onChange(standard())}>Use the standard agenda</Button>
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dropped}>
        <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          {items.map((it, k) => (
            <AgendaRow key={it.id} item={it} index={k} count={items.length} number={numbers[k]} docs={docsByItem[it.id] ?? []} busy={busy}
              onPatch={(p) => onChange(items.map((i) => (i.id === it.id ? { ...i, ...p } : i)))}
              onMove={(dir) => onChange(moveAgendaItem(items, k, dir))}
              onToggleSub={() => onChange(toggleAgendaSub(items, it.id))}
              onRemove={() => onChange(items.filter((x) => x.id !== it.id))}
              onAttach={onAttach} onRemoveDoc={onRemoveDoc} onOpenDoc={onOpenDoc} />
          ))}
        </SortableContext>
      </DndContext>
      {!!items.length && items.length < AGENDA_MAX_ITEMS && (
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={add}><Plus className="w-3.5 h-3.5 mr-1" />Add agenda point</Button>
      )}
      {!!items.length && <p className="text-[11px] text-muted-foreground">Drag a point by its handle (or use the arrows) to move it anywhere. The bent arrow makes a point a sub-point of the one above it (for example 6.1); drag a sub-point onto another main point to move it under that heading. {footnote ?? "Members see the agenda in the invitation email and on their invitation page. Use the paperclip to attach a report (e.g. the Treasurer's report) to a point. Changes are kept when you save the meeting details."}</p>}
    </div>
  );
}

function AgendaRow({ item: it, index: k, count, number, docs, busy, onPatch, onMove, onToggleSub, onRemove, onAttach, onRemoveDoc, onOpenDoc }: {
  item: AgendaItem; index: number; count: number; number: string; docs: AgmDocument[]; busy: boolean;
  onPatch: (p: Partial<AgendaItem>) => void; onMove: (dir: -1 | 1) => void; onToggleSub: () => void; onRemove: () => void;
  onAttach: (itemId: string, files: FileList | null) => void; onRemoveDoc: (d: AgmDocument) => void; onOpenDoc?: (d: AgmDocument) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: it.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded border border-border bg-card px-2 py-1.5 space-y-1 ${it.sub ? "ml-6" : ""} ${isDragging ? "relative z-10 opacity-80 shadow-lg" : ""}`}>
      <div className="flex items-center gap-1">
        <button type="button" className="h-7 w-5 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground hover:bg-accent cursor-grab active:cursor-grabbing touch-none"
          aria-label={`Drag point ${number} to another position`} {...attributes} {...listeners}><GripVertical className="w-3.5 h-3.5" /></button>
        <span className="w-7 text-xs text-muted-foreground text-right shrink-0">{number}{it.sub ? "" : "."}</span>
        <Input className="h-8 text-xs flex-1 min-w-0" value={it.title} maxLength={200} placeholder={it.sub ? "Sub-point" : "Agenda point"}
          aria-label={`Agenda point ${number}`} onChange={(e) => onPatch({ title: e.target.value })} />
        <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === 0}
          aria-label={it.sub ? `Make point ${number} a main point` : `Make point ${number} a sub-point of the point above`}
          title={it.sub ? "Make this a main point" : "Make this a sub-point of the point above"} onClick={onToggleSub}>
          {it.sub ? <CornerUpLeft className="w-3.5 h-3.5" /> : <CornerDownRight className="w-3.5 h-3.5" />}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === 0} aria-label={`Move point ${number} up`} onClick={() => onMove(-1)}><ArrowUp className="w-3.5 h-3.5" /></Button>
        <Button size="sm" variant="ghost" className="h-7 px-1" disabled={k === count - 1} aria-label={`Move point ${number} down`} onClick={() => onMove(1)}><ArrowDown className="w-3.5 h-3.5" /></Button>
        <label className={`h-7 px-1 inline-flex items-center rounded hover:bg-accent ${busy || !it.title.trim() ? "opacity-50 pointer-events-none" : "cursor-pointer"}`} title="Attach a file to this point">
          <Paperclip className="w-3.5 h-3.5" /><span className="sr-only">Attach a report to point {number}</span>
          <input type="file" multiple className="hidden" disabled={busy || !it.title.trim()} onChange={(e) => { onAttach(it.id, e.target.files); e.target.value = ""; }} />
        </label>
        <Button size="sm" variant="ghost" className="h-7 px-1" aria-label={`Remove point ${number}`} onClick={onRemove}><Trash2 className="w-3.5 h-3.5" /></Button>
      </div>
      <Input className="h-7 text-[11px] ml-12 w-[calc(100%-3rem)]" value={it.note ?? ""} maxLength={500} placeholder="Optional note, e.g. who presents it"
        aria-label={`Note for point ${number}`} onChange={(e) => onPatch({ note: e.target.value })} />
      {docs.map((d) => (
        <div key={d.path} className="ml-12 flex items-center gap-2 text-xs">
          <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
          {onOpenDoc ? <button type="button" className="flex-1 truncate text-left underline" onClick={() => onOpenDoc(d)}>{d.name}</button> : <span className="flex-1 truncate">{d.name}</span>}
          <Button size="sm" variant="ghost" className="h-6 px-1" disabled={busy} onClick={() => onRemoveDoc(d)} aria-label={`Remove ${d.name}`}><Trash2 className="w-3.5 h-3.5" /></Button>
        </div>
      ))}
    </div>
  );
}
