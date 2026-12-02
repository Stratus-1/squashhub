import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { fromExt } from "@/lib/supabase-ext";

interface Row {
  id: string; name: string; startPosition: number; startRating: number; games: number; won: number;
  change: number; proposedRating: number; proposedRank: number; currentRating: number | null; onLadderNow: boolean;
}
interface MatchLine { date: string; event: string; nameA?: string; nameB?: string; score: string; changeA: number; changeB: number }
interface Proposal {
  id: string; title: string; model_version: string; status: "pending" | "approved" | "rejected";
  created_at: string; decided_at: string | null; applied_count: number | null;
  payload: { start_label?: string; rows: Row[]; matches: MatchLine[]; counted: number; notes?: Record<string, number>; skipped?: Record<string, number> };
}

const signed = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const tone = (n: number) => (n > 0 ? "text-emerald-600 dark:text-emerald-400" : n < 0 ? "text-destructive" : "text-muted-foreground");

/** Proposed ratings waiting for a club admin's decision. Approve / reject go through the server, which re-checks admin rights. */
export function RatingProposalCard({ clubId, pendingOnly = false }: { clubId: string; pendingOnly?: boolean }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const { data: proposal } = useQuery({
    queryKey: ["club-rating-proposal", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await fromExt("club_rating_proposals")
        .select("id, title, model_version, status, created_at, decided_at, applied_count, payload")
        .eq("club_id", clubId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return (data as Proposal | null) ?? null;
    },
  });
  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      const { data, error } = await (supabase.rpc as any)("club_rating_proposal_decide", { _proposal: proposal!.id, _approve: approve });
      if (error) throw error;
      return data as { status: string; applied: number };
    },
    onSuccess: (res) => {
      toast.success(res.status === "approved" ? `Ratings approved — ${res.applied} players updated` : "Proposal rejected — no ratings changed");
      qc.invalidateQueries({ queryKey: ["club-rating-proposal", clubId] });
      qc.invalidateQueries({ queryKey: ["club-ratings"] });
      qc.invalidateQueries({ queryKey: ["club-member-ratings"] });
    },
    onError: (e: any) => toast.error(e?.message || "Could not save the decision"),
  });

  const rows = useMemo(() => [...(proposal?.payload.rows ?? [])].sort((a, b) => a.proposedRank - b.proposedRank), [proposal]);
  // On the Ratings tab only a proposal still waiting for a decision is shown; decided ones stay under Seed & activate.
  if (!proposal || (pendingOnly && proposal.status !== "pending")) return null;
  const applies = rows.filter((r) => r.onLadderNow);
  const played = rows.filter((r) => r.games > 0);
  const shown = showAll ? rows : played;
  const pending = proposal.status === "pending";

  return (
    <Card className="p-4 space-y-3" data-testid="rating-proposal">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Proposed ratings</h3>
        <Badge variant="outline" className={pending ? "border-amber-500/60 text-amber-600 dark:text-amber-400" : ""}>
          {pending ? "Waiting for approval" : proposal.status === "approved" ? "Approved" : "Rejected"}
        </Badge>
        <Badge variant="outline">Draft formula · {proposal.model_version}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        {proposal.title}. Everyone starts from {proposal.payload.start_label || "the saved ladder"} (top 1000, bottom 600), then each of the{" "}
        {proposal.payload.counted} counted games moves the two players by the draft formula.
        {pending ? " Nothing changes until an admin approves." : ""}
      </p>
      <p className="text-xs" data-testid="rating-proposal-summary">
        {rows.length} players on the starting ladder · {played.length} played a counted game · {applies.length} are on the ladder today and would be updated.
      </p>
      {!pending && (
        <p className="text-xs text-muted-foreground">
          {proposal.status === "approved" ? `Approved — ${proposal.applied_count ?? 0} players updated` : "Rejected — no ratings changed"}
          {proposal.decided_at ? ` on ${new Date(proposal.decided_at).toLocaleDateString("en-ZA")}` : ""}.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show only players with games" : `Show all ${rows.length} players`}</Button>
        <Button size="sm" variant="outline" onClick={() => setShowGames((v) => !v)}>{showGames ? "Hide games" : `Show the ${proposal.payload.matches.length} games`}</Button>
      </div>
      <div className="max-h-96 overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">New #</TableHead><TableHead>Player</TableHead><TableHead className="text-right">Ladder #</TableHead>
              <TableHead className="text-right">Start</TableHead><TableHead className="text-right">Won / played</TableHead>
              <TableHead className="text-right">Change</TableHead><TableHead className="text-right">Proposed</TableHead><TableHead className="text-right">Now</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-xs">{r.proposedRank}</TableCell>
                <TableCell className="text-xs">{r.name}{!r.onLadderNow && <span className="ml-1 text-muted-foreground">(not on ladder now — not updated)</span>}</TableCell>
                <TableCell className="text-xs text-right">{r.startPosition}</TableCell>
                <TableCell className="text-xs text-right">{r.startRating}</TableCell>
                <TableCell className="text-xs text-right">{r.won} / {r.games}</TableCell>
                <TableCell className={`text-xs text-right font-medium ${tone(r.change)}`}>{signed(r.change)}</TableCell>
                <TableCell className="text-xs text-right font-semibold">{r.proposedRating}</TableCell>
                <TableCell className="text-xs text-right text-muted-foreground">{r.currentRating ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {showGames && (
        <div className="max-h-80 overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Date</TableHead><TableHead>Event</TableHead><TableHead>Players</TableHead><TableHead>Games</TableHead><TableHead className="text-right">Change</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {proposal.payload.matches.map((m, i) => (
                <TableRow key={i}>
                  <TableCell className="text-xs whitespace-nowrap">{m.date}</TableCell>
                  <TableCell className="text-xs">{m.event}</TableCell>
                  <TableCell className="text-xs">{m.nameA} v {m.nameB}</TableCell>
                  <TableCell className="text-xs">{m.score}</TableCell>
                  <TableCell className="text-xs text-right whitespace-nowrap">
                    <span className={tone(m.changeA)}>{signed(m.changeA)}</span> / <span className={tone(m.changeB)}>{signed(m.changeB)}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {pending && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => setConfirm("reject")}>Reject</Button>
          <Button size="sm" disabled={decide.isPending} onClick={() => setConfirm("approve")}>Approve ratings</Button>
        </div>
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "approve" ? "Approve these ratings?" : "Reject this proposal?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "approve"
                ? `${applies.length} players on the ladder today get the proposed rating, replacing their current rating. Ladder positions do not change. Each change is recorded in the rating history.`
                : "No ratings change. The proposal is kept for the record and cannot be approved afterwards."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const approve = confirm === "approve"; setConfirm(null); decide.mutate(approve); }}>
              {confirm === "approve" ? "Approve ratings" : "Reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
