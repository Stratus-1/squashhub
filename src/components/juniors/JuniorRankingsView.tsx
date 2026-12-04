import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { genderLabel, type SquadRow } from "@/lib/juniors/squads";
import { buildJuniorRankings, type JuniorRating } from "@/lib/juniors/rankings";

const db = supabase as any;

/** Junior body rankings: each Boys/Girls age group ranked by the saved SportyHQ rating. Read-only; changes nothing. */
export function JuniorRankingsView({ orgId, rows }: { orgId: string; rows: SquadRow[] }) {
  const [showUnrated, setShowUnrated] = useState(false);
  const { data: ratings = [], isLoading, error } = useQuery({
    queryKey: ["junior-ratings", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("junior_ratings_for", { _org_id: orgId });
      if (error) throw error;
      return (data || []) as JuniorRating[];
    },
  });
  const { groups, unplaced } = useMemo(() => buildJuniorRankings(rows, ratings), [rows, ratings]);
  const rated = groups.reduce((n, g) => n + g.ranked.length, 0);
  const unrated = groups.reduce((n, g) => n + g.unrated.length, 0);

  if (isLoading) return <p className="text-xs text-muted-foreground">Loading…</p>;
  if (error) return <p className="text-xs text-destructive">Could not load the ratings.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground flex-1 min-w-[14rem]">
          Ranked inside each age group by SportyHQ rating. {rated} juniors ranked, {unrated} without a SportyHQ rating yet
          {unplaced.length > 0 ? `, ${unplaced.length} without an age group or boy/girl set` : ""}.
        </p>
        {(unrated > 0 || unplaced.length > 0) && (
          <Button size="sm" variant="outline" onClick={() => setShowUnrated(v => !v)}>
            {showUnrated ? "Hide unranked" : "Show unranked"}
          </Button>
        )}
      </div>
      {groups.length === 0 && unplaced.length === 0 && <p className="text-xs text-muted-foreground">No juniors yet.</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {groups.filter(g => g.ranked.length > 0 || showUnrated).map(g => (
          <div key={`${g.gender}:${g.age}`} className="rounded-md border">
            <div className="px-3 py-1.5 border-b bg-muted/40 text-sm font-semibold flex justify-between">
              <span>{genderLabel(g.gender)} {g.age}</span>
              <span className="text-xs font-normal text-muted-foreground">{g.ranked.length} ranked</span>
            </div>
            <div className="divide-y">
              {g.ranked.map(r => (
                <div key={r.row.member_id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <span className="w-6 text-right tabular-nums text-muted-foreground">{r.position}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-medium block truncate">{r.row.name ?? "—"}</span>
                    <span className="text-xs text-muted-foreground block truncate">{r.row.club_name ?? ""}</span>
                  </span>
                  <span className="tabular-nums font-medium">{r.rating.toFixed(2)}</span>
                </div>
              ))}
              {g.ranked.length === 0 && <p className="px-3 py-1.5 text-xs text-muted-foreground">Nobody ranked yet.</p>}
              {showUnrated && g.unrated.map(r => (
                <div key={r.member_id} className="flex items-center gap-2 px-3 py-1.5 text-sm opacity-60">
                  <span className="w-6 text-right text-muted-foreground">–</span>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{r.name ?? "—"}</span>
                    <span className="text-xs text-muted-foreground block truncate">{r.club_name ?? ""}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">No rating</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {showUnrated && unplaced.length > 0 && (
        <div className="rounded-md border">
          <div className="px-3 py-1.5 border-b bg-muted/40 text-sm font-semibold">Age group or boy/girl not set</div>
          <div className="divide-y">
            {unplaced.map(r => (
              <div key={r.member_id} className="flex gap-2 px-3 py-1.5 text-sm">
                <span className="flex-1 truncate">{r.name ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{r.club_name ?? ""}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
