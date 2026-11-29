import { Info } from "lucide-react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Per-club scope notice for SquashHub ratings. Ratings are calculated inside one club;
 * they are never national or cross-club numbers, so every rating screen says so.
 */
export function RatingScopeHint({ className = "" }: { className?: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="About these ratings"
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground ${className}`}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[17rem] text-xs">
          These are SquashHub ratings for <strong>this club only</strong>. They are not national ratings, and they do not
          follow a player to another club.
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Plain-text version for small screens where a hover tooltip cannot be shown. */
export function RatingScopeNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[10px] text-muted-foreground ${className}`}>
      SquashHub ratings for this club only — not national ratings.
    </p>
  );
}
