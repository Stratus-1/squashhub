import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAskFirst } from "@/components/AskFirst";
import { Checkbox } from "@/components/ui/checkbox";
import { useAnswerLightShare, useBookingLightShare, useLightShares, useStopAlwaysSharing } from "@/hooks/use-light-share";
import { laterWithCredit, lightShareCost, nothingToShare } from "@/lib/member-invites";

export const AlwaysShare = ({ name, on, set, disabled }: { name: string; on: boolean; set: (on: boolean) => void; disabled?: boolean }) => (
  <label className="member-pilot-always"><Checkbox checked={on} disabled={disabled} onCheckedChange={(now) => set(now === true)} />Always share with {name}</label>
);

/** Who pays for the lights, in the window of a booking, for its two players. Nothing when nobody was asked. */
export function BookingLightShare({ bookingId, booker, viewing, money }: { bookingId: string; /** The one who booked it. */ booker: boolean; /** An administrator is looking on, and answers for nobody. */ viewing: boolean; money: (amount: number) => string }) {
  const share = useBookingLightShare(bookingId);
  const save = useAnswerLightShare();
  const navigate = useNavigate();
  const [always, setAlways] = useState(false);
  if (!share || share.state === "gone" || nothingToShare(share)) return null;
  const other = (booker ? share.partner : share.booker) || "the other player";
  const answer = (yes: boolean) => save.mutate({ bookingId, game: share.game, yes, always: yes && always });
  const asked = !booker && share.state === "asked";
  return (
    <section data-testid="light-share">
      <h3>{asked ? "Pay half of the lights?" : share.state === "yes" ? "You share the lights" : booker ? "You pay for the lights" : `${share.booker || "The other player"} pays for the lights`}</h3>
      <p>{asked ? lightShareCost(share, money)
        : share.state === "yes" ? `You and ${other} each pay half.`
        : !booker ? `You did not agree to pay half.${share.short ? ` ${laterWithCredit}` : ""}`
        : share.state === "no" ? `${other} does not want to pay half.`
        : share.state === "closed" ? `${other} did not answer.`
        : `${other} has not answered yet. If they say yes, you each pay half.`}</p>
      {!booker && !viewing && (asked || (share.state === "no" && !share.short)) && <>
        {!share.short && <AlwaysShare name={other} on={always} set={setAlways} disabled={save.isPending} />}
        <div className="member-pilot-acts">
          {share.short ? <button type="button" className="is-yes" onClick={() => navigate("/my-account")}>Top up</button>
            : <button type="button" className="is-yes" disabled={save.isPending} onClick={() => answer(true)}>{asked ? "Yes, pay half" : "Pay half after all"}</button>}
          {asked && <button type="button" disabled={save.isPending} onClick={() => answer(false)}>No</button>}
        </div>
      </>}
    </section>
  );
}

/** On Account: the players this member always shares the lights with. */
export function AlwaysSharingCard({ memberId }: { memberId: string }) {
  const always = useLightShares(memberId)?.always || [];
  const stop = useStopAlwaysSharing(memberId);
  const [ask, askWindow] = useAskFirst();
  const askStop = async (player: { id: string; name: string }) => {
    if (await ask({ title: `Stop always sharing with ${player.name}?`, text: "You are then asked each time they book a game with you.", yes: "Stop" })) stop.mutate(player.id);
  };
  if (!always.length) return null;
  return (
    <Card className="p-3 space-y-2">
      <h2>Always share the lights with</h2>
      <p>When they book a game with you, you each pay half without being asked. Without enough credit for that, you are asked first.</p>
      {always.map((player) => (
        <div key={player.id} className="flex items-center justify-between gap-3 rounded-md border">
          <span className="min-w-0 break-words font-medium">{player.name}</span>
          <Button variant="outline" size="sm" disabled={stop.isPending} onClick={() => askStop(player)} aria-label={`Stop always sharing with ${player.name}`}>Stop</Button>
        </div>
      ))}
      {askWindow}
    </Card>
  );
}
