import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Download, Loader2, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { rpcExt } from "@/lib/supabase-ext";
import {
  associationSeasonPlayerList,
  associationSeasonPlayersCsv,
  type AssociationSeasonPlayer,
} from "@/lib/leagues/league-status";

/**
 * Season player list, read from the clubs' teams. A player is active when his
 * club placed him in a team or reserves; players without a league number are
 * listed first so the league can issue one. Read-only.
 */
export function AssociationSeasonPlayersCard({ tenantId, season }: { tenantId: string; season: number }) {
  const [open, setOpen] = useState(false);
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["association-season-players", tenantId, season],
    enabled: open && !!tenantId && !!season,
    queryFn: async (): Promise<AssociationSeasonPlayer[]> => {
      const { data, error } = await rpcExt("association_season_players", { _tenant_id: tenantId, _season_year: season });
      if (error) throw error;
      return (data || []) as AssociationSeasonPlayer[];
    },
  });
  const { awaited, numbered } = associationSeasonPlayerList(rows);

  const download = () => {
    const blob = new Blob([associationSeasonPlayersCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `league-players-${season}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const list = (title: string, help: string, players: typeof awaited, awaiting: boolean) => (
    <div className="rounded-md border border-border">
      <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
        <div>
          <p className="text-xs font-semibold">{title}</p>
          <p className="text-[11px] text-muted-foreground">{help}</p>
        </div>
        <Badge variant="outline">{players.length}</Badge>
      </div>
      <ul className="max-h-72 divide-y divide-border overflow-y-auto">
        {players.map((p) => (
          <li key={p.member_id} className="grid grid-cols-[1fr_auto] gap-2 px-2.5 py-1 text-xs">
            <span className="min-w-0 truncate">
              {p.player_name} <span className="text-muted-foreground">· {p.club_name} · {p.teams.join(", ")}</span>
            </span>
            <span className={awaiting ? "shrink-0 text-amber-600" : "shrink-0 text-muted-foreground"}>
              {p.league_number || "Number awaited"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <Card className="mt-3 p-3">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-primary" /> League players {season}
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Read from the clubs' teams and reserves for {season}. A player may play before his league number is issued.
            </p>
            {rows.length > 0 && (
              <Button size="sm" variant="outline" className="h-7 shrink-0 gap-1 text-xs" onClick={download}>
                <Download className="h-3.5 w-3.5" /> Download list
              </Button>
            )}
          </div>
          {isLoading && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading the teams…</p>}
          {error && <p className="text-xs text-destructive">Could not read the player list. Please try again.</p>}
          {!isLoading && !error && rows.length === 0 && (
            <p className="text-xs text-muted-foreground">No players have been placed in teams for {season} yet.</p>
          )}
          {awaited.length > 0 && list("Number awaited", "In a team without a league number — issue a number.", awaited, true)}
          {numbered.length > 0 && list("Players with a league number", "By club, then name.", numbered, false)}
        </div>
      )}
    </Card>
  );
}
