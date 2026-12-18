import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Download, Loader2, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { rpcExt } from "@/lib/supabase-ext";
import {
  groupLeagueDifferences,
  leagueDifferencesCsv,
  type LeagueDifferenceRow,
} from "@/lib/leagues/league-status";

/**
 * Read-only check of who counts as a league player for a season.
 * A player is active when he is in a team or reserves; this list only shows
 * where the older records differ from the teams. It changes nothing.
 */
export function LeaguePlayerCheckCard({ clubId, associationId, seasons }: { clubId: string; associationId?: string; seasons: number[] }) {
  const [open, setOpen] = useState(false);
  const years = Array.from(new Set(seasons.filter(Boolean))).sort((a, b) => b - a);
  const [season, setSeason] = useState<number | null>(null);
  const year = season ?? years[0] ?? new Date().getFullYear();

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["club-league-differences", clubId, associationId ?? null, year],
    enabled: open,
    queryFn: async (): Promise<LeagueDifferenceRow[]> => {
      const { data, error } = await rpcExt("club_league_differences", {
        _club_id: clubId, _season: year, _association_id: associationId ?? null,
      });
      if (error) throw error;
      return (data || []) as LeagueDifferenceRow[];
    },
  });
  const groups = groupLeagueDifferences(rows);

  const download = () => {
    const blob = new Blob([leagueDifferencesCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `league-player-check-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="mt-3 p-3">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-primary" /> League player check
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <p className="text-xs text-muted-foreground">
            A member is an active league player when he is in a team or reserves for the season. This list shows where older records differ from your teams. Nothing is changed here.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {years.map((y) => (
              <Button key={y} size="sm" variant={y === year ? "default" : "outline"} className="h-7 text-xs" onClick={() => setSeason(y)}>
                {y}
              </Button>
            ))}
            {rows.length > 0 && (
              <Button size="sm" variant="outline" className="ml-auto h-7 gap-1 text-xs" onClick={download}>
                <Download className="h-3.5 w-3.5" /> Download list
              </Button>
            )}
          </div>
          {isLoading && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking…</p>}
          {error && <p className="text-xs text-destructive">Could not read the list. Please try again.</p>}
          {!isLoading && !error && groups.length === 0 && (
            <p className="text-xs text-muted-foreground">No differences for {year}: every league player is in a team and has a league number.</p>
          )}
          {groups.map((g) => (
            <div key={g.issue} className="rounded-md border border-border">
              <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
                <div>
                  <p className="text-xs font-semibold">{g.title}</p>
                  <p className="text-[11px] text-muted-foreground">{g.help}</p>
                </div>
                <Badge variant="outline">{g.rows.length}</Badge>
              </div>
              <ul className="max-h-56 divide-y divide-border overflow-y-auto">
                {g.rows.map((r) => (
                  <li key={`${g.issue}-${r.club_member_id}`} className="flex items-center justify-between gap-2 px-2.5 py-1 text-xs">
                    <span className="min-w-0 truncate">
                      {r.member_name || "Unnamed"}{r.member_number ? ` · #${r.member_number}` : ""}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{r.teams || ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
