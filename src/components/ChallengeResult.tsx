import { ChevronRight, Trophy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { gameSetsOf } from "@/lib/tournaments/tie-breaks";
import type { ChallengeWithProfiles } from "@/hooks/use-data";

export type ChallengeMatch = {
  score: string | null; game_scores?: unknown; match_date?: string | null; confirmed: boolean;
  player_a?: string | null; player_a_member_id?: string | null; winner_id: string | null; winner_member_id: string | null;
};

/** Who won, by how much, and each game, with the winner first. A saved score is from player A's side, whoever won. */
export function challengeResult(c: ChallengeWithProfiles, m: ChallengeMatch) {
  // By member where both have one, else (an old match or challenge) by login.
  const isChallenger = (member?: string | null, login?: string | null) => member && c.challenger_member_id ? member === c.challenger_member_id : login === c.challenger_id;
  const challengerWon = isChallenger(m.winner_member_id, m.winner_id), winnerIsA = isChallenger(m.player_a_member_id, m.player_a) === challengerWon;
  let saved = m.game_scores;
  if (typeof saved === "string") try { saved = JSON.parse(saved); } catch { saved = null; }
  const { sets, pointsKnown } = gameSetsOf({ game_scores: saved, score: m.score });
  const games = (sets || []).map(({ a, b }) => winnerIsA ? [a, b] : [b, a]);
  const won = (side: 0 | 1) => games.filter((game) => game[side] > game[1 - side]).length;
  const [winner, loser] = challengerWon ? [c.challenger_name, c.opponent_name] : [c.opponent_name, c.challenger_name];
  return { winner, loser, score: games.length ? `${won(0)}–${won(1)}` : m.score, games: pointsKnown ? games : [] };
}

/** The line under a finished challenge; a tap shows the games. */
export function ChallengeResultLine({ challenge, match, onOpen }: { challenge: ChallengeWithProfiles; match: ChallengeMatch; onOpen: () => void }) {
  const { winner, score } = challengeResult(challenge, match);
  return (
    <button type="button" className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-lg border bg-muted/30 p-2.5 text-left text-xs" onClick={onOpen}>
      <Trophy className="w-3.5 h-3.5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1"><span className="font-medium">{winner} won{score && ` ${score}`}</span>{!match.confirmed && <span className="text-muted-foreground"> · Awaiting confirmation</span>}</span>
      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function ChallengeResultWindow({ challenge, match, date, onClose }: { challenge: ChallengeWithProfiles; match: ChallengeMatch; date?: string; onClose: () => void }) {
  const { winner, loser, score, games } = challengeResult(challenge, match);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{winner} won{score && ` ${score}`}</DialogTitle>
          <DialogDescription>{[date, match.confirmed ? "Ladder challenge" : "Awaiting confirmation"].filter(Boolean).join(" · ")}</DialogDescription>
        </DialogHeader>
        {games.length > 0 ? (
          <div><table className="w-full text-sm tabular-nums">
            <thead><tr className="text-muted-foreground"><th scope="col" className="py-2 text-left font-normal">Game</th>{games.map((_, i) => <th key={i} scope="col" className="w-9 py-2 text-center font-normal">{i + 1}</th>)}</tr></thead>
            <tbody>
              {[winner, loser].map((name, side) => (
                <tr key={side} className="border-t">
                  <th scope="row" className="break-words py-3 pr-2 text-left font-semibold">{name}</th>
                  {games.map((game, i) => <td key={i} className={`py-3 text-center ${game[side] > game[1 - side] ? "font-bold" : "text-muted-foreground"}`}>{game[side]}</td>)}
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="text-sm text-muted-foreground">{loser} lost. The points of each game were not saved.</p>}
      </DialogContent>
    </Dialog>
  );
}
