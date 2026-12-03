import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useClubMembers } from "@/hooks/use-club";
import { useClubRatings } from "@/hooks/use-ladder-activity";
import { useClubBetaFeature } from "@/hooks/use-club-beta-feature";
import { seedPreview, STANDARD_RATING_SEED, type SeedRow } from "@/lib/ratings/seed-preview";
import { LIVE_SHARED_RATING_APPROVED, SHARED_RATING_FEATURE } from "@/lib/ratings/provisional-engine";

const isLady = (g?: string | null) => ["female", "ladies", "f"].includes((g || "").toLowerCase());

/**
 * Preview of the starting ratings the current ladder order would give, and the explicit
 * "Seed & Activate Ratings" step. Shared-identity activation has its own approval gate.
 */
export function RatingSeedPreviewCard({ clubId }: { clubId: string }) {
  const { data: members = [] } = useClubMembers(clubId);
  const { data: ratings } = useClubRatings(clubId);
  const { data: pilotOn = false } = useClubBetaFeature(clubId, SHARED_RATING_FEATURE);
  const { data: mixed = false } = useQuery({
    queryKey: ["club-ladder-mixed", clubId],
    enabled: !!clubId,
    queryFn: async () => {
      const { data, error } = await supabase.from("clubs").select("mixed_ladder_enabled").eq("id", clubId).maybeSingle();
      if (error) throw error;
      return !!(data as any)?.mixed_ladder_enabled;
    },
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { top, bottom } = STANDARD_RATING_SEED;
  const canActivate = LIVE_SHARED_RATING_APPROVED && pilotOn;

  const groups = useMemo(() => {
    const ranked = (members as any[])
      .filter((m) => m.ladder_position != null && (m.status || "active") === "active" && m.role !== "visitor")
      .sort((x, y) => x.ladder_position - y.ladder_position);
    const rows = (list: any[]): SeedRow[] =>
      seedPreview(
        list.map((m) => {
          const r = ratings?.get(m.id);
          // A rating already earned from results is kept; only untouched starting ratings are replaced.
          return { id: m.id, name: m.name || m.profiles?.name || "Member", establishedRating: r && r.rated_results > 0 ? r.rating : null };
        }),
        top,
        bottom,
      );
    if (mixed) return [{ title: "Club ladder", rows: rows(ranked) }];
    return [
      { title: "Men's ladder", rows: rows(ranked.filter((m) => !isLady(m.gender))) },
      { title: "Ladies' ladder", rows: rows(ranked.filter((m) => isLady(m.gender))) },
    ].filter((g) => g.rows.length > 0);
  }, [members, ratings, mixed, top, bottom]);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const kept = groups.reduce((n, g) => n + g.rows.filter((r) => r.keepsExisting).length, 0);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Seed &amp; activate ratings</h3>
        <Badge variant="outline">{canActivate ? "Ready" : "Shared activation locked"}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        All clubs use the same starting scale: {top} at the top and {bottom} at the bottom, evenly spaced by ranked ladder position. Arrange the ladder first (Ladder tab), then check the starting ratings below.
        After seeding, each kind of game follows the rule chosen in Ladder &amp; Rating Settings: the rating moves the ladder, or the winner takes the position and his rating follows. This is a preview — nothing is saved.
      </p>
      <p className="text-xs text-muted-foreground" data-testid="seed-summary">
        {total} ranked players{kept > 0 ? ` · ${kept} keep a rating already earned from results` : ""}.
      </p>
      {groups.map((g) => (
        <div key={g.title} className="space-y-1">
          <p className="text-xs font-semibold">{g.title} ({g.rows.length})</p>
          <div className="max-h-72 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow><TableHead className="w-12">#</TableHead><TableHead>Player</TableHead><TableHead className="text-right">Starting rating</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {g.rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs">{r.position}</TableCell>
                    <TableCell className="text-xs">{r.name}</TableCell>
                    <TableCell className="text-xs text-right">
                      {r.startRating}
                      {r.keepsExisting && <span className="ml-1 text-muted-foreground">(kept)</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!canActivate && <p className="text-[11px] text-muted-foreground">The score-based formula is approved. Shared ratings across clubs and reseeding require separate activation approval.</p>}
        <Button size="sm" disabled={!canActivate || total === 0} onClick={() => setConfirmOpen(true)}>Seed &amp; Activate Ratings</Button>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Seed &amp; activate ratings?</AlertDialogTitle>
            <AlertDialogDescription>
              {total} players get the starting ratings shown{kept > 0 ? ` (${kept} keep their earned rating)` : ""}. From then on each kind of game
              follows the rule chosen in Ladder &amp; Rating Settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {/* Live activation is deliberately not wired: it ships with the approved model. */}
            <AlertDialogAction disabled>Seed &amp; Activate Ratings</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
