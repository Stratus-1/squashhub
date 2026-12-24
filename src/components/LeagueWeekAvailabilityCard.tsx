import { format } from "date-fns";
import { ThumbsUp, ThumbsDown, CalendarCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLeagueWeekAvailability } from "@/hooks/use-league-week-availability";

/**
 * Prompt for the active member to confirm availability for the upcoming
 * league week. Hidden when:
 *  - member is not on any league roster (member_league_registrations)
 *  - they've already responded for the upcoming week
 *  - club has no leagues
 *  - one of `gameDates` is in that week: the member Home asks in that game's own row
 */
export function LeagueWeekAvailabilityCard({ gameDates = [] }: { gameDates?: string[] }) {
  const { asked, status, weekStartStr, weekEndStr, respond } = useLeagueWeekAvailability();

  if (!asked) return null;
  if (status === "available") return null;
  if (gameDates.some((date) => date >= weekStartStr && date <= weekEndStr)) return null;

  const niceRange = `${format(new Date(weekStartStr), "EEE d MMM")} – ${format(new Date(weekEndStr), "EEE d MMM")}`;

  return (
    <Card className="p-3 border-primary/30 bg-gradient-to-br from-primary/5 via-background to-accent/5">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <CalendarCheck className="w-4 h-4 text-primary" />
        </div>
          <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold leading-tight">League — upcoming league week</p>
            {status === "unavailable" && (
              <Badge variant="secondary" className="text-[10px] bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30">
                Not available
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {status === "unavailable"
              ? `Marked unavailable for ${niceRange}. Tap to change.`
              : `Confirm for ${niceRange} so your captain can fill the team.`}
          </p>
          <div className="flex gap-2 mt-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs flex-1 disabled:opacity-50"
              disabled={respond.isPending}
              onClick={() => respond.mutate("available")}
            >
              <ThumbsUp className="w-3.5 h-3.5 mr-1.5" />
              Available
            </Button>
            <Button
              size="sm"
              variant={status === "unavailable" ? "default" : "outline"}
              className="h-8 text-xs flex-1 disabled:opacity-50"
              disabled={respond.isPending || status === "unavailable"}
              onClick={() => respond.mutate("unavailable")}
            >
              <ThumbsDown className="w-3.5 h-3.5 mr-1.5" />
              Not available
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
