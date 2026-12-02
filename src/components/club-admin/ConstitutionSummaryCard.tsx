import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpenCheck, Check, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useClubConstitution, useConstitutionMutations } from "@/hooks/use-constitution-summary";
import {
  CONSTITUTION_TOPICS, clausesForTopic, monthName, yearEndDiffers,
  type ConstitutionClause, type ConstitutionTopic,
} from "@/lib/constitution-summary";

type Draft = { id: string | null; topic: ConstitutionTopic; ref: string; text: string };

/**
 * What the club's constitution says on the points admins look up most.
 * Read from the newest document under "Constitution & amendments"; never
 * changes club settings.
 */
export function ConstitutionSummaryCard({ clubId, readingIds }: { clubId: string; readingIds?: Set<string> }) {
  const { data, isLoading } = useClubConstitution(clubId);
  const m = useConstitutionMutations(clubId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const { data: clubMonth } = useQuery({
    queryKey: ["club-fy-end-month", clubId],
    queryFn: async () => {
      const { data: c } = await supabase.from("clubs").select("financial_year_end_month").eq("id", clubId).maybeSingle();
      return Number((c as any)?.financial_year_end_month || 0) || null;
    },
  });

  if (isLoading || !data) return null;
  const doc = data.latest;
  const summary = doc ? data.summaries.find((s) => s.document_id === doc.id) ?? null : null;
  const reading = !!doc && (m.extract.isPending || !!readingIds?.has(doc.id));

  const read = async (force: boolean) => {
    if (!doc) return;
    try { await m.extract.mutateAsync({ documentId: doc.id, force }); toast.success("Constitution read — please check the clauses against the document"); }
    catch (err: any) { toast.error(err?.message || "The constitution could not be read"); }
  };

  const saveDraft = async () => {
    if (!summary || !draft || !draft.text.trim()) return;
    const clause: ConstitutionClause = {
      id: draft.id || crypto.randomUUID(), topic: draft.topic, ref: draft.ref.trim().slice(0, 40),
      text: draft.text.trim().slice(0, 800), edited: true,
    };
    const clauses = draft.id ? summary.clauses.map((c) => (c.id === draft.id ? clause : c)) : [...summary.clauses, clause];
    try { await m.saveClauses.mutateAsync({ summaryId: summary.id, clauses }); setDraft(null); toast.success("Clause saved"); }
    catch (err: any) { toast.error(err?.message || "Could not save the clause"); }
  };

  const remove = async (id: string) => {
    if (!summary) return;
    try { await m.saveClauses.mutateAsync({ summaryId: summary.id, clauses: summary.clauses.filter((c) => c.id !== id) }); }
    catch (err: any) { toast.error(err?.message || "Could not remove the clause"); }
  };

  return (
    <div className="rounded-lg border border-border" data-testid="constitution-summary">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <BookOpenCheck className="w-4 h-4 text-muted-foreground" />
        <span className="font-semibold text-[13px]">Constitution summary</span>
        {summary?.status === "ready" && (summary.confirmed_at
          ? <Badge variant="secondary" className="h-5 text-[10px]">Checked by an admin</Badge>
          : <Badge variant="outline" className="h-5 text-[10px] border-amber-500/60 text-amber-700 dark:text-amber-400">Check against the document</Badge>)}
        <div className="ml-auto flex items-center gap-1">
          {summary?.status === "ready" && !summary.confirmed_at && (
            <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={m.confirm.isPending}
              onClick={() => m.confirm.mutateAsync(summary.id).then(() => toast.success("Summary marked as checked")).catch((e) => toast.error(e?.message || "Could not save"))}>
              <Check className="w-3 h-3 mr-1" /> I have checked this
            </Button>
          )}
          {doc && summary && !reading && (
            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => read(true)} title="Read the document again. Clauses you corrected are kept.">
              <RefreshCw className="w-3 h-3 mr-1" /> Read again
            </Button>
          )}
        </div>
      </div>

      <div className="px-3 py-2.5 space-y-3">
        {!doc ? (
          <p className="text-[12px] text-muted-foreground">
            No constitution uploaded yet. Upload it into <span className="font-medium text-foreground">Constitution &amp; amendments</span> below
            and the clauses on the financial year end, suspension of members, committee meetings, the AGM and member voting are listed here.
          </p>
        ) : reading || summary?.status === "pending" ? (
          <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Reading "{doc.title}"… this can take a minute.
          </p>
        ) : !summary ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[12px] text-muted-foreground">"{doc.title}" has not been read yet.</p>
            <Button size="sm" className="h-7 text-[11px]" onClick={() => read(false)}>Read the constitution</Button>
          </div>
        ) : (
          <>
            <p className="text-[11px] text-muted-foreground">From "{doc.title}". Corrections you make here are kept.</p>
            {summary.status === "failed" && (
              <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-400">
                {summary.error || "The constitution could not be read."} You can add the clauses yourself below.
              </p>
            )}
            {CONSTITUTION_TOPICS.map(({ key, label }) => {
              const list = clausesForTopic(summary, key);
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold">{label}</span>
                    <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => setDraft({ id: null, topic: key, ref: "", text: "" })}>
                      <Plus className="w-3 h-3 mr-0.5" /> Add clause
                    </Button>
                  </div>
                  {key === "financial_year_end" && summary.financial_year_end_month && (
                    <p className="text-[12px]">
                      Your constitution says the financial year ends in <span className="font-medium">{monthName(summary.financial_year_end_month)}</span>.
                      {yearEndDiffers(summary.financial_year_end_month, clubMonth) && (
                        <span className="block text-amber-700 dark:text-amber-400">
                          The club's books are set to end in {monthName(clubMonth)}. Nothing has been changed — check with your Treasurer which is right.
                        </span>
                      )}
                    </p>
                  )}
                  {list.length === 0 && !(draft && !draft.id && draft.topic === key) && (
                    <p className="text-[11px] italic text-muted-foreground">No clause listed.</p>
                  )}
                  <ul className="space-y-1">
                    {list.map((c) => draft?.id === c.id ? null : (
                      <li key={c.id} className="flex items-start gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-[12px]">
                        <span className="min-w-0 flex-1">
                          {c.ref && <span className="font-medium">{c.ref} </span>}
                          <span className="text-muted-foreground">{c.text}</span>
                        </span>
                        <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0" title="Correct this clause" onClick={() => setDraft({ id: c.id, topic: c.topic, ref: c.ref, text: c.text })}>
                          <Pencil className="w-3 h-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0" title="Remove this clause" onClick={() => remove(c.id)}>
                          <Trash2 className="w-3 h-3 text-destructive" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {draft && draft.topic === key && (
                    <div className="space-y-1.5 rounded-md border border-border p-2">
                      <Input className="h-7 text-[12px]" placeholder="Clause number, e.g. 7.3" maxLength={40} value={draft.ref} onChange={(e) => setDraft({ ...draft, ref: e.target.value })} />
                      <Textarea className="text-[12px]" rows={3} maxLength={800} placeholder="Wording of the clause" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setDraft(null)}><X className="w-3 h-3 mr-1" /> Close</Button>
                        <Button size="sm" className="h-7 text-[11px]" disabled={!draft.text.trim() || m.saveClauses.isPending} onClick={saveDraft}>Save clause</Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
