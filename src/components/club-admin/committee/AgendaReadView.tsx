import { FileText } from "lucide-react";
import { agendaNumbers, splitAgendaDocuments, type AgendaItem } from "@/lib/agm/agenda";

type Doc = { name: string; path: string; item?: string };

/** The agenda as it reads on paper: numbered points, sub-points indented, notes and files under each point. */
export function AgendaReadView({ items, documents, onOpenDoc, emptyText }: {
  items: AgendaItem[]; documents: Doc[]; onOpenDoc?: (d: Doc) => void; emptyText?: string;
}) {
  const numbers = agendaNumbers(items);
  const { byItem, other } = splitAgendaDocuments(items, documents as any);
  const file = (d: Doc) => onOpenDoc
    ? <button key={d.path} type="button" className="flex items-center gap-1.5 text-xs underline text-left" onClick={() => onOpenDoc(d)}><FileText className="w-3.5 h-3.5 text-primary shrink-0" />{d.name}</button>
    : <span key={d.path} className="flex items-center gap-1.5 text-xs"><FileText className="w-3.5 h-3.5 text-primary shrink-0" />{d.name}</span>;
  if (!items.length) return <p className="text-xs text-muted-foreground">{emptyText ?? "No agenda yet."}</p>;
  return (
    <div className="space-y-1.5 text-xs">
      {items.map((a, k) => (
        <div key={a.id} className={`flex gap-2 ${a.sub ? "pl-6" : ""}`}>
          <span className={`shrink-0 text-right ${a.sub ? "w-8" : "w-5 font-semibold"}`}>{numbers[k]}{a.sub ? "" : "."}</span>
          <div className="flex-1 space-y-0.5">
            <p className={a.sub ? "" : "font-semibold"}>{a.title}</p>
            {a.note && <p className="text-muted-foreground">{a.note}</p>}
            {((byItem[a.id] ?? []) as Doc[]).map(file)}
          </div>
        </div>
      ))}
      {!!other.length && <div className="pt-1 space-y-0.5"><p className="font-semibold">Other documents</p>{(other as Doc[]).map(file)}</div>}
    </div>
  );
}
