import { useMemo } from "react";
import { Swords } from "lucide-react";
import { cn } from "@/lib/utils";
import { buildPyramidRows } from "@/lib/ladder/eligibility";
import type { ClubRatingDisplay } from "@/lib/ladder/club-rating-display";
import { ClubRatingBadge } from "./ClubRatingBadge";

export interface PyramidEntry {
  key: string;
  position: number;
  name: string;
  isMe: boolean;
  challengeable: boolean;
  /** Left out by a filter. The rows stay the real ones, because they decide who may be challenged. */
  hidden?: boolean;
  clubRating?: ClubRatingDisplay | null;
}

interface Props {
  /** The whole ladder, in order. */
  entries: PyramidEntry[];
  rowSizes?: number[] | null;
  onSelect?: (entry: PyramidEntry) => void;
  title?: string;
  /** Why nobody can be challenged now. */
  note?: string | null;
}

/**
 * The ladder as a pyramid: each row is one step, and a row too wide for the screen folds inside its step.
 * Row sizes default to the triangular 1, 2, 3, … shape.
 */
export function PyramidLadder({ entries, rowSizes, onSelect, title, note }: Props) {
  const rows = useMemo(
    () =>
      buildPyramidRows(entries, rowSizes)
        .map((row, i) => ({ number: i + 1, players: row.filter((e) => !e.hidden) }))
        .filter((row) => row.players.length > 0),
    [entries, rowSizes],
  );
  const shown = rows.reduce((n, row) => n + row.players.length, 0);

  return (
    <div>
      {title && (
        <h2 className="text-sm font-heading font-bold uppercase tracking-wide">
          {title}
          <span className="text-muted-foreground font-normal ml-1.5">({shown})</span>
        </h2>
      )}
      {note && <p className="text-sm text-muted-foreground mt-1">{note}</p>}
      {shown === 0 && <p className="text-xs text-muted-foreground py-6 text-center">{entries.length ? "No players" : "No ranked players yet."}</p>}
      <div className="ladder-pyramid">
        {rows.map(({ number, players }) => {
          const open = players.some((e) => e.challengeable);
          const mine = players.some((e) => e.isMe);
          return (
            <div key={number} role="group" className={cn("ladder-step", open && "is-open")} aria-label={title ? `${title}, row ${number}` : `Row ${number}`}>
              <h3>
                Row {number}
                {mine && <b>Your row</b>}
                {open && <b><Swords aria-hidden="true" /> You can challenge</b>}
              </h3>
              <div>
                {players.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    onClick={() => onSelect?.(e)}
                    className={cn(e.isMe && "is-me", e.challengeable && "is-open")}
                  >
                    <small>
                      {e.position}
                      {e.isMe && " · You"}
                      {e.challengeable && <><Swords aria-hidden="true" /><span className="sr-only">You can challenge</span></>}
                    </small>
                    <span>{e.name}</span>
                    <ClubRatingBadge value={e.clubRating} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
