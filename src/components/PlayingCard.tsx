import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { DoorOpen, Lightbulb, X, Zap } from "lucide-react";
import { Costs } from "@/components/MemberBookingDetails";
import { useNoticeRoom } from "@/components/MemberHomeNotices";
import { WindowMessages } from "@/components/WindowMessages";
import { cn } from "@/lib/utils";

/*
 * The member's game that is about to start or is on: door, lights, change court, end game.
 * LiveSessionBanner decides what shows. In the member design it draws this card in the place Home and Courts keep for it,
 * as part of the page: never fixed over a page, and nowhere else.
 */
let place: HTMLElement | null = null;
const watchers = new Set<() => void>();
const setPlace = (next: HTMLElement | null) => { place = next; watchers.forEach((tell) => tell()); };
const watchPlace = (tell: () => void) => { watchers.add(tell); return () => { watchers.delete(tell); }; };
/** Where the card goes on this page, or null when this page has no place for it. */
export const usePlayingCardPlace = () => useSyncExternalStore(watchPlace, () => place, () => null);

/** The place on a page, first above the notices. While the card shows, it takes the room of one notice. */
export function PlayingCardPlace() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [filled, setFilled] = useState(false);
  useLayoutEffect(() => {
    if (!element) return;
    setPlace(element);
    const watch = new MutationObserver(() => setFilled(element.childElementCount > 0));
    watch.observe(element, { childList: true });
    return () => { watch.disconnect(); if (place === element) setPlace(null); };
  }, [element]);
  useNoticeRoom(filled);
  return <div ref={setElement} className="member-pilot-play-place" />;
}

export type PlayingCardProps = {
  /** `soon`: before the start, at the door. `on`: the lights are on. `off`: the game is on and the lights stayed off. */
  moment: "soon" | "on" | "off";
  court: string;
  /** "18:00" */ start?: string; until?: string;
  other?: string | null;
  /** What the lights cost: so far while they are on, for an hour while they are off. Nothing where they are free. */
  minutes?: number; cost?: string | null;
  door?: { open: () => void; busy: boolean; notConnected: boolean } | null;
  busy: boolean;
  lightsOn: () => void; changeCourt: () => void; end: () => void;
  /** False for lights that don't belong to the game, such as those an administrator switched on. */ game: boolean;
  hide: () => void;
};

export function PlayingCard({ moment, court, start, until, other, minutes, cost, door, busy, lightsOn, changeCourt, end, game, hide }: PlayingCardProps) {
  const where = [court, until && `until ${until}`].filter(Boolean).join(", ");
  return (
    <section className={cn("member-pilot-play", `is-${moment}`)} aria-label="Your game">
      <Lightbulb className="member-pilot-play-lamp" aria-hidden />
      <div>
        <h2>{moment === "soon" ? `You play at ${start}` : moment === "on" ? "Your lights are on" : "Your lights are off"}</h2>
        {moment === "soon" ? <p>{[court, other && `with ${other}`].filter(Boolean).join(", ")}</p> : <p>
          <span>{where}</span>
          {moment === "on" ? <span>{minutes} min{cost && <>, <b>{cost}</b> so far</>}</span> : cost && <span>{cost} an hour, only while they’re on</span>}
        </p>}
        {door?.notConnected && <p>The door is not connected.</p>}
      </div>
      <div className="member-pilot-play-acts">
        {door && <button type="button" className="is-door is-yes" disabled={door.busy} onClick={door.open}><DoorOpen aria-hidden />{door.busy ? "Opening…" : "Open door"}</button>}
        {moment === "off" && <button type="button" className="is-yes" disabled={busy} onClick={lightsOn}><Zap aria-hidden />{busy ? "One moment…" : "Lights on"}</button>}
        {moment === "on" && <>
          <button type="button" disabled={busy} onClick={changeCourt}>Change court</button>
          <button type="button" className={door ? undefined : "is-yes"} disabled={busy} onClick={end}>{game ? "End game" : "Lights off"}</button>
        </>}
      </div>
      {/* While the lights are on it can't be hidden: they cost money, and this is where they go off. */}
      {moment !== "on" && <button type="button" className="member-pilot-play-hide" aria-label="Hide your game" onClick={hide}><X aria-hidden /></button>}
    </section>
  );
}

function Window({ title, about, close, busy, children, foot }: { title: string; about: string; close: () => void; busy: boolean; children: ReactNode; foot: ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !busy && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
          <div className="member-pilot-card">
            <div><Dialog.Title asChild><h2>{title}</h2></Dialog.Title><p>{about}</p></div>
            <Dialog.Close type="button" className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
          </div>
          <div className="member-pilot-book">
            <div className="member-pilot-book-body">{children}</div>
            <WindowMessages />
            <div className="member-pilot-book-foot">{foot}</div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The lights and the booking move to another court. */
export function ChangeCourtSheet({ about, courts, busy, choose, close }: { about: string; courts: { id: number; name: string }[]; busy: boolean; choose: (courtId: number) => void; close: () => void }) {
  return (
    <Window title="Change court" about={about} close={close} busy={busy} foot={<button type="button" className="is-wide" disabled={busy} onClick={close}>Stay here</button>}>
      <p>{busy ? "One moment…" : "The lights go off here and on at the new court. You pay for the minutes you used here."}</p>
      <div className="member-pilot-acts">
        {courts.map((court) => <button key={court.id} type="button" disabled={busy} onClick={() => choose(court.id)}>{court.name}</button>)}
      </div>
    </Window>
  );
}

/** For lights that End game does not cover: a tournament game, an event, GoBook, or lights an administrator switched on. */
export function LightsOffSheet({ about, endsBooking, minutes, cost, busy, off, close }: { about: string; endsBooking: boolean; minutes: number; cost: string | null; busy: boolean; off: () => void; close: () => void }) {
  return (
    <Window title="Lights off?" about={about} close={close} busy={busy} foot={<>
      <button type="button" disabled={busy} onClick={close}>{endsBooking ? "Keep playing" : "Leave them on"}</button>
      <button type="button" className="is-stop" disabled={busy} onClick={off}>{busy ? "One moment…" : "Lights off"}</button>
    </>}>
      <p>{endsBooking ? "The lights go off, and your booking ends a few minutes from now." : "The lights go off now."}</p>
      {cost && <Costs rows={[[`Lights, ${minutes} min`, cost]]} />}
    </Window>
  );
}
