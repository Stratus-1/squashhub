import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Loader2, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { isProvisional } from "@/lib/ladder/active-ladder";
import { filterRatingRows, ratingListSummary, sortRatingRows, type RatingListRow } from "@/lib/ladder/rating-list";
import { RatingScopeHint } from "@/components/RatingScopeHint";

/**
 * Admin rating list for the club (no pagination: clubs rank a few hundred members at most).
 * Reads club_member_ratings; club members may read them under RLS. Display only.
 */
export function RatingListCard({ clubId }: { clubId: string }) {
  const { data: config } = useLadderConfig(clubId);
  const ratingOn = !!config?.rating_enabled;
  const threshold = config?.rating_provisional_results ?? 3;
  const { data: mixed = true } = useQuery({
    queryKey: ["club-mixed-ladder", clubId],
    queryFn: async () => {
      const { data } = await supabase.from("clubs").select("mixed_ladder_enabled").eq("id", clubId).maybeSingle();
      return !!(data as any)?.mixed_ladder_enabled;
    },
  });
  const [group, setGroup] = useState<"Men" | "Ladies">("Men");
  const [search, setSearch] = useState("");
  const [provisionalFilter, setProvisionalFilter] = useState<"all" | "provisional" | "established">("all");

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["club-rating-list", clubId, !!ratingOn, config?.rating_seeded_final !== false],
    enabled: ratingOn,
    queryFn: async (): Promise<RatingListRow[]> => {
      const [ratingsRes, membersRes] = await Promise.all([
        (supabase as any)
          .from("club_member_ratings")
          .select("club_member_id, rating, rating_exact, rated_results, seeded_from_ladder, updated_at")
          .eq("club_id", clubId),
        (supabase as any)
          .from("club_members")
          .select("id, name, ladder_position, role, status, gender")
          .eq("club_id", clubId),
      ]);
      if (ratingsRes.error) throw ratingsRes.error;
      if (membersRes.error) throw membersRes.error;

      const byMember = new Map<string, any>();
      for (const m of membersRes.data || []) byMember.set(m.id, m);

      return (ratingsRes.data || [])
        .map((r: any): RatingListRow | null => {
          const member = byMember.get(r.club_member_id);
          if (!member) return null;
          if (member.role === "visitor" || member.status === "resigned") return null;
          return {
            clubMemberId: r.club_member_id,
            name: member.name,
            rating: Number(r.rating_exact ?? r.rating),
            ratedResults: Number(r.rated_results ?? 0),
            seededFromLadder: !!r.seeded_from_ladder && config?.rating_seeded_final !== false,
            ladderPosition: member.ladder_position ?? null,
            updatedAt: r.updated_at ?? null,
            gender: member.gender ?? null,
          };
        })
        .filter((r): r is RatingListRow => !!r);
    },
  });

  const visible = useMemo(
    () => sortRatingRows(filterRatingRows(mixed ? rows : rows.filter((r: any) => r.gender === group), { search, provisionalFilter, threshold })),
    [rows, search, provisionalFilter, threshold, mixed, group],
  );

  const summary = useMemo(() => ratingListSummary(rows, threshold), [rows, threshold]);

  if (!ratingOn) return null;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <Star className="w-4 h-4 text-primary" /> Ratings ({rows.length})
            <RatingScopeHint />
          </h3>
          <p className="text-[11px] text-muted-foreground">
            SquashHub ratings for this club only — not national ratings. Highest rating first; a question mark means the
            rating is provisional until {threshold} {threshold === 1 ? "result" : "results"}.
          </p>
        </div>
      </div>

      {!mixed && (
        <div className="flex gap-2">
          {(["Men", "Ladies"] as const).map((g) => (
            <button key={g} type="button" onClick={() => setGroup(g)}
              className={`rounded-md border px-3 py-1 text-xs font-medium ${group === g ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>
              {g} ({rows.filter((r: any) => r.gender === g).length})
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="h-9 max-w-xs text-xs"
          placeholder="Search player…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Show</span>
          {([
            ["all", "All"],
            ["provisional", "Provisional"],
            ["established", "Rated"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setProvisionalFilter(value)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                provisionalFilter === value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </label>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading ratings…
        </div>
      ) : visible.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {rows.length === 0
            ? "No ratings yet. Press “Set starting ratings from current ladder” to give everyone a starting number."
            : search
              ? "No player matches that search."
              : "No players are in that group yet."}
        </p>
      ) : (
        <div className="divide-y border-t text-xs">
          {visible.map((r, i) => {
            const provisional = isProvisional(r.ratedResults, threshold, r.seededFromLadder);
            return (
              <div key={r.clubMemberId} className="flex items-center gap-2 py-1.5">
                <span className="w-7 shrink-0 text-center text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="flex-1 min-w-0 truncate font-medium">{r.name}</span>
                {r.ladderPosition != null && (
                  <span className="hidden sm:inline text-[10px] text-muted-foreground tabular-nums">#{r.ladderPosition}</span>
                )}
                <span className="w-16 text-right tabular-nums font-semibold text-primary">
                  {Math.round(r.rating)}
                  {provisional ? "?" : ""}
                </span>
                <span className="w-16 text-right text-[10px] text-muted-foreground tabular-nums">
                  {r.ratedResults} {r.ratedResults === 1 ? "game" : "games"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
