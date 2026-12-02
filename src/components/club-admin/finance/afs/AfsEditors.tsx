import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BS_LINES, IS_LINES, LINE_LABELS, LINES_BY_CATEGORY, type AfsBsKey, type AfsDetailRow, type AfsFigures, type AfsFormat, type AfsLineKey, type AfsPriorYear } from "@/lib/finance/afs/afs-figures";
import { STANDARD_SECTIONS, TAX_NOTE_DEFAULTS, templateSections, type AfsSectionsConfig, type AfsSettings, type AfsTaxStatus } from "@/lib/finance/afs/afs-template";
import { afsAmount, longDate } from "@/lib/finance/afs/afs-document";

interface EditorProps<T> { value: T; canEdit: boolean; saving: boolean; onSave: (v: T) => void }
const SaveBar = ({ dirty, saving, canEdit, onSave, onReset }: { dirty: boolean; saving: boolean; canEdit: boolean; onSave: () => void; onReset: () => void }) => canEdit ? (
  <div className="flex items-center justify-end gap-2">
    {dirty && <Button size="sm" variant="ghost" className="h-8" onClick={onReset}>Discard changes</Button>}
    <Button size="sm" className="h-8" disabled={!dirty || saving} onClick={onSave}>{saving ? "Saving…" : "Save"}</Button>
  </div>
) : <p className="text-xs text-muted-foreground">You can view this, but only the Treasurer, Chairman or a club admin can change it.</p>;

function useDraft<T>(value: T) {
  const [draft, setDraft] = useState(value);
  const key = JSON.stringify(value);
  useEffect(() => { setDraft(value); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key]);
  return { draft, setDraft, dirty: JSON.stringify(draft) !== key, reset: () => setDraft(value) };
}

/* ── Club details and the income tax confirmation (note 5) ── */
export function AfsDetailsEditor({ value, canEdit, saving, onSave, defaults, format }: EditorProps<AfsSettings> & { defaults: { committee: string[]; address: string }; format: AfsFormat }) {
  const { draft, setDraft, dirty, reset } = useDraft(value);
  const set = (patch: Partial<AfsSettings>) => setDraft(d => ({ ...d, ...patch }));
  const committee = draft.committee ?? defaults.committee;
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <div>
          <h4 className="text-sm font-semibold">Income tax (note 5)</h4>
          <p className="text-xs text-muted-foreground">Every club confirms this before its statements can be approved. The wording prints in the income tax note and can be changed.</p>
        </div>
        <RadioGroup value={draft.tax_status ?? ""} onValueChange={v => set({ tax_status: v as AfsTaxStatus, tax_note: "" })} disabled={!canEdit} className="gap-2">
          <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="exempt" className="mt-0.5" /><span><span className="font-medium">Exempt from income tax</span><span className="block text-xs text-muted-foreground">SARS has approved the club as a recreational club.</span></span></label>
          <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="not_exempt" className="mt-0.5" /><span><span className="font-medium">Not exempt</span><span className="block text-xs text-muted-foreground">The club has no approval and pays income tax on its taxable income.</span></span></label>
        </RadioGroup>
        {draft.tax_status
          ? <div><Label className="text-xs">Wording of the note</Label><Textarea rows={4} disabled={!canEdit} className="text-sm" value={draft.tax_note?.trim() ? draft.tax_note : TAX_NOTE_DEFAULTS[draft.tax_status]} onChange={e => set({ tax_note: e.target.value })} /></div>
          : <Badge variant="outline" className="border-amber-500 text-amber-600">Not confirmed yet</Badge>}
      </Card>
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <h4 className="text-sm font-semibold sm:col-span-2">General information</h4>
        <div><Label className="text-xs">Country</Label><Input disabled={!canEdit} className="h-8 text-sm" value={draft.country ?? "South Africa"} onChange={e => set({ country: e.target.value })} /></div>
        <div><Label className="text-xs">Nature of business</Label><Input disabled={!canEdit} className="h-8 text-sm" value={draft.nature ?? "Squash Club"} onChange={e => set({ nature: e.target.value })} /></div>
        <div><Label className="text-xs">Committee members (one per line)</Label><Textarea rows={6} disabled={!canEdit} className="text-sm" value={committee.join("\n")} onChange={e => set({ committee: e.target.value.split("\n") })} />
          {!draft.committee && <p className="mt-1 text-[11px] text-muted-foreground">Taken from the club's current office bearers. Add the other committee members.</p>}</div>
        <div><Label className="text-xs">Business address</Label><Textarea rows={6} disabled={!canEdit} className="text-sm" value={draft.address ?? defaults.address} onChange={e => set({ address: e.target.value })} /></div>
        {format === "detailed" && <>
          <div><Label className="text-xs">Independent reviewer (firm)</Label><Input disabled={!canEdit} className="h-8 text-sm" value={draft.reviewer_name ?? ""} onChange={e => set({ reviewer_name: e.target.value })} /></div>
          <div><Label className="text-xs">Reviewer's address</Label><Textarea rows={4} disabled={!canEdit} className="text-sm" value={draft.reviewer_address ?? ""} onChange={e => set({ reviewer_address: e.target.value })} /></div>
        </>}
      </Card>
      <SaveBar dirty={dirty} saving={saving} canEdit={canEdit} onReset={reset} onSave={() => onSave({ ...draft, committee: draft.committee?.map(c => c.trim()).filter(Boolean) })} />
    </div>
  );
}

/* ── Wording: edit, hide, reorder, add own sections, restore the standard ── */
const PLACEHOLDERS = "{{club_name}} {{year_end}} {{approval_date}} {{chairman_name}} {{reviewer_name}} {{currency_name}} {{tax_note}} {{signature}}";
export function AfsWordingEditor({ value, canEdit, saving, onSave, format }: EditorProps<AfsSectionsConfig> & { format: AfsFormat }) {
  const { draft, setDraft, dirty, reset } = useDraft(value);
  const [open, setOpen] = useState<string | null>(null);
  const sections = templateSections(draft, format);
  const override = (id: string, patch: { title?: string; body?: string; hidden?: boolean }) => setDraft(d => ({ ...d, overrides: { ...d.overrides, [id]: { ...d.overrides?.[id], ...patch } } }));
  const move = (id: string, by: number) => {
    const order = sections.map(s => s.id), i = order.indexOf(id), j = i + by;
    if (j < 1 || j >= order.length) return; // the cover stays first
    [order[i], order[j]] = [order[j], order[i]];
    setDraft(d => ({ ...d, order }));
  };
  const add = () => {
    const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
    setDraft(d => ({ ...d, custom: [...(d.custom ?? []), { id, title: "New section", body: "" }], order: [...sections.map(s => s.id), id] }));
    setOpen(id);
  };
  const editCustom = (id: string, patch: { title?: string; body?: string }) => setDraft(d => ({ ...d, custom: (d.custom ?? []).map(c => (c.id === id ? { ...c, ...patch } : c)) }));
  const remove = (id: string) => setDraft(d => ({ ...d, custom: (d.custom ?? []).filter(c => c.id !== id), order: d.order?.filter(o => o !== id) }));
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">This is your club's template. Figures and tables fill in from the ledger; wording is yours to change and is reused every year. Sections marked “Detailed only” do not print in the Compact format.</p>
      {sections.map((s, i) => {
        const standard = STANDARD_SECTIONS.find(x => x.id === s.id);
        const changed = !!draft.overrides?.[s.id]?.title || draft.overrides?.[s.id]?.body !== undefined;
        const prints = s.formats.includes(format);
        return (
          <Card key={s.id} className={`p-3 ${s.hidden || !prints ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="mr-auto text-left text-sm font-medium hover:underline" onClick={() => setOpen(open === s.id ? null : s.id)}>{s.title}</button>
              {!prints && <Badge variant="outline" className="text-[10px]">{s.formats[0] === "detailed" ? "Detailed only" : "Compact only"}</Badge>}
              {s.kind !== "text" && <Badge variant="secondary" className="text-[10px]">From the ledger</Badge>}
              {changed && <Badge variant="outline" className="text-[10px]">Edited</Badge>}
              {s.hidden && <Badge variant="outline" className="text-[10px]">Hidden</Badge>}
              {canEdit && s.kind !== "cover" && <>
                <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${s.title} up`} disabled={i <= 1} onClick={() => move(s.id, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${s.title} down`} disabled={i === sections.length - 1} onClick={() => move(s.id, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={s.hidden ? `Show ${s.title}` : `Hide ${s.title}`} onClick={() => override(s.id, { hidden: !s.hidden })}>{s.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</Button>
                {s.custom && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Delete ${s.title}`} onClick={() => remove(s.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
              </>}
            </div>
            {open === s.id && s.kind !== "cover" && (
              <div className="mt-3 space-y-2">
                <div><Label className="text-xs">Heading</Label><Input disabled={!canEdit} className="h-8 text-sm" value={s.custom ? s.title : draft.overrides?.[s.id]?.title ?? s.title} onChange={e => (s.custom ? editCustom(s.id, { title: e.target.value }) : override(s.id, { title: e.target.value }))} /></div>
                {s.kind === "text" && <div><Label className="text-xs">Wording</Label><Textarea rows={14} disabled={!canEdit} className="text-sm" value={s.body ?? ""} onChange={e => (s.custom ? editCustom(s.id, { body: e.target.value }) : override(s.id, { body: e.target.value }))} />
                  <p className="mt-1 text-[11px] text-muted-foreground">Leave a blank line between paragraphs. These fill in automatically: {PLACEHOLDERS}</p></div>}
                {canEdit && standard && changed && <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => setDraft(d => { const { [s.id]: o, ...rest } = d.overrides ?? {}; return { ...d, overrides: o?.hidden ? { ...rest, [s.id]: { hidden: true } } : rest }; })}><RotateCcw className="h-3.5 w-3.5" /> Restore standard wording</Button>}
              </div>
            )}
          </Card>
        );
      })}
      {canEdit && <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={add}><Plus className="h-3.5 w-3.5" /> Add a section</Button>
        {draft.order?.length ? <Button size="sm" variant="ghost" className="h-8 gap-1.5" onClick={() => setDraft(d => ({ ...d, order: undefined }))}><RotateCcw className="h-3.5 w-3.5" /> Restore standard order</Button> : null}
      </div>}
      <SaveBar dirty={dirty} saving={saving} canEdit={canEdit} onReset={reset} onSave={() => onSave(draft)} />
    </div>
  );
}

/* ── Which statement line each ledger account belongs to ── */
export function AfsAccountsEditor({ value, canEdit, saving, onSave, figures }: EditorProps<Record<string, string>> & { figures: AfsFigures }) {
  const { draft, setDraft, dirty, reset } = useDraft(value);
  const amountOf = (key: string) => { for (const l of Object.values(figures.lines)) { const a = l.accounts.find(x => x.key === key); if (a) return a.current; } return 0; };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Each ledger account is placed on a statement line automatically. Change the line only if an account belongs somewhere else; the figures themselves always come from the ledger.</p>
      {figures.unassigned.length > 0 && <Card className="border-destructive p-3 text-xs">These ledger accounts could not be placed and are left out: {figures.unassigned.join(", ")}. Check the Chart of Accounts.</Card>}
      <Card className="divide-y">
        {figures.accounts.map(a => {
          const line = (draft[a.key] as AfsLineKey) ?? a.defaultLine;
          return (
            <div key={a.key} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs">
              <span className="min-w-[180px] flex-1 font-medium">{a.label}</span>
              <span className="w-16 text-muted-foreground">{a.category}</span>
              <span className="w-24 text-right tabular-nums">{afsAmount(amountOf(a.key))}</span>
              <Select value={line} disabled={!canEdit} onValueChange={v => setDraft(d => { const next = { ...d }; if (v === a.defaultLine) delete next[a.key]; else next[a.key] = v; return next; })}>
                <SelectTrigger className="h-8 w-[220px] text-xs" aria-label={`Statement line for ${a.label}`}><SelectValue /></SelectTrigger>
                <SelectContent>{LINES_BY_CATEGORY[a.category].map(k => <SelectItem key={k} value={k}>{LINE_LABELS[k]}{k === a.defaultLine ? "" : " (changed)"}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          );
        })}
        {figures.accounts.length === 0 && <p className="p-3 text-xs text-muted-foreground">No ledger entries up to this year end.</p>}
      </Card>
      <SaveBar dirty={dirty} saving={saving} canEdit={canEdit} onReset={reset} onSave={() => onSave(draft)} />
    </div>
  );
}

/* ── Prior-year figures, only for a year the ledger does not cover ── */
const num = (s: string) => { const n = Number(String(s).replace(/[\s,]/g, "")); return Number.isFinite(n) ? n : 0; };
export function AfsPriorYearEditor({ value, canEdit, saving, onSave, onRemove, priorYearEnd, ledgerCovers }: EditorProps<AfsPriorYear | null> & { onRemove: () => void; priorYearEnd: string; ledgerCovers: boolean }) {
  const { draft, setDraft, dirty, reset } = useDraft<AfsPriorYear>(value ?? { closing: {}, opening: {}, detail: {} });
  const setClosing = (k: AfsLineKey, v: string) => setDraft(d => ({ ...d, closing: { ...d.closing, [k]: num(v) } }));
  const setOpening = (k: AfsBsKey, v: string) => setDraft(d => ({ ...d, opening: { ...d.opening, [k]: num(v) } }));
  const setDetail = (k: AfsLineKey, rows: AfsDetailRow[]) => setDraft(d => ({ ...d, detail: { ...d.detail, [k]: rows } }));
  const c = (k: AfsLineKey) => draft.closing[k] ?? 0;
  const assets = c("receivables") + c("inventory") + c("cash"), fundsLiab = c("funds") + c("payables");
  const surplus = c("revenue") - c("cost_of_sales") + c("other_income") + c("finance_income") - c("operating_costs") - c("tax");
  const LineRow = ({ k }: { k: AfsLineKey }) => {
    const rows = draft.detail?.[k] ?? [];
    const detailSum = rows.reduce((s, r) => s + r.amount, 0);
    return (
      <div className="border-b px-3 py-2 last:border-b-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-[180px] flex-1 font-medium">{k === "funds" ? "Accumulated funds (a deficit is negative)" : LINE_LABELS[k]}</span>
          <Input disabled={!canEdit} inputMode="decimal" aria-label={`${LINE_LABELS[k]} at ${priorYearEnd}`} className="h-8 w-32 text-right text-xs" defaultValue={draft.closing[k] ?? ""} key={`${k}-${draft.closing[k] ?? ""}`} onBlur={e => setClosing(k, e.target.value)} />
          {k !== "funds" && canEdit && <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11px]" onClick={() => setDetail(k, [...rows, { label: "", amount: 0 }])}><Plus className="h-3 w-3" /> Breakdown</Button>}
        </div>
        {rows.map((r, i) => (
          <div key={i} className="mt-1 flex items-center gap-2 pl-4">
            <Input disabled={!canEdit} placeholder="Description" className="h-7 flex-1 text-xs" defaultValue={r.label} onBlur={e => setDetail(k, rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <Input disabled={!canEdit} inputMode="decimal" className="h-7 w-28 text-right text-xs" defaultValue={r.amount || ""} onBlur={e => setDetail(k, rows.map((x, j) => (j === i ? { ...x, amount: num(e.target.value) } : x)))} />
            {canEdit && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remove line" onClick={() => setDetail(k, rows.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3" /></Button>}
          </div>
        ))}
        {rows.length > 0 && Math.round(detailSum) !== Math.round(c(k)) && <p className="mt-1 pl-4 text-[11px] text-amber-600">The breakdown adds up to {afsAmount(detailSum)}, not {afsAmount(c(k))}.</p>}
      </div>
    );
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        The statements show last year next to this year. {ledgerCovers ? "The ledger already covers" : "The ledger does not cover"} the year ended {longDate(priorYearEnd)}
        {ledgerCovers ? ", so nothing is needed here. Figures typed in here replace the ledger's figures for that year." : ", so type its figures in from last year's signed statements. This is needed once; later years come from the ledger."} Enter whole amounts as positive numbers.
      </p>
      <Card><div className="border-b bg-muted/50 px-3 py-2 text-xs font-semibold">Balance sheet at {longDate(priorYearEnd)}</div>{BS_LINES.map(k => <LineRow key={k} k={k} />)}
        <p className={`px-3 py-2 text-[11px] ${Math.round(assets) === Math.round(fundsLiab) ? "text-muted-foreground" : "text-amber-600"}`}>Total assets {afsAmount(assets)} · Funds and liabilities {afsAmount(fundsLiab)}{Math.round(assets) === Math.round(fundsLiab) ? " — balances" : " — these should be equal"}</p></Card>
      <Card><div className="border-b bg-muted/50 px-3 py-2 text-xs font-semibold">Income and expenses for the year ended {longDate(priorYearEnd)}</div>{IS_LINES.map(k => <LineRow key={k} k={k} />)}
        <p className="px-3 py-2 text-[11px] text-muted-foreground">Surplus / (deficit) for that year: {afsAmount(surplus)}</p></Card>
      <Card><div className="border-b bg-muted/50 px-3 py-2 text-xs font-semibold">Balances at the start of that year (optional — for last year's cash flow column)</div>
        <div className="grid gap-2 p-3 sm:grid-cols-5">{BS_LINES.map(k => <div key={k}><Label className="text-[11px]">{LINE_LABELS[k]}</Label><Input disabled={!canEdit} inputMode="decimal" className="h-8 text-right text-xs" defaultValue={draft.opening?.[k] ?? ""} key={`${k}-${draft.opening?.[k] ?? ""}`} onBlur={e => setOpening(k, e.target.value)} /></div>)}</div></Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {canEdit && value ? <Button size="sm" variant="outline" className="h-8" onClick={onRemove}>Remove typed-in figures</Button> : <span />}
        <SaveBar dirty={dirty} saving={saving} canEdit={canEdit} onReset={reset} onSave={() => onSave({ ...draft, detail: Object.fromEntries(Object.entries(draft.detail ?? {}).map(([k, rows]) => [k, (rows ?? []).filter(r => r.label.trim())])) })} />
      </div>
    </div>
  );
}
