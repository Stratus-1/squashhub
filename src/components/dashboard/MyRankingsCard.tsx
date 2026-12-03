import { useMemberContext } from "@/contexts/MemberContext";
import { useState } from "react";
import { ChevronRight, Loader2, Minus, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useMemberRankings, useNearbyRankings } from "@/hooks/use-member-rankings";
import { useSportyhqAutoLink } from "@/hooks/use-sportyhq-autolink";
import { useRankingMovement, rankDelta } from "@/hooks/use-ranking-movement";
import { useProvisionalSettings, useClubRankedMatchCounts } from "@/hooks/use-provisional-ranking";
import { useCapabilities } from "@/hooks/use-club-capabilities";
import { useIsClubAdmin } from "@/hooks/use-club";
import { ProvisionalBadge } from "@/components/rankings/ProvisionalBadge";
import { useLadderConfig } from "@/hooks/use-ladder-config";
import { useClubRatings } from "@/hooks/use-ladder-activity";
import { clubRatingLabel } from "@/lib/ladder/club-rating-label";
import {
  DEFAULT_PROVISIONAL,
  RANKING_SCOPE_LABELS,
  RANKING_SCOPE_SHORT_LABELS,
  RankingScope,
} from "@/lib/rankings/provisional";

/** Rating = the numeric points value behind a ranking position. */
function formatRating(points: number) {
  return points >= 100
    ? Math.round(points).toLocaleString()
    : points.toFixed(2);
}


interface Props {
  clubId: string | null;
  memberId: string | null;
}

function Movement({ delta }: { delta: number | null }) {
  if (delta == null) return null;
  const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-[11px] font-semibold",
        delta > 0 ? "text-win" : delta < 0 ? "text-loss" : "text-muted-foreground",
      )}
      title="Movement since the last ranking snapshot"
    >
      <Icon className="w-3.5 h-3.5" />
      {delta > 0 ? `+${delta}` : delta}
    </span>
  );
}

/**
 * MY RANKINGS — where the member stands right now on each ranking system
 * SquashHub already runs (club, regional, national). Performance history
 * lives in MyStatsCard.
 */
export function MyRankingsCard({ clubId, memberId }: Props) {
  const { data: rankings, isLoading, refetch } = useMemberRankings(clubId, memberId);
  const [detail, setDetail] = useState<RankingScope | null>(null);

  useSportyhqAutoLink(
    memberId,
    !!(rankings?.association || rankings?.national),
    !isLoading && !!rankings,
    refetch,
  );


  const movement = useRankingMovement(clubId, !!rankings?.club);
  const prev = memberId ? movement.data?.byMember.get(memberId) : undefined;

  const { data: provisional } = useProvisionalSettings("club", clubId);
  const { data: matchCounts } = useClubRankedMatchCounts(clubId);
  const clubSettings = provisional ?? DEFAULT_PROVISIONAL;
  const myMatches = memberId ? (matchCounts?.get(memberId) ?? 0) : 0;

  // Where the club runs the SquashHub club rating, a seeded player is no longer "provisional".
  const { data: ladderConfig } = useLadderConfig(clubId);
  const ratingOn = !!ladderConfig?.rating_enabled;
  const { data: clubRatings } = useClubRatings(clubId, ratingOn);
  const ratingLabel = clubRatingLabel(ratingOn, memberId ? clubRatings?.get(memberId) : undefined, ladderConfig?.rating_provisional_results ?? 3);

  // Club admins can hide the club ladder from members (Club Admin → Features)
  // while they set it up; admins themselves always see the club ranking row.
  const { enabled: caps, hasRows: hasCapRows } = useCapabilities(clubId ?? undefined);
  const isClubAdmin = useIsClubAdmin();
  const { isViewingAs: ladderViewingAs } = useMemberContext();
  const ladderOn = !hasCapRows || caps.has("ladder") || (isClubAdmin && !ladderViewingAs);

  const scopes: RankingScope[] = ladderOn
    ? ["club", "association", "national"]
    : ["association", "national"];
  const active = detail ? rankings?.[detail] : null;
  const nearby = useNearbyRankings(active?.snapshotId, active?.rank, !!detail);

  if (!isLoading && rankings && Object.keys(rankings).length === 0) return null;

  return (
    <Card className="p-3 rounded-2xl">
      <div className="flex items-center gap-2 mb-2">
        <Trophy className="w-4 h-4 text-primary" />
        <h2 className="text-xs font-heading uppercase tracking-[0.18em] text-foreground">
          My Rankings
        </h2>
      </div>

      {isLoading ? (
        <div className="py-6 grid place-items-center">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="divide-y divide-border">
          {scopes.map((scope) => {
            const r = rankings?.[scope];
            const delta =
              scope === "club"
                ? r
                  ? rankDelta(r.rank, prev?.previousRank)
                  : null
                : r && r.previousRank != null
                  ? r.previousRank - r.rank
                  : null;
            const tappable = !!r && (scope === "club" || !!r.snapshotId);
            return (
              <button
                key={scope}
                type="button"
                disabled={!tappable}
                onClick={() => tappable && setDetail(scope)}
                className="w-full flex items-center justify-between gap-3 py-2 text-left disabled:cursor-default"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span
                    className="w-24 shrink-0 text-[11px] font-semibold text-foreground truncate"
                    title={r?.label || RANKING_SCOPE_SHORT_LABELS[scope]}
                  >
                    {scope === "association" && r?.label
                      ? r.label
                      : RANKING_SCOPE_SHORT_LABELS[scope]}
                  </span>
                  <span className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {r ? (
                    <span className="flex items-baseline gap-3 shrink-0">
                      <span className="leading-tight">
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground mr-1">
                          Rank
                        </span>
                        <span className="text-base font-heading font-bold tabular-nums text-foreground">
                          #{r.rank}
                        </span>
                      </span>
                      <span className="leading-tight whitespace-nowrap">
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground mr-1">
                          Rating
                        </span>
                        <span className="text-[13px] font-semibold tabular-nums text-foreground/80">
                          {r.points != null ? formatRating(r.points) : "—"}
                        </span>
                      </span>
                    </span>
                  ) : (
                    <span className="text-[12px] text-muted-foreground">Not ranked yet</span>
                  )}

                  {scope === "club" && r && ratingLabel === "established" && (
                    <span className="text-[10px] text-primary dark:text-accent whitespace-nowrap" data-testid="club-rating-label">SquashHub club rating</span>
                  )}
                  {scope === "club" && r && ratingLabel === "provisional" && (
                    <span className="text-[10px] text-amber-600 whitespace-nowrap" title="Becomes final after a few rated results">Provisional</span>
                  )}
                  {scope === "club" && r && ratingLabel === "none" && (
                    <ProvisionalBadge
                      matchesPlayed={myMatches}
                      settings={clubSettings}
                      scopeLabel={RANKING_SCOPE_SHORT_LABELS.club}
                    />
                  )}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Movement delta={delta} />
                  {tappable && <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                </div>

              </button>
            );
          })}
        </div>
      )}

      <Sheet open={detail !== null} onOpenChange={(v) => !v && setDetail(null)}>
        <SheetContent side="bottom" className="max-h-[70vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="text-left">
            <SheetTitle className="text-base">
              {detail
                ? (detail === "association" && rankings?.association?.label) ||
                  RANKING_SCOPE_LABELS[detail]
                : ""}
            </SheetTitle>

          </SheetHeader>
          {detail === "club" ? (
            <p className="py-4 text-[13px] text-muted-foreground">
              You are ranked <strong className="text-foreground">#{rankings?.club?.rank}</strong> at
              the club with a rating of{" "}
              <strong className="text-foreground">
                {formatRating(rankings?.club?.points ?? 0)}
              </strong>
              .{" "}
              <a href="/ladder" className="text-primary hover:underline">
                Open the club ladder
              </a>
              .
            </p>

          ) : nearby.isLoading ? (
            <div className="py-8 grid place-items-center">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="py-2 pb-6">
              {(nearby.data ?? []).map((row) => {
                const isMe = active?.playerCode && row.playerCode === active.playerCode;
                return (
                  <div
                    key={`${row.rank}-${row.playerCode}`}
                    className={cn(
                      "flex items-center gap-3 py-2 border-b border-border last:border-0",
                      isMe && "bg-primary/5 rounded-md px-2",
                    )}
                  >
                    <span className="w-8 text-[12px] font-bold tabular-nums text-muted-foreground">
                      #{row.rank}
                    </span>
                    <span
                      className={cn(
                        "flex-1 text-[13px] truncate",
                        isMe ? "font-semibold text-foreground" : "text-foreground/80",
                      )}
                    >
                      {row.name}
                    </span>
                    <span className="text-[12px] tabular-nums text-muted-foreground">
                      {row.score.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
}
