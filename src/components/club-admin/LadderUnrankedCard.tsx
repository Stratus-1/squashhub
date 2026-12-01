import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { UserPlus } from "lucide-react";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { useAddUnrankedToLadder, useLadderActivity } from "@/hooks/use-ladder-activity";
import { hasStats, isOffAdminLadder, isReadyToJoin } from "@/lib/ladder/active-ladder";

/** Admin list of members not on the ladder, with Add to ladder (bottom or chosen position). */
export function LadderUnrankedCard({ clubId }: { clubId: string }) {
  const { data: config } = useLadderConfig(clubId);
  const on = !!config?.active_only;
  const { data: activity } = useLadderActivity(clubId, on);
  const add = useAddUnrankedToLadder(clubId);
  const [positions, setPositions] = useState<Record<string, string>>({});

  const { data: members = [], refetch } = useQuery({
    queryKey: ["ladder-unranked", clubId],
    // Also needed when "Only active players" is off: an admin Unrank must stay reversible here.
    enabled: !!config,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_members")
        .select("id, name, role, status, ladder_position, ladder_admin_status")
        .eq("club_id", clubId)
        .neq("role", "visitor")
        .neq("status", "resigned")
        .order("name");
      if (error) throw error;
      return data || [];
    },
  });

  const rows = useMemo(() => {
    if (!config) return [];
    return members
      .filter((m: any) => isOffAdminLadder(on, m.ladder_position, m.ladder_admin_status, activity?.get(m.id)?.results ?? 0))
      .map((m) => {
        const a = activity?.get(m.id);
        return { ...m, results: a?.results ?? 0, active: hasStats(a), ready: isReadyToJoin(a, config.unranked_entry_mode, config.unranked_entry_results) };
      })
      .sort((x, y) => Number(y.ready) - Number(x.ready) || Number(y.active) - Number(x.active) || x.name.localeCompare(y.name));
  }, [members, activity, config, on]);

  if (!on && rows.length === 0) return null;

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="font-semibold text-sm">Unranked players ({rows.length})</h3>
      </div>
      {rows.length === 0 && <p className="text-xs text-muted-foreground">Everyone is on the ladder.</p>}
      <div className="space-y-1.5 max-h-96 overflow-y-auto">
        {rows.map((m) => (
          <div key={m.id} className="flex items-center gap-2 rounded border px-2.5 py-1.5">
            <span className="flex-1 min-w-0 truncate text-xs font-medium">{m.name}</span>
            {(m as any).ladder_admin_status === "unranked" && <Badge variant="outline" className="text-[10px]">Unranked by admin</Badge>}
            {m.ready && <Badge className="text-[10px]">Ready to join</Badge>}
            <span className="text-[10px] text-muted-foreground w-16 text-right">{m.results} result{m.results === 1 ? "" : "s"}</span>
            <span className="text-[11px] text-muted-foreground">0 points</span>
            <Input aria-label={`Position for ${m.name}`} placeholder="Bottom" inputMode="numeric" className="h-8 w-20 text-xs"
              value={positions[m.id] ?? ""} onChange={(e) => setPositions((p) => ({ ...p, [m.id]: e.target.value.replace(/\D/g, "") }))} />
            <Button size="sm" variant="outline" className="h-8" disabled={add.isPending}
              onClick={() => add.mutate({ memberId: m.id, position: positions[m.id] ? Number(positions[m.id]) : null }, { onSuccess: () => refetch() })}>
              <UserPlus className="w-3.5 h-3.5 mr-1" /> Rank player
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
