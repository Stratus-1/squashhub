import { useRef, useState, type FormEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { BookingMessageChoices } from "@/components/BookingMessageChoices";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { BOOKING_CHANNEL_LABELS } from "@/lib/booking-notify";
import { supabase } from "@/integrations/supabase/client";
import { bookingMessageCost, type MessageChoices, type MessageOptions } from "@/lib/bookings/message-choices";
import { WindowMessages } from "@/components/WindowMessages";

/** What the booking form holds until it is saved. */
export type BookingDraft = {
  courtId: number;
  time: string;
  opponentId: string;
  /** Picker id of the member this booking is made for ("" = myself). */
  bookForId?: string;
  guestName: string;
  playerMode: "none" | "member" | "guest" | "visitor";
  isFriendly: boolean;
  duration: 30 | 40 | 45 | 60 | 90; /** What is left of a game that was ended: its length is fixed. */ rest?: boolean;
  lightsOn: boolean;
  lightFeeSplit: "booker" | "shared";
};
export type Player = { id: string; memberId: string; name: string; rank?: number | null };
type Visitor = { id: string; name: string; home_club_name: string };

/** Every typed word must be in the name, so "sam example" and "example" both find the player. */
const everyWord = (value: string, search: string) => search.trim().toLowerCase().split(/\s+/).every((word) => value.toLowerCase().includes(word)) ? 1 : 0;

/** The people this member last played with, newest first. */
function useRecentPartners(memberId?: string | null) {
  const { data = [] } = useQuery({
    queryKey: ["recent-partners", memberId],
    enabled: !!memberId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("bookings").select("club_member_id, opponent_member_id")
        .or(`club_member_id.eq.${memberId},opponent_member_id.eq.${memberId}`).eq("status", "active").not("opponent_member_id", "is", null)
        .order("date", { ascending: false }).limit(30);
      if (error) throw error;
      return [...new Set((rows || []).map((row) => row.club_member_id === memberId ? row.opponent_member_id : row.club_member_id))];
    },
  });
  return data;
}

function Pick({ name, value, chosen, onPick, disabled, children }: { name: string; value: string; chosen: string; onPick: () => void; disabled?: boolean; children: ReactNode }) {
  return <label><input type="radio" name={name} value={value} checked={value === chosen} disabled={disabled} onChange={onPick} /><span>{children}</span></label>;
}

export function FindMember({ label, players, onPick, first }: { label: string; players: Player[]; onPick: (id: string) => void; /** A choice above the members. */ first?: { name: string; id: string } }) {
  return (
    <Command label={label} filter={everyWord} className="member-pilot-find">
      <CommandInput placeholder="Name or surname" autoFocus />
      <CommandList>
        <CommandEmpty>No member found.</CommandEmpty>
        {first && <CommandItem value={first.name} onSelect={() => onPick(first.id)}>{first.name}</CommandItem>}
        {players.map((player) => (
          <CommandItem key={player.id} value={`${player.name} ${player.id}`} onSelect={() => onPick(player.id)}>
            {player.name}{typeof player.rank === "number" && <small>#{player.rank}</small>}
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}

/** The booking form of the member design. It only asks: the checks and the saving are in Bookings.tsx, the same for every club. */
export function MemberBookingSheet({
  draft, change, close, book, busy, disabled, title, court, until, peak, started, lengths, longer,
  memberId, players, visitors, showVisitorClub, needsPartner, clash, bookingAs, bookFor,
  split, asks, lightFee, visitorFee, visitorPrepay, money, messages, notes,
}: {
  draft: BookingDraft; change: (part: Partial<BookingDraft>) => void; close: () => void; book: () => void;
  /** What the button says while it saves. */ busy?: string; disabled?: boolean;
  title: string; court: string; until: string; peak: boolean; /** This time has begun: you pay for what is left. */ started: boolean;
  lengths: readonly BookingDraft["duration"][]; /** Why a longer game does not fit. */ longer?: string;
  /** Who plays: for the partners they last played with. */ memberId?: string | null;
  players: Player[]; visitors: Visitor[]; showVisitorClub: boolean; /** The club wants every booking to name someone. */ needsPartner: boolean;
  /** Another game of theirs at the same time. */ clash?: string;
  /** Named when more than one person uses this login. */ bookingAs?: string;
  /** Only for those who may book for others. */ bookFor?: { chosen?: { id: string; name: string }; self: string; options: Player[] };
  split: "booker" | "shared"; /** Half each only counts once the partner says yes. Left out where the database can't ask yet. */ asks?: { /** One login for both players: they are not asked. */ always: boolean }; /** For the length chosen; 0 without a fee, undefined where the app does not control the lights. */ lightFee?: number;
  visitorFee: number; visitorPrepay: boolean; money: (amount: number) => string;
  messages?: { options: MessageOptions; value: MessageChoices | null; onChange: (value: MessageChoices) => void };
  notes?: ReactNode;
}) {
  const recent = useRecentPartners(memberId).map((id) => players.find((player) => player.memberId === id)).filter((player): player is Player => !!player).slice(0, 3);
  // A booking being moved can have a length the club does not offer.
  const [opened] = useState(draft.duration);
  const choices = lengths.includes(opened) ? lengths : [...lengths, opened];
  const [searching, setSearching] = useState(false);
  const [changingWho, setChangingWho] = useState(false);
  const [missing, setMissing] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const partner = players.find((player) => player.id === draft.opponentId);
  const visiting = draft.playerMode === "visitor" || draft.playerMode === "guest";
  const who = visiting ? "visitor" : searching ? "member" : partner ? (recent.includes(partner) ? partner.id : "member") : needsPartner ? "" : "later";
  const pick = (part: Partial<BookingDraft>, search = false) => { setMissing(""); setSearching(search); change({ playerMode: "member", opponentId: "", guestName: "", ...part }); };
  const visitorLabel = (visitor: Visitor) => {
    const home = visitor.home_club_name.trim();
    return showVisitorClub && home && home.toLowerCase() !== "visitor" ? `${visitor.name} (${home})` : visitor.name;
  };
  const payer = bookFor?.chosen ? `${bookFor.chosen.name}’s` : "your";
  const share = lightFee === undefined ? 0 : split === "shared" ? lightFee / 2 : lightFee;
  const waits = split === "shared" && !!partner && !!asks && !asks.always;
  const paid = messages?.value ? bookingMessageCost(messages.options, messages.value, draft.opponentId ? 2 : 1) : 0;

  const channels = (kind: keyof MessageChoices) => messages?.options[`${kind}Enabled`] && (messages.value?.[kind].map((channel) => BOOKING_CHANNEL_LABELS[channel]).join(" and ") || "none");
  const sent = ([["Confirmation", channels("confirmation")], ["Reminder", channels("reminder")]] as const).filter(([, by]) => by).map(([kind, by]) => `${kind}: ${by}`).join(". ");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const gap = who === "member" && !partner ? "Choose a member from the list." : who === "visitor" && !draft.guestName.trim() ? "Enter the visitor’s name." : who === "" ? "Choose who you are playing. Your club needs a name for every booking." : "";
    setMissing(gap);
    if (gap) return void body.current?.querySelector<HTMLInputElement>("[data-who] input:not([type=radio]), [data-who] input")?.focus();
    book();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !busy && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        {/* A tap beside it does not close it: what was filled in would be lost. */}
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined} onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => { event.preventDefault(); body.current?.focus(); }}>
          <div className="member-pilot-card">
            <div>
              <Dialog.Title asChild><h2>{title}</h2></Dialog.Title>
              <p>{court}, until {until}{peak && ", peak time"}</p>
              {bookingAs && <p>Booking as {bookingAs}</p>}
            </div>
            <Dialog.Close type="button" className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
          </div>
          <form noValidate onSubmit={submit} className="member-pilot-book">
            <div ref={body} tabIndex={-1} className="member-pilot-book-body">
              {notes}
              {clash && <p className="is-warning">{clash}</p>}
              {bookFor && (changingWho
                ? <fieldset>
                  <legend>Booking for</legend>
                  <FindMember label="Search member to book for" players={bookFor.options} first={{ id: "", name: bookFor.self }}
                    onPick={(id) => { setChangingWho(false); change({ bookForId: id, ...(id && id === draft.opponentId ? { opponentId: "" } : {}) }); }} />
                </fieldset>
                : <div className="member-pilot-book-for">
                  <p>Booking for <b>{bookFor.chosen?.name || bookFor.self}</b>{bookFor.chosen && <small>Their account pays, and their own booking limits apply.</small>}</p>
                  <button type="button" onClick={() => setChangingWho(true)} aria-label="Choose member to book for">Change</button>
                </div>)}
              {choices.length > 1 && (
                <fieldset>
                  <legend>How long?</legend>
                  <div className="member-pilot-pick">
                    {choices.map((length, i) => (
                      <Pick key={length} name="length" value={String(length)} chosen={String(draft.duration)} disabled={i > 0 && !!longer} onPick={() => change({ duration: length })}>
                        {length} min{i > 0 && longer ? ` (${longer})` : ""}
                      </Pick>
                    ))}
                  </div>
                </fieldset>
              )}
              <fieldset data-who aria-describedby={missing ? "who-missing" : undefined}>
                <legend>Who are you playing?</legend>
                <div className="member-pilot-pick">
                  {!needsPartner && <Pick name="who" value="later" chosen={who} onPick={() => pick({})}>Decide later</Pick>}
                  {recent.map((player) => <Pick key={player.id} name="who" value={player.id} chosen={who} onPick={() => pick({ opponentId: player.id })}>{player.name}</Pick>)}
                  <Pick name="who" value="member" chosen={who} onPick={() => pick({}, true)}>{who === "member" && partner ? partner.name : recent.length ? "Another member" : "A member"}</Pick>
                  <Pick name="who" value="visitor" chosen={who} onPick={() => pick({ playerMode: "visitor" })}>Visitor</Pick>
                </div>
                {who === "member" && !partner && <FindMember label="Search booking partner" players={players} onPick={(id) => pick({ opponentId: id })} />}
                {who === "member" && partner && <button type="button" className="member-pilot-text" onClick={() => pick({}, true)}>Choose someone else</button>}
                {who === "visitor" && <>
                  <Command label="Visitor’s name" filter={everyWord} className="member-pilot-find">
                    <CommandInput placeholder="Visitor’s name" maxLength={80} autoFocus value={draft.guestName} onValueChange={(guestName) => { setMissing(""); change({ guestName }); }} />
                    {visitors.length > 0 && !visitors.some((visitor) => visitorLabel(visitor) === draft.guestName) && (
                      <CommandList>
                        {visitors.map((visitor) => <CommandItem key={visitor.id} value={`${visitorLabel(visitor)} ${visitor.id}`} onSelect={() => change({ guestName: visitorLabel(visitor) })}>{visitorLabel(visitor)}</CommandItem>)}
                      </CommandList>
                    )}
                  </Command>
                  {visitorFee > 0 && <p>Visitors cost {money(visitorFee)}. It goes on {payer} account after the game.{visitorPrepay && " Without enough credit, you pay it by card first."}</p>}
                </>}
                {missing && <p id="who-missing" ref={(line) => line?.scrollIntoView({ block: "nearest" })} role="alert" className="is-warning">{missing}</p>}
              </fieldset>
              {!!lightFee && draft.playerMode === "member" && !!partner && (
                <fieldset>
                  <legend>Who pays for the lights?</legend>
                  <div className="member-pilot-pick">
                    <Pick name="split" value="shared" chosen={split} onPick={() => change({ lightFeeSplit: "shared" })}>Half each</Pick>
                    <Pick name="split" value="booker" chosen={split} onPick={() => change({ lightFeeSplit: "booker" })}>{bookFor?.chosen ? "Only them" : "I’ll pay"}</Pick>
                  </div>
                  {split === "shared" && asks && <p>{asks.always ? `${partner.name} always shares with ${bookFor?.chosen ? bookFor.chosen.name : "you"}.` : `We ask ${partner.name}, unless they always share with ${bookFor?.chosen ? bookFor.chosen.name : "you"}. They pay nothing without a yes.`}</p>}
                </fieldset>
              )}
              {messages && (
                <details>
                  <summary>
                    <span>Messages{sent && <small>{sent}</small>}</span>{paid > 0 && <b>{money(paid)}</b>}
                  </summary>
                  <BookingMessageChoices options={messages.options} value={messages.value} onChange={messages.onChange} players={draft.opponentId ? 2 : 1} disabled={!!busy} />
                </details>
              )}
              {lightFee !== undefined && (
                <p>{lightFee > 0 ? <><b>Lights: {started ? "up to" : "about"} {money(waits ? lightFee : share)}</b> from {payer} account{waits && <> until {partner.name} agrees to pay half, then {money(share)}</>}. You only pay for the minutes used.</> : "The lights go on by themselves."}</p>
              )}
            </div>
            <WindowMessages />
            <div className="member-pilot-book-foot">
              <button type="button" disabled={!!busy} onClick={close}>Back</button>
              <button type="submit" className="is-yes" disabled={disabled || !!busy}>{busy || `Book ${court}`}</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
