import { useState } from "react";
import { Link } from "react-router-dom";
import { answeredRow, fromTheTop } from "@/components/MemberHomeLists";
import type { MemberHomeData } from "@/hooks/use-member-home";
import type { Competition } from "@/lib/playing-in";

/** Each tournament and league: the member's next games, who is being scored now, and one tap to the fixtures and the log. */
export function PlayingIn({ competitions, data }: { competitions: Competition[]; data: MemberHomeData }) {
  return (
    <section aria-labelledby="member-pilot-playing">
      <h2 id="member-pilot-playing">You’re playing in</h2>
      <ul className="member-pilot-playing">{competitions.map((competition) => <OneCompetition key={competition.id} competition={competition} data={data} />)}</ul>
    </section>
  );
}

const GAMES = 2, LIVE = 3;

function OneCompetition({ competition: { name, to, games, text, detail, answer, won, live, links }, data }: { competition: Competition; data: MemberHomeData }) {
  const [all, setAll] = useState(false);
  return (
    <li>
      <h3><Link to={to} onClick={fromTheTop}>{name}</Link></h3>
      {text && <p><strong>{text}</strong>{detail && <span>{detail}</span>}</p>}
      {(all ? games : games.slice(0, GAMES)).map((game) => {
        // A league game also carries the answer to "can you play?", which a tap can change.
        const row = game.row && answeredRow(game.row, data), words = <><strong>{game.title}</strong><span>{game.detail}{row?.answer && <>. <b>{row.answer}</b></>}</span></>;
        return <p key={game.id}>{row?.onOpen ? <button type="button" onClick={row.onOpen}>{words}</button> : <Link to={game.to} onClick={fromTheTop}>{words}</Link>}</p>;
      })}
      {games.length > GAMES && <button type="button" className="member-pilot-text-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${games.length - GAMES} more`}</button>}
      {answer && <p><b>{answer}</b></p>}
      {won && <p><span>{won}</span></p>}
      {live.slice(0, LIVE).map((game) => (
        <Link key={game.id} className="member-pilot-live" to={game.to} onClick={fromTheTop}>
          <i>Live</i><span><strong>{game.title}</strong>{game.detail && <small>{game.detail}</small>}</span>{game.score && <b>{game.score}</b>}
        </Link>
      ))}
      <div>{links.map((link) => <Link key={link.label} className="member-pilot-small-button" to={link.to} onClick={fromTheTop}>{link.label === "Fixtures" && live.length > LIVE ? `Fixtures, ${live.length} live` : link.label}</Link>)}</div>
    </li>
  );
}
