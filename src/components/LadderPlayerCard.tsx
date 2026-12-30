import { useMemberFrame } from "@/lib/member-frame";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Swords, TrendingUp } from "lucide-react";
import { SportyHqRatingBadge } from "@/components/SportyHqRatingBadge";
import type { SportyHqRating } from "@/hooks/use-sportyhq-ratings";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { ClubRatingBadge } from "@/components/ladder/ClubRatingBadge";

export interface LadderPlayer {
  id: string;
  club_member_id: string;
  name: string;
  avatar_url: string | null;
  wins: number;
  losses: number;
  matches_played: number;
  rank: number | null;
  league_rank: number | null;
  ladder_position: number | null;
  user_id: string | null;
  gender: string | null;
}

export interface LeagueChip {
  id: string;
  name: string;
  code: string | null;
  shortLabel: string; // e.g. "L1"
}

interface Props {
  player: LadderPlayer;
  index: number;
  isMe: boolean;
  isAdmin: boolean;
  onNavigate: (playerId: string, isMe: boolean) => void;
  onChallenge: (playerId: string, rank: number | null) => void;
  challengeBlocked: boolean;
  highlightChallengeable?: boolean;
  leagues?: LeagueChip[];
  sportyHqRating?: SportyHqRating;
  /** Active association/NSA numbers for this member, e.g. ["NSF4207"]. */
  associationNumbers?: string[];
  onLeagueClick?: (leagueId: string) => void;
  activeLeagueFilter?: string | null;
  /** Club rating (when the club switched Rating on). */
  clubRating?: { rating: number; provisional: boolean } | null;
}

export function LadderPlayerCard({
  player,
  index,
  isMe,
  onNavigate,
  onChallenge,
  challengeBlocked,
  highlightChallengeable,
  leagues = [],
  sportyHqRating,
  associationNumbers = [],
  onLeagueClick,
  activeLeagueFilter,
  clubRating,
}: Props) {
  const winRate = player.matches_played > 0
    ? Math.round((player.wins / player.matches_played) * 100)
    : 0;

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);

  const memberPage = useMemberFrame();
  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.03 }}
    >
      <Card
        className={cn(
          "p-2.5 flex items-center gap-2 cursor-pointer hover:bg-muted/30 transition-colors",
          highlightChallengeable && "ring-1 ring-primary/40 bg-primary/5",
          "member-ladder-row", isMe && "is-me"
        )}
        role="button"
        tabIndex={0}
        onClick={() => onNavigate(player.id, isMe)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onNavigate(player.id, isMe);
        }}
      >
        <div className={cn(
          "w-7 h-7 rounded-full flex items-center justify-center font-heading font-bold text-xs shrink-0",
          highlightChallengeable ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
        )}>
          {index + 1}
        </div>

        <PlayerAvatar initials={getInitials(player.name)} size="sm" avatarUrl={player.avatar_url} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <p className="text-xs font-semibold truncate">{player.name}</p>
            {isMe && (
              <Badge variant="secondary" className="text-[9px] shrink-0 px-1 py-0">You</Badge>
            )}
            <SportyHqRatingBadge rating={sportyHqRating} />
            <ClubRatingBadge value={clubRating} />
            {associationNumbers.map((num) => (
              <span
                key={num}
                title="Association / NSA number"
                className="text-[9px] font-mono font-semibold px-1.5 py-0 rounded-full border border-border bg-muted text-muted-foreground shrink-0 leading-tight"
              >
                {num}
              </span>
            ))}
            {leagues.length > 0 ? (
              leagues.map((lg) => {
                const isActive = activeLeagueFilter === lg.id;
                return (
                  <button
                    key={lg.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLeagueClick?.(lg.id);
                    }}
                    title={`Filter by ${lg.name}`}
                    className={cn(
                      "member-tap text-[9px] font-bold px-1.5 py-0 rounded-full border shrink-0 transition-colors leading-tight",
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-primary/10 text-primary border-primary/30 hover:bg-primary/20"
                    )}
                  >
                    {lg.shortLabel}
                  </button>
                );
              })
            ) : (
              <Badge variant="outline" className="text-[9px] shrink-0 px-1 py-0 text-muted-foreground border-muted">
                Social
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[10px] text-muted-foreground">
              {!memberPage ? `${player.wins}W-${player.losses}L` : player.wins + player.losses ? `${player.wins} won, ${player.losses} lost` : "No games yet"}
            </span>
            {player.matches_played > 0 && (
              <span className="text-[10px] text-primary font-medium flex items-center gap-0.5">
                <TrendingUp className="w-2.5 h-2.5" />
                {winRate}%
              </span>
            )}
          </div>
        </div>

        {!isMe && !challengeBlocked && (
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-[10px] shrink-0 gap-0.5 px-2 border-primary/30 text-primary hover:bg-primary/10"
            onClick={(e) => {
              e.stopPropagation();
              onChallenge(player.id, player.rank);
            }}
          >
            <Swords className="w-2.5 h-2.5" />
            Challenge
          </Button>
        )}
      </Card>
    </motion.div>
  );
}
