import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Lightbulb, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SEO } from "@/components/SEO";
import { AlwaysShare } from "@/components/LightShare";
import { formatMoney } from "@/lib/currency";
import type { LightShare } from "@/hooks/use-light-share";
import { laterWithCredit, lightShareCost, nothingToShare } from "@/lib/member-invites";
import { shortDay } from "@/lib/member-pilot";
import { rpcExt } from "@/lib/supabase-ext";

/**
 * The private page from the message "Will you pay half of the lights?". It works without signing in.
 * Opening it must never count as an answer: mail scanners open links too. Only the buttons answer.
 */
export default function ShareLights() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const [always, setAlways] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const ask = async (args: Record<string, unknown>) => {
    const { data, error } = await rpcExt("light_share_link", { _token: token, ...args });
    if (error) throw error;
    return data as LightShare;
  };
  const key = ["light-shares", "link", token];
  const { data: share, isLoading, refetch } = useQuery({ queryKey: key, queryFn: () => ask({}), retry: 1 });
  const answer = async (yes: boolean) => {
    setBusy(true); setFailed("");
    try {
      const now = await ask({ _game: share?.game, _yes: yes, _always: yes && always });
      qc.setQueryData(key, now);
      if (now.game && now.game !== share?.game) setFailed("This booking has just changed. Look at the new time, then answer.");
      void qc.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] !== "link" }); // the app may be open behind this page
    } catch { setFailed("Your answer could not be saved. Please try again."); } finally { setBusy(false); }
  };
  const money = (amount: number) => formatMoney(amount, share?.currency);
  const booker = share?.booker || "The other player";

  return (
    <main className="flex min-h-[80dvh] items-start justify-center bg-background px-4 py-10 text-foreground sm:items-center">
      <SEO title="Share the court lights" noIndex />
      <Card className="w-full max-w-md space-y-5 p-6">
        {isLoading ? <Loader2 aria-label="Loading" className="mx-auto h-7 w-7 animate-spin text-primary" /> : !share ? <>
          <h1 className="text-xl font-bold">This page could not load</h1>
          <p className="text-muted-foreground">Check your connection and try again.</p>
          <Button className="h-12 w-full text-base" onClick={() => refetch()}>Try again</Button>
        </> : share.state === "gone" ? <>
          <h1 className="text-xl font-bold">There is nothing to answer any more</h1>
          <p className="text-muted-foreground">The booking was cancelled or changed. You pay nothing for it.</p>
        </> : nothingToShare(share) ? <>
          <h1 className="text-xl font-bold">There is nothing to share</h1>
          <p className="text-muted-foreground">No lights were charged for your game with {booker} on {shortDay(share.date)}, {share.start_time}. If that still happens, you get a message.</p>
        </> : <>
          <header className="space-y-1">
            <p className="flex items-center gap-2 font-semibold text-primary"><Lightbulb className="h-5 w-5 shrink-0" aria-hidden />{share.club}</p>
            <h1 className="break-words text-2xl font-bold leading-tight">{share.state === "asked" ? `Pay half of the lights with ${booker}?` : share.state === "yes" ? "You pay half of the lights" : `${booker} pays for the lights`}</h1>
            <p className="font-medium">{shortDay(share.date)}, {share.start_time} to {share.end_time}{share.court && `, ${share.court}`}</p>
          </header>
          {share.state === "asked" && <p>{lightShareCost(share, money)}</p>}
          {share.state === "yes" && <p role="status" className="flex items-center gap-2 font-medium"><Check className="h-5 w-5 shrink-0 text-primary" aria-hidden />Thank you. You and {booker} each pay half.</p>}
          {share.state === "no" && <p role="status">You pay nothing.{share.short && ` ${laterWithCredit}`}</p>}
          {share.state === "closed" && <p>You can no longer answer: it is more than seven days after the game. You pay nothing.</p>}
          {(share.state === "asked" || (share.state === "no" && !share.short)) && <div className="space-y-4">
            {!share.short && <AlwaysShare name={booker} on={always} set={setAlways} disabled={busy} />}
            <div className="grid grid-cols-2 gap-3">
              {share.short ? <Button asChild className="h-12 text-base"><Link to="/my-account">Top up</Link></Button>
                : <Button className={share.state === "no" ? "col-span-2 h-12 text-base" : "h-12 text-base"} disabled={busy} onClick={() => answer(true)}>{share.state === "no" ? "Pay half after all" : "Yes, pay half"}</Button>}
              {share.state === "asked" && <Button variant="outline" className="h-12 text-base" disabled={busy} onClick={() => answer(false)}>No</Button>}
            </div>
          </div>}
          {failed && <p role="alert" className="font-medium text-destructive">{failed}</p>}
        </>}
        <Link to="/" className="block min-h-11 pt-2 text-center font-semibold text-primary underline underline-offset-4">Open the app</Link>
      </Card>
    </main>
  );
}
