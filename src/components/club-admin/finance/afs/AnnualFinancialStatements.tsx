import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Download, FileCheck2, FileText, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useClubCurrency } from "@/hooks/use-currency";
import { useAfsCommittee, useAfsPublished, useAfsTemplate, usePublishAfs, useSaveAfsTemplate } from "@/hooks/use-afs";
import { useCanManageClubDocuments } from "@/hooks/use-club-documents";
import { deliverFile } from "@/lib/deliver-file";
import { afsAccountResolver, afsPriorYearEnd, afsYearOptions, computeAfsFigures, type AfsCustomAccount, type AfsFormat, type AfsLedgerLine } from "@/lib/finance/afs/afs-figures";
import { afsBlockers, buildAfsDocument, longDate } from "@/lib/finance/afs/afs-document";
import { buildAfsPdf, loadAfsLogo } from "@/lib/finance/afs/afs-pdf";
import { AfsPreview } from "./AfsPreview";
import { AfsAccountsEditor, AfsDetailsEditor, AfsPriorYearEditor, AfsWordingEditor } from "./AfsEditors";

interface Props {
  clubId: string;
  clubName?: string;
  clubAddress?: string | null;
  logoUrl?: string | null;
  endMonth: number;
  lines: AfsLedgerLine[];
  accounts: Record<string, { label: string; category: string }>;
  customAccounts: AfsCustomAccount[];
  /** Treasurer / Finance permission, club admin or Chairman. */
  canPrepare: boolean;
}

const TABS = [["preview", "Preview"], ["details", "Club details"], ["wording", "Wording"], ["accounts", "Accounts"], ["prior", "Prior year"], ["published", "Published"]] as const;
const FORMAT_LABEL: Record<AfsFormat, string> = { compact: "Compact – no independent reviewer", detailed: "Detailed – independent reviewer" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function AnnualFinancialStatements({ clubId, clubName = "Club", clubAddress, logoUrl, endMonth, lines, accounts, customAccounts, canPrepare }: Props) {
  const { code: currencyCode, symbol: currencySymbol } = useClubCurrency() as { code: string; symbol: string };
  const [params, setParams] = useSearchParams();
  const { data: template, isLoading } = useAfsTemplate(clubId);
  const { data: published = [] } = useAfsPublished(clubId);
  const { data: committee } = useAfsCommittee(clubId);
  const { data: canFile = false } = useCanManageClubDocuments(clubId);
  const save = useSaveAfsTemplate(clubId);
  const publish = usePublishAfs(clubId);
  const [reviewerFile, setReviewerFile] = useState<File | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const firstEntry = useMemo(() => lines.reduce<string | null>((min, l) => (!min || l.created_at < min ? l.created_at : min), null), [lines]);
  const years = useMemo(() => afsYearOptions(endMonth, firstEntry), [endMonth, firstEntry]);
  const today = new Date().toLocaleDateString("en-CA");
  const yearEnd = years.includes(params.get("afsYear") ?? "") ? params.get("afsYear")! : years.find(y => y < today) ?? years[0];
  const tab = TABS.some(([k]) => k === params.get("afsTab")) ? params.get("afsTab")! : "preview";
  const setParam = (key: string, value: string) => setParams(p => { const n = new URLSearchParams(p); n.set(key, value); return n; }, { replace: true });

  const format: AfsFormat = template?.settings.format ?? "compact";
  const priorYearEnd = afsPriorYearEnd(yearEnd);
  const manualPrior = template?.prior_figures?.[priorYearEnd] ?? null;
  const resolve = useMemo(() => afsAccountResolver(accounts, customAccounts), [accounts, customAccounts]);
  const figures = useMemo(() => computeAfsFigures({ lines, resolve, yearEnd, mapping: template?.account_mapping, manualPrior }), [lines, resolve, yearEnd, template?.account_mapping, manualPrior]);
  const ledgerCovers = useMemo(() => computeAfsFigures({ lines, resolve, yearEnd }).comparative === "ledger", [lines, resolve, yearEnd]);

  const defaults = { committee: committee?.names ?? [], address: (clubAddress ?? "").split(/,\s*/).join("\n") };
  const settings = { ...template?.settings, committee: template?.settings.committee ?? defaults.committee, address: template?.settings.address ?? defaults.address };
  const docInput = { clubName, format, figures, settings, sections: template?.sections, currencyCode, currencySymbol, chairmanName: committee?.chairman, logoUrl };
  const model = useMemo(() => buildAfsDocument({ ...docInput, draft: true }), [JSON.stringify(docInput)]); // eslint-disable-line react-hooks/exhaustive-deps
  const blockers = afsBlockers(figures, settings, today);
  const versions = published.filter(p => p.year_end === yearEnd);
  const baseName = `${slug(clubName)}_annual-financial-statements_${yearEnd}`;

  const saveTemplate = (patch: Parameters<typeof save.mutate>[0], ok = "Saved") => save.mutate(patch, { onSuccess: () => toast.success(ok), onError: (e: any) => toast.error(e?.message || "Could not save") });
  const reviewerBytes = async () => (reviewerFile && format === "detailed" ? await reviewerFile.arrayBuffer() : null);

  const downloadDraft = async () => {
    setBusy(true);
    try {
      const pdf = await buildAfsPdf(model, await reviewerBytes(), await loadAfsLogo(logoUrl));
      await deliverFile(new Blob([pdf as BlobPart], { type: "application/pdf" }), `${baseName}_draft.pdf`);
    } catch (e: any) { toast.error(e?.message || "Could not create the PDF"); }
    setBusy(false);
  };

  const approve = async () => {
    setBusy(true);
    try {
      const final = buildAfsDocument({ ...docInput, draft: false, approvalDate: today });
      const pdf = await buildAfsPdf(final, await reviewerBytes(), await loadAfsLogo(logoUrl));
      const version = await publish.mutateAsync({
        pdf, yearEnd, format, fileName: `${baseName}.pdf`, approvedName: committee?.chairman ?? "",
        title: `Annual Financial Statements – year ended ${longDate(yearEnd)}`,
        snapshot: { document: final, figures, settings, account_mapping: template?.account_mapping ?? {} },
      });
      toast.success(version > 1 ? `Version ${version} published to Documents → Financial reports` : "Published to Documents → Financial reports");
      setReviewerFile(null);
      setParam("afsTab", "published");
    } catch (e: any) { toast.error(e?.message || "Could not publish"); }
    setBusy(false);
    setConfirmOpen(false);
  };

  if (isLoading || !template) return <Card className="p-4 text-sm text-muted-foreground">Loading the statements…</Card>;

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-primary" />
          <h3 className="mr-auto text-sm font-semibold">Annual Financial Statements — {clubName}</h3>
          <Select value={yearEnd} onValueChange={v => setParam("afsYear", v)}>
            <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Financial year"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map(y => <SelectItem key={y} value={y}>Year ended {longDate(y)}{y >= today ? " (in progress)" : ""}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={format} disabled={!canPrepare || save.isPending} onValueChange={v => saveTemplate({ settings: { ...template.settings, format: v as AfsFormat } }, "Format changed")}>
            <SelectTrigger className="h-8 w-[270px] text-xs" aria-label="Format"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(FORMAT_LABEL) as AfsFormat[]).map(k => <SelectItem key={k} value={k}>{FORMAT_LABEL[k]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">
          {format === "compact"
            ? "Compact: general information, the committee's approval and report, the income statement and the balance sheet. Marked “Unaudited – prepared by the committee”."
            : "Detailed: the full set, with the independent reviewer's report, all four statements, accounting policies, notes and the detailed income statement."}
          {" "}Figures come straight from the club's ledger; preparing statements never changes the ledger or any member's balance.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {versions.length > 0 ? <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" /> Published (version {versions[0].version})</Badge> : <Badge variant="outline">Draft</Badge>}
          <Badge variant="outline">{figures.comparative === "manual" ? "Last year: typed-in figures" : figures.comparative === "ledger" ? "Last year: from the ledger" : "No last-year figures yet"}</Badge>
          <span className="mr-auto" />
          {format === "detailed" && canPrepare && <>
            <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setReviewerFile(f); }} />
            {reviewerFile
              ? <Badge variant="secondary" className="gap-1">Reviewer's report: {reviewerFile.name}<button type="button" aria-label="Remove reviewer's report" onClick={() => setReviewerFile(null)}><X className="h-3 w-3" /></button></Badge>
              : <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => fileRef.current?.click()}><Paperclip className="h-3.5 w-3.5" /> Attach reviewer's signed report (PDF)</Button>}
          </>}
          <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={busy} onClick={downloadDraft}><Download className="h-3.5 w-3.5" /> Download draft PDF</Button>
          <Button size="sm" className="h-8 gap-1.5" disabled={busy || blockers.length > 0 || !canPrepare || !canFile} onClick={() => setConfirmOpen(true)}><FileCheck2 className="h-3.5 w-3.5" /> {versions.length ? "Approve & publish new version" : "Approve & publish"}</Button>
        </div>
        {blockers.length > 0 && (
          <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> Before these statements can be approved</div>
            <ul className="list-disc space-y-0.5 pl-5">{blockers.map(b => <li key={b}>{b}</li>)}</ul>
          </div>
        )}
        {blockers.length === 0 && canPrepare && !canFile && <p className="text-xs text-muted-foreground">Ready for approval. The Chairman, Secretary or a club admin approves and publishes them to members.</p>}
        {figures.comparative === "none" && <p className="text-xs text-muted-foreground">The ledger starts in this financial year. Add last year's figures under “Prior year” so the statements show both years.</p>}
      </Card>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Annual Financial Statements sections">
        {TABS.map(([k, label]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"} className="h-8" onClick={() => setParam("afsTab", k)}>{label}{k === "published" && published.length ? ` (${published.length})` : ""}</Button>)}
      </div>

      {tab === "preview" && <AfsPreview model={model} />}
      {tab === "details" && <AfsDetailsEditor value={template.settings} canEdit={canPrepare} saving={save.isPending} defaults={defaults} format={format} onSave={v => saveTemplate({ settings: v })} />}
      {tab === "wording" && <AfsWordingEditor value={template.sections} canEdit={canPrepare} saving={save.isPending} format={format} onSave={v => saveTemplate({ sections: v })} />}
      {tab === "accounts" && <AfsAccountsEditor value={template.account_mapping} canEdit={canPrepare} saving={save.isPending} figures={figures} onSave={v => saveTemplate({ account_mapping: v })} />}
      {tab === "prior" && <AfsPriorYearEditor value={manualPrior} canEdit={canPrepare} saving={save.isPending} priorYearEnd={priorYearEnd} ledgerCovers={ledgerCovers}
        onSave={v => saveTemplate({ prior_figures: { ...template.prior_figures, [priorYearEnd]: v! } })}
        onRemove={() => { const { [priorYearEnd]: _gone, ...rest } = template.prior_figures; saveTemplate({ prior_figures: rest }, "Typed-in figures removed"); }} />}
      {tab === "published" && (
        <Card className="divide-y">
          {published.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nothing published yet. Approved statements are filed under Documents → Financial reports, where members can read them.</p>}
          {published.map(p => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs">
              <span className="mr-auto font-medium">Year ended {longDate(p.year_end)} · version {p.version}</span>
              <Badge variant="outline">{p.format === "compact" ? "Compact" : "Detailed"}</Badge>
              <span className="text-muted-foreground">Approved {longDate(p.approved_at)}{p.approved_name ? ` · ${p.approved_name}` : ""}</span>
              {!p.document_id && <Badge variant="outline">PDF removed from Documents</Badge>}
            </div>
          ))}
          {published.length > 0 && <p className="p-3 text-[11px] text-muted-foreground">Published versions are frozen. To correct a year, fix the ledger or wording and publish a new version; earlier versions are kept. The PDFs are under Documents → Financial reports.</p>}
        </Card>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve and publish to members?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>The {format === "compact" ? "Compact" : "Detailed"} statements for the year ended {longDate(yearEnd)} will be dated today{committee?.chairman ? `, carry ${committee.chairman}'s name as Chairman` : ""} and be filed under Documents → Financial reports, where every member can read them.</p>
                <p>This version's figures and wording are frozen. {versions.length ? `Version ${versions[0].version} stays on record.` : ""}</p>
                {format === "detailed" && !reviewerFile && <p className="font-medium text-amber-600">No reviewer's signed report is attached, so that page will only hold a placeholder.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Not yet</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void approve(); }}>{busy ? "Publishing…" : "Approve & publish"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
