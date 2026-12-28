import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatPairHints, MAX_HINT_PARTS, MAX_PAIR_HINTS, parsePairHints, planHintRound, type SwissRoundHints } from "@/lib/tournaments/swiss-round-hints";

type Kind = "standard" | "pairs" | "groups";
interface RowDraft { kind: Kind; text: string; parts: number }
const toRows = (hints: SwissRoundHints, rounds: number): RowDraft[] => Array.from({ length: rounds }, (_, i) => {
  const h = hints[i + 1];
  return h?.kind === "pairs" ? { kind: "pairs", text: formatPairHints(h.pairs), parts: 2 } : h?.kind === "groups" ? { kind: "groups", text: "", parts: h.parts } : { kind: "standard", text: "", parts: 2 };
});

/**
 * Organiser-only round hints (preview). The standard proposal stays until a hint is given for a round;
 * every valid hint is shown in the preview at once and kept only when Save hints is pressed. No games are created.
 */
export function SwissRoundHintsPanel({ players, rounds, saved, onDraft, onSave }: { players: number; rounds: number; saved: SwissRoundHints; onDraft: (hints: SwissRoundHints) => void; onSave: (hints: SwissRoundHints) => Promise<void> }) {
  const savedKey = JSON.stringify(saved);
  const [rows, setRows] = useState<RowDraft[]>(() => toRows(saved, rounds));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRows(toRows(saved, rounds)); }, [savedKey, rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const { hints, textIssues } = useMemo(() => {
    const hints: SwissRoundHints = {}, textIssues: Record<number, string[]> = {};
    rows.forEach((r, i) => {
      if (r.kind === "groups") hints[i + 1] = { kind: "groups", parts: r.parts };
      else if (r.kind === "pairs") { const p = parsePairHints(r.text); textIssues[i + 1] = p.issues; hints[i + 1] = { kind: "pairs", pairs: p.pairs }; }
    });
    return { hints, textIssues };
  }, [rows]);
  const plans = rows.map((_, i) => planHintRound(players, i + 1, hints, rounds));
  const issuesFor = (i: number) => [...(textIssues[i + 1] ?? []), ...(plans[i]?.issues ?? [])];
  const anyIssue = rows.some((_, i) => issuesFor(i).length > 0);
  const hintsKey = JSON.stringify(hints);
  const dirty = hintsKey !== savedKey;
  useEffect(() => { onDraft(hints); }, [hintsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, patch: Partial<RowDraft>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <details className="rounded-md border border-primary/50 bg-primary/5 p-3 text-xs" data-testid="swiss-round-hints">
      <summary className="cursor-pointer text-sm font-semibold">Round hints (organiser){Object.keys(saved).length > 0 && <Badge variant="outline" className="ml-2 text-[10px]">{Object.keys(saved).length} saved</Badge>}{dirty && <Badge variant="outline" className="ml-2 text-[10px]">Not saved</Badge>}</summary>
      <div className="mt-2 space-y-3">
        <p className="text-muted-foreground">The rounds below are the standard proposal. Give a round a hint to change it: up to {MAX_PAIR_HINTS} example pairings by position (1 v 11, 12 v 22), or divide the field into parts that play among themselves. Positions are the standings going into the round; Round 1 uses the seeding. The number of rounds stays {rounds}.</p>
        {rows.map((r, i) => {
          const issues = issuesFor(i), plan = plans[i];
          return (
            <div key={i} className="space-y-1 rounded border border-border bg-background p-2" data-testid={`round-hint-${i + 1}`}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="font-semibold" htmlFor={`round-hint-kind-${i + 1}`}>Round {i + 1}</label>
                <select id={`round-hint-kind-${i + 1}`} className="h-8 rounded border border-input bg-background px-2" value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Kind })}>
                  <option value="standard">Standard proposal</option>
                  <option value="pairs">Example pairings</option>
                  <option value="groups">Divide into parts</option>
                </select>
                {r.kind === "pairs" && <Input aria-label={`Round ${i + 1} example pairings`} className="h-8 w-56 max-w-full text-xs" placeholder="1 v 11, 12 v 22" value={r.text} onChange={(e) => set(i, { text: e.target.value })} />}
                {r.kind === "groups" && <select aria-label={`Round ${i + 1} number of parts`} className="h-8 rounded border border-input bg-background px-2" value={r.parts} onChange={(e) => set(i, { parts: Number(e.target.value) })}>
                  {Array.from({ length: MAX_HINT_PARTS - 1 }, (_, k) => k + 2).map((k) => <option key={k} value={k}>{k} parts</option>)}
                </select>}
              </div>
              {issues.map((t) => <p key={t} role="alert" className="text-destructive">{t}</p>)}
              {!issues.length && plan && <>
                {plan.notes.map((t) => <p key={t} className="text-muted-foreground">{t}</p>)}
                <p data-testid={`round-hint-result-${i + 1}`}><span className="font-medium">Whole round:</span> {plan.pairs.map(([a, b]) => `${a} v ${b}`).join(" · ")}{plan.byes.length ? ` · sitting out: ${plan.byes.join(", ")}` : ""}</p>
              </>}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy || anyIssue || !dirty} onClick={async () => { setBusy(true); try { await onSave(hints); } finally { setBusy(false); } }}>{busy ? "Saving…" : "Save hints"}</Button>
          <Button size="sm" variant="outline" disabled={busy || !dirty} onClick={() => setRows(toRows(saved, rounds))}>Undo changes</Button>
          <span className="text-muted-foreground">No games are created here. Generate draw follows a saved hint for the round it is drawing, as long as the hint still fits the field.</span>
        </div>
      </div>
    </details>
  );
}
