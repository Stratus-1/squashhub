import { afsAmount, type AfsBlock, type AfsDocument } from "@/lib/finance/afs/afs-document";

/** On-screen pages of the statements — the same model the PDF prints. Paper stays white in both themes. */
export function AfsPreview({ model }: { model: AfsDocument }) {
  return (
    <div className="space-y-4" data-testid="afs-preview">
      {model.pages.map(p => (
        <section key={p.id} className="relative mx-auto max-w-[820px] overflow-hidden rounded-md border bg-white p-6 text-[12.5px] leading-relaxed text-neutral-900 shadow-sm sm:p-10">
          {model.draft && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[110px] font-black tracking-widest text-neutral-200/70 -rotate-45 select-none">DRAFT</div>}
          <div className="relative">
            {p.kind !== "cover" && (
              <header className="mb-4 flex items-end gap-3 border-b border-neutral-700 pb-2">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{model.club}</div>
                  <div className="text-[11px] text-neutral-600">{model.subtitle}</div>
                  <h3 className="mt-1.5 text-[15px] font-bold">{p.title}</h3>
                </div>
                {model.logoUrl && <img src={model.logoUrl} alt={`${model.club} logo`} className="max-h-14 max-w-[110px] object-contain" />}
              </header>
            )}
            {p.blocks.map((b, i) => <Block key={i} block={b} logoUrl={model.logoUrl} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

function Block({ block: b, logoUrl }: { block: AfsBlock; logoUrl?: string | null }) {
  if (b.type === "cover") return (
    <div className="py-24 text-center">
      {logoUrl && <img src={logoUrl} alt={`${b.club} logo`} className="mx-auto mb-6 max-h-40 max-w-[240px] object-contain" />}
      <div className="text-2xl font-bold">{b.club}</div>
      {b.lines.map(l => <div key={l} className="mt-2 text-base">{l}</div>)}
    </div>
  );
  if (b.type === "para") return <p className="mb-2.5 whitespace-pre-line">{b.text}</p>;
  if (b.type === "heading") return <h4 className="mb-1.5 mt-3 font-bold">{b.text}</h4>;
  if (b.type === "reviewer") return <p className="rounded border border-dashed border-neutral-400 p-4 text-neutral-600">The independent reviewer's signed report is placed here. Attach their PDF under “Approve &amp; publish” and it is included exactly as supplied.</p>;
  if (b.type === "signature") return (
    <div className="mb-3 mt-10">
      <div className="w-64 border-t border-neutral-700" />
      <div className="mt-1">{b.name ? `${b.name} - ` : ""}{b.role}</div>
    </div>
  );
  if (b.type === "index") return (
    <div>
      <p className="mb-3">{b.intro}</p>
      {b.entries.filter(e => !e.supplementary).map(e => <div key={e.id} className="py-0.5">{e.title}</div>)}
      {b.entries.some(e => e.supplementary) && <div className="mt-3 font-bold">Supplementary information:</div>}
      {b.entries.filter(e => e.supplementary).map(e => <div key={e.id} className="py-0.5">{e.title}</div>)}
      <p className="mt-3 text-[11px] text-neutral-500">Page numbers are added in the PDF.</p>
    </div>
  );
  if (b.type === "kv") return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {b.rows.map(([k, v]) => [<dt key={`${k}-k`} className="font-bold">{k}</dt>, <dd key={`${k}-v`} className="whitespace-pre-line">{v}</dd>])}
    </dl>
  );
  const nVals = b.columns.length - 1;
  return (
    <div className="mb-3 overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-neutral-700 text-left">
            <th className="py-1 pr-2 font-bold">{b.columns[0]}</th>
            {b.noteColumn && <th className="w-14 py-1 text-center font-bold">Notes</th>}
            {b.columns.slice(1).map(c => <th key={c} className="w-28 py-1 text-right font-bold">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {b.rows.map((r, i) => {
            const strong = r.kind === "head" || r.kind === "total" || r.kind === "subtotal";
            if (r.kind === "text") return <tr key={i}><td colSpan={nVals + 1 + (b.noteColumn ? 1 : 0)} className="py-1 pr-2">{r.label}</td></tr>;
            return (
              <tr key={i} className={strong ? "font-bold" : ""}>
                <td className={`py-0.5 pr-2 ${r.kind === "detail" ? "pl-4" : ""} ${r.kind === "head" ? "pt-3" : ""}`}>{r.label}</td>
                {b.noteColumn && <td className="py-0.5 text-center">{r.note ?? ""}</td>}
                {Array.from({ length: nVals }, (_, n) => (
                  <td key={n} className={`py-0.5 text-right tabular-nums ${r.kind === "total" ? "border-b-2 border-t border-neutral-700" : r.kind === "subtotal" ? "border-t border-neutral-700" : ""}`}>{r.values ? afsAmount(r.values[n]) : ""}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
