import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { JuniorRankingsView } from "./JuniorRankingsView";
import type { SquadRow } from "@/lib/juniors/squads";

/** Uses the same server-scoped junior roster as Members, without loading contacts. */
export function JuniorDistrictRankings({ orgId }: { orgId: string }) {
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["junior-squads", null, orgId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("junior_squads_for", {
        _club_id: null, _org_id: orgId,
      });
      if (error) throw error;
      return (data || []) as SquadRow[];
    },
  });
  if (isLoading) return <p className="text-xs text-muted-foreground">Loading juniors…</p>;
  if (error) return <p className="text-xs text-destructive">Could not load this district's juniors.</p>;
  return <JuniorRankingsView key={orgId} orgId={orgId} rows={rows} />;
}