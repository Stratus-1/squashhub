import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { notSaved } from "@/lib/friendly-error";
import { rpcExt } from "@/lib/supabase-ext";

/** A request to pay half of the court lights, as the database gives it (drizzle/migrations/0841). The booker pays until it is a yes. */
export type LightShare = {
  booking_id: string;
  /** The day, time and player it asks about. Send it back with the answer: a game that changed since is asked again. */ game: string;
  /** closed: seven days after the game. gone: cancelled, or someone else plays. */
  state: "asked" | "yes" | "no" | "closed" | "gone";
  club: string; booker: string | null; partner: string; court: string | null;
  date: string; start_time: string; end_time: string;
  over: boolean; /** The lights were paid by the booker already. */ charged: boolean;
  /** The other player's half: what it was, or about what it will be. */ half: number;
  last_day: string;
  /** Only for the other player: too little credit to say yes, and by how much. The private page does not say how much. */ short?: boolean; short_by?: number;
  currency: { currency_symbol: string; currency_code: string };
};
type LightShares = { asks: LightShare[]; always: { id: string; name: string }[]; };

const read = async <T,>(name: string, args: Record<string, unknown>) => {
  const { data, error } = await rpcExt(name, args);
  if (error) throw error;
  return data as T;
};

/** Undefined where the database does not know this yet: the screens then stay as they were. Any other failure counts as "not agreed". */
export const useLightShares = (memberId?: string | null) => {
  const { data, error } = useQuery({
    queryKey: ["light-shares", memberId], enabled: !!memberId, retry: false,
    staleTime: ({ state }) => (state.data as LightShares | null)?.asks.some((ask) => ask.short) ? 0 : 60_000, // topped up meanwhile: then yes is possible at once
    queryFn: () => read<LightShares | null>("my_light_shares", { _member_id: memberId }),
  });
  return data ?? (error && (error as { code?: string }).code !== "PGRST202" ? { asks: [], always: [] } as LightShares : undefined);
};

export const useBookingLightShare = (bookingId: string) => useQuery({
  queryKey: ["light-shares", "booking", bookingId], retry: false,
  queryFn: () => read<LightShare | null>("booking_light_share", { _booking_id: bookingId }),
}).data ?? undefined;

const useSave = <T,>(save: (value: T) => Promise<unknown>) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: save,
    onError: (error: Error) => {
      toast.error(notSaved(error, "Could not save your answer. Please try again."));
      for (const key of ["light-shares", "bookings", "my-bookings"]) void qc.invalidateQueries({ queryKey: [key] }); // changed, cancelled or answered elsewhere
    },
    // The half that moved shows on Account, and the booking says who pays.
    onSuccess: () => Promise.all(["light-shares", "bookings", "my-bookings", "notifications", "notifications-unread-count", "unread-notifications-modal", "credit-transactions", "member-journal-entries"].map((key) => qc.invalidateQueries({ queryKey: [key] }))),
  });
};
export const useAnswerLightShare = () => useSave(({ bookingId, game, yes, always = false }: { bookingId: string; game: string; yes: boolean; always?: boolean }) =>
  read<LightShare>("answer_light_share", { _booking_id: bookingId, _game: game, _yes: yes, _always: always }).then((now) => {
    if (now.game !== game) throw new Error("This booking has just changed. Look at the new time, then answer.");
    if (yes && now.short) throw new Error("You don’t have enough credit for your half. Top up first, then say yes.");
    if (now.state !== (yes ? "yes" : "no")) throw new Error("This can no longer be answered.");
  }));
export const useStopAlwaysSharing = (memberId: string) => useSave((withMemberId: string) => read("stop_light_share_always", { _member_id: memberId, _with_member_id: withMemberId }));
