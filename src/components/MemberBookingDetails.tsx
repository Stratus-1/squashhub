import { useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { FindMember, type Player } from "@/components/MemberBookingSheet";
import { WindowMessages } from "@/components/WindowMessages";

/** One of the ways out of a booking: cancelling, or for GoBook clearing it here only. */
type Cancel = { label: string; busy: boolean; run: () => void; /** What else to know before the last tap. */ note?: string; /** The club's penalty for cancelling now. */ penalty?: string; /** Still looking that up. */ checking?: boolean };

export const Costs = ({ rows }: { rows: [what: string, cost: string][] }) =>
  <dl className="member-pilot-costs">{rows.map(([what, cost]) => <div key={what}><dt>{what}</dt><dd>{cost}</dd></div>)}</dl>;

/** A booking in the member design. It only shows: who may do what, and doing it, is in Bookings.tsx, the same for every club. */
export function MemberBookingDetails({
  title, court, until, who, about, warning, partner, champs, watch, lights, split, adminLights, share, result, move, cancel, cannotCancel, endGame, close,
}: {
  title: string; court: string; until: string;
  /** The players, the event, or why the court is closed. */ who: string;
  /** Smaller lines below it: the kind of game, who booked it. */ about: string[];
  warning?: string;
  /** Changing the other player. */ partner?: { word: "partner" | "opponent"; has: boolean; players: Player[]; busy: boolean; save: (id: string | null) => void };
  champs?: { matches: { id: string; name: string }[]; link: (id: string) => void; unlink?: () => void };
  /** Waiting for a court that is taken. */ watch?: { mine: boolean; others: number; busy: boolean; set: (on: boolean) => void };
  /** Lights this member is paying for now. */ lights?: { text: string; busy: boolean; /** Not while End game does it. */ end?: () => void; transfer: () => void };
  /** Who pays for the lights. */ split?: ReactNode;
  adminLights?: { text: ReactNode; on: boolean; asking: boolean; busy: boolean; ask: (asking: boolean) => void; turn: () => void };
  share?: () => void; result?: () => void; move?: () => void; cancel?: Cancel; cannotCancel?: string | null;
  /** The member's own game is on: it is ended, not cancelled. */ endGame?: () => void;
  close: () => void;
}) {
  const [searching, setSearching] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const sure = cancelling && cancel;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !cancel?.busy && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
          <div className="member-pilot-card">
            <div>
              <Dialog.Title asChild><h2>{sure ? `${cancel.label}?` : title}</h2></Dialog.Title>
              <p>{sure ? `${title}, ${court}` : `${court}, until ${until}`}</p>
            </div>
            <Dialog.Close type="button" className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
          </div>
          {sure ? (
            <div className="member-pilot-book">
              <div className="member-pilot-book-body" role="status">
                <p>{cancel.checking ? "One moment…" : cancel.note || "The court becomes free for other members."}</p>
                {cancel.penalty && <Costs rows={[["Late-cancellation penalty", cancel.penalty]]} />}
              </div>
              <WindowMessages />
              <div className="member-pilot-book-foot">
                <button type="button" disabled={cancel.busy} onClick={() => setCancelling(false)}>Keep it</button>
                <button type="button" autoFocus className="is-stop" disabled={cancel.busy || cancel.checking} onClick={cancel.run}>{cancel.busy ? "One moment…" : cancel.label}</button>
              </div>
            </div>
          ) : (
            <div className="member-pilot-book">
              <div className="member-pilot-book-body">
                <div className="member-pilot-booked">
                  <h3>{who}</h3>
                  {about.map((line) => <p key={line}>{line}</p>)}
                </div>
                {warning && <p className="is-warning">{warning}</p>}
                {cannotCancel && <p>{cannotCancel}</p>}
                {split}
                {partner && searching && (
                  <fieldset>
                    <legend>{partner.has ? "Change" : "Add"} {partner.word}</legend>
                    <FindMember label={`Search ${partner.word}`} players={partner.players} onPick={(id) => { setSearching(false); partner.save(id); }} />
                  </fieldset>
                )}
                {(partner || share) && (
                  <div className="member-pilot-acts">
                    {partner && <button type="button" disabled={partner.busy} onClick={() => setSearching(!searching)}>
                      {partner.busy ? "Saving…" : searching ? "Leave it" : `${partner.has ? "Change" : "Add"} ${partner.word}`}
                    </button>}
                    {partner?.has && !searching && <button type="button" disabled={partner.busy} onClick={() => partner.save(null)}>Remove {partner.word}</button>}
                    {share && !searching && <button type="button" onClick={share}>Share</button>}
                  </div>
                )}
                {watch && (
                  <section data-testid="slot-watch-prompt">
                    <h3>{watch.mine ? "You will be emailed if this court opens up" : "Want this court if it opens up?"}</h3>
                    <p>If this booking is cancelled, we email you straight away. Everyone waiting is told together, and the first to book gets it.
                      {watch.others > 0 && ` ${watch.others} other player${watch.others > 1 ? "s are" : " is"} waiting too.`}</p>
                    <div className="member-pilot-acts">
                      <button type="button" className={watch.mine ? undefined : "is-yes"} disabled={watch.busy} onClick={() => watch.set(!watch.mine)}>{watch.mine ? "Stop, don’t email me" : "Yes, email me when it opens"}</button>
                    </div>
                  </section>
                )}
                {lights && (
                  <section>
                    <h3>Your lights are on</h3>
                    <p>{lights.text}</p>
                    <div className="member-pilot-acts">
                      {lights.end && <button type="button" disabled={lights.busy} onClick={lights.end}>{lights.busy ? "One moment…" : "Switch off"}</button>}
                      <button type="button" disabled={lights.busy} onClick={lights.transfer}>Move to another court</button>
                    </div>
                  </section>
                )}
                {adminLights && (
                  <section data-testid="manual-lights">
                    <h3>Court lights, for administrators</h3>
                    <p>{adminLights.text}</p>
                    <div className="member-pilot-acts">
                      {adminLights.asking ? <>
                        <button type="button" disabled={adminLights.busy} onClick={() => adminLights.ask(false)}>Back</button>
                        <button type="button" className={adminLights.on ? "is-stop" : "is-yes"} disabled={adminLights.busy} onClick={adminLights.turn}>{adminLights.busy ? "One moment…" : adminLights.on ? "Yes, switch off" : "Yes, switch on"}</button>
                      </> : <button type="button" onClick={() => adminLights.ask(true)}>{adminLights.on ? "Switch off lights" : "Switch on lights"}</button>}
                    </div>
                  </section>
                )}
                {champs && (champs.unlink || champs.matches.length > 0) && (
                  <section>
                    <h3>{champs.unlink ? "Linked to Club Champs" : "Is this your Club Champs match?"}</h3>
                    {!champs.unlink && <p>Linking only labels it on the courts page and the fixture. Payment and your play-by date stay the same.</p>}
                    <div className="member-pilot-acts">
                      {champs.unlink ? <button type="button" onClick={champs.unlink}>Unlink from Club Champs</button>
                        : champs.matches.map((match) => <button key={match.id} type="button" onClick={() => champs.link(match.id)}>Link: {match.name}</button>)}
                    </div>
                  </section>
                )}
              </div>
              <WindowMessages />
              {(cancel || move || result || endGame) && (
                <div className="member-pilot-book-foot">
                  {cancel && <button type="button" className={move ? "is-stop-soft" : "is-stop-soft is-wide"} disabled={cancel.busy} onClick={() => setCancelling(true)}>{cancel.label}</button>}
                  {move && <button type="button" className="is-yes" onClick={move}>Move</button>}
                  {result && <button type="button" className="is-yes" onClick={result}>Enter your result</button>}
                  {endGame && <button type="button" className="is-stop" onClick={endGame}>End game</button>}
                </div>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
