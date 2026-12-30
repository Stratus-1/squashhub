import { cn } from "@/lib/utils";

export interface LiveScoreGame { a: number; b: number }
interface Side { name: string; team?: string }

/** Matches that are played for points and have no games: a time-capped one, or points given for a walkover. */
interface Points { points?: boolean }

/**
 * The scoreboard of one match, on member pages: both players with a place for every game that can still be played.
 * `now` is the game being played, or null when nobody is on court.
 */
export function LiveScore({ a, b, games, now, bestOf, points }: { a: Side; b: Side; games: LiveScoreGame[]; now: LiveScoreGame | null; bestOf: number } & Points) {
  const places = points ? 1 : Math.max(bestOf, games.length + (now ? 1 : 0));
  const won = { a: games.filter((g) => g.a > g.b).length, b: games.filter((g) => g.b > g.a).length };
  return (
    <table className="member-score">
      <thead>
        <tr>
          {Array.from({ length: places }, (_, i) => points ? <th key={i} scope="col">{now ? "Points" : "Result"}</th>
            : <th key={i} scope="col" className={cn(now && i === games.length && "is-now")}><span className={cn(!(now && i === games.length) && "sr-only")}>Game </span>{i + 1}{now && i === games.length && <span className="sr-only">, in play</span>}</th>)}
          {!points && <th scope="col">Games</th>}
        </tr>
      </thead>
      {([["a", "b", a], ["b", "a", b]] as const).map(([me, other, side]) => (
        <tbody key={me}>
          <tr><th scope="rowgroup" colSpan={points ? places : places + 1}>{side.name}{side.team && side.team !== side.name && <small>{side.team}</small>}</th></tr>
          <tr>
            {Array.from({ length: places }, (_, i) => {
              const game = games[i], playing = !!now && i === games.length;
              return <td key={i} className={cn(playing && "is-now", game && game[me] > game[other] && "is-won")}>{playing ? now[me] : game ? game[me] : <><span aria-hidden="true">·</span><span className="sr-only">Not played</span></>}</td>;
            })}
            {!points && <td className="is-games">{won[me]}</td>}
          </tr>
        </tbody>
      ))}
    </table>
  );
}

/** One other match, in one line: who, how many games each, and every game so far. */
export function LiveScoreLine({ a, b, where, games, now, points, onOpen }: { a: string; b: string; where?: string | null; games: LiveScoreGame[]; now: LiveScoreGame | null; onOpen: () => void } & Points) {
  return (
    <button type="button" className="member-score-line" onClick={onOpen}>
      <span><strong>{a}</strong> v <strong>{b}</strong>{where && <small>{where}</small>}</span>
      <span>
        {points && now ? <b>{now.a}–{now.b}</b> : (games.length > 0 || now) && <b>{games.filter((g) => g.a > g.b).length}–{games.filter((g) => g.b > g.a).length}</b>}
        <small>{[...games.map((g) => `${g.a}-${g.b}`)].join(" · ")}{now && !points && <em>{now.a}-{now.b}</em>}</small>
      </span>
    </button>
  );
}
