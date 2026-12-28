import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Costs } from "@/components/MemberBookingDetails";
import { WindowMessages } from "@/components/WindowMessages";
import { useBookingArrival } from "@/hooks/use-booking-arrival";
import { useClubCurrency } from "@/hooks/use-currency";
import { supabase } from "@/integrations/supabase/client";
import { lightsCost, type EndGameCost } from "@/lib/bookings/end-game";
import { rpcExt } from "@/lib/supabase-ext";

const ask = async (bookingId: string, confirm: boolean) => {
  const { data, error } = await rpcExt("end_booking_game", { _booking_id: bookingId, _confirm: confirm });
  if (error) throw error;
  return data as EndGameCost;
};

/** At a club that checks arrivals: one more try to be seen, so a game that was played is no no-show. */
function AtTheClub() {
  const { checking, message, checkIn } = useBookingArrival();
  return <>
    <p>Are you at the club? Turn on your phone’s location and tap I’m here.</p>
    <div className="member-pilot-acts"><button type="button" disabled={checking} onClick={checkIn}>{checking ? "Checking…" : "I’m here"}</button></div>
    {message && <p className="is-warning">{message}</p>}
  </>;
}

/** "End game?", with what it costs. The booking ends now and the lights go off; it is not cancelled and stays on record. */
export function EndGameSheet({ bookingId, about, players, close, ended }: {
  bookingId: string; /** Which game: day, time and court. */ about: string; /** Who was not seen. */ players?: string;
  close: () => void; ended?: () => void;
}) {
  const queryClient = useQueryClient();
  const { format } = useClubCurrency();
  const money = (amount: number) => format(amount, 2);
  // Under the arrival check's own key, so being seen at the club refreshes the cost by itself.
  const { data: cost, error, refetch, isFetching } = useQuery({
    queryKey: ["my-arrival-bookings", "end-game", bookingId], queryFn: () => ask(bookingId, false), refetchInterval: 20_000, gcTime: 0, retry: 1,
  });
  const end = useMutation({
    mutationFn: async () => {
      const done = await ask(bookingId, true);
      if (!done.light_session_id || !done.may_switch_off) return { done };
      // The booking has ended: if this fails, the club's own schedule still switches the lights off within a minute.
      const { data } = await supabase.functions.invoke("court-lights", { body: { action: "terminate", session_id: done.light_session_id } }).catch(() => ({ data: null }));
      return { done, off: !!data?.result };
    },
    onSuccess: ({ done, off }) => {
      for (const key of ["bookings", "my-bookings", "my-active-light-sessions", "live-light-sessions", "booking-light-session", "credit-transactions", "my-arrival-bookings"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      const lights = lightsCost(done);
      toast.success(["Game ended.", lights && (off ? "The lights are off." : "The lights go off within a minute."),
        lights && lights.amount > 0 && `${money(lights.amount)} for ${lights.minutes} min.`,
        Number(done.penalty) > 0 && done.penalty_is_mine && `No-show penalty: ${money(Number(done.penalty))}.`].filter(Boolean).join(" "));
      ended?.();
      close();
    },
    onError: (problem: Error) => toast.error(problem?.message || "Could not end the game"),
  });

  const lights = cost && lightsCost(cost), penalty = Number(cost?.penalty) || 0;
  const rows: [string, string][] = [];
  if (lights && lights.amount > 0) rows.push([`Lights, ${lights.minutes} min${cost.lights_shared ? ", your half" : ""}`, money(lights.amount)]);
  if (penalty > 0) rows.push([cost?.penalty_is_mine ? "No-show penalty" : "No-show penalty, for who booked", money(penalty)]);
  if (rows.length > 1 && cost?.penalty_is_mine) rows.push(["Total", money(lights!.amount + penalty)]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !end.isPending && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="member-pilot-sheet-shade member-pilot-invites-shade" />
        <Dialog.Content className="member-pilot member-pilot-sheet member-pilot-invites" aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}>
          <div className="member-pilot-card">
            <div><Dialog.Title asChild><h2>End game?</h2></Dialog.Title><p>{about}</p></div>
            <Dialog.Close type="button" className="member-pilot-shut" aria-label="Close"><X aria-hidden /></Dialog.Close>
          </div>
          <div className="member-pilot-book">
            <div className="member-pilot-book-body" role="status">
              {error ? <>
                <p className="is-warning">{(error as Error).message || "Could not look up what this costs."}</p>
                <div className="member-pilot-acts"><button type="button" disabled={isFetching} onClick={() => refetch()}>{isFetching ? "One moment…" : "Try again"}</button></div>
              </> : !cost ? <p>One moment…</p>
                : cost.already ? <p>This game has already ended.</p>
                : <>
                  <p>{cost.no_show ? <><b>We didn’t see {players || "anyone"} at the club.</b> If you end the game now, it counts as a no-show.</>
                    : lights ? "The lights go off and your booking ends now." : "Your booking ends now."}</p>
                  {rows.length > 0 && <Costs rows={rows} />}
                  {cost.no_show && <AtTheClub />}
                </>}
            </div>
            <WindowMessages />
            <div className="member-pilot-book-foot">
              <button type="button" disabled={end.isPending} onClick={close}>{cost?.no_show ? "Go back" : "Keep playing"}</button>
              <button type="button" className="is-stop" disabled={!cost || !!cost.already || !!error || end.isPending} onClick={() => end.mutate()}>{end.isPending ? "One moment…" : "End game"}</button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
