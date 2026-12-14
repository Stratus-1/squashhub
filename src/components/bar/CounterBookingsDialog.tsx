import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarDays, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { closedDayReason, counterBookingDates, openCourtSlots, type CounterDay } from "@/lib/bookings/counter-bookings";

const db = supabase as any;
type Member = { id: string; display_name: string; member_number?: string | number | null };
type Upcoming = { id: string; date: string; start_time: string; end_time: string; court: string; with: string | null; late_fee: number; locked: boolean };
type State = { enabled: boolean; daysAhead?: number; today?: string };

const dayLabel = (iso: string) => format(parseISO(iso), "EEE d MMM");

function MemberSearch({ token, label, excludeId, onPick }: { token: string; label: string; excludeId?: string; onPick: (m: Member) => void }) {
  const [q, setQ] = useState("");
  const term = q.trim();
  const { data: found = [], isFetching } = useQuery({
    queryKey: ["counter-booking-member-search", token, term],
    queryFn: async () => {
      const { data, error } = await db.rpc("bar_counter_search_members", { _query: term, _token: token });
      if (error) throw error;
      return (data ?? []) as Member[];
    },
    enabled: term.length >= 2,
    staleTime: 30_000,
  });
  return (
    <div className="space-y-1">
      <Input aria-label={label} placeholder={label} value={q} onChange={(e) => setQ(e.target.value)} />
      {term.length >= 2 && (
        <div className="max-h-40 overflow-y-auto rounded-md border">
          {isFetching && !found.length && <p className="p-2 text-xs text-muted-foreground">Searching…</p>}
          {!isFetching && !found.filter((m) => m.id !== excludeId).length && <p className="p-2 text-xs text-muted-foreground">No member found.</p>}
          {found.filter((m) => m.id !== excludeId).map((m) => (
            <button key={m.id} type="button" className="block w-full px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { onPick(m); setQ(""); }}>
              {m.display_name}{m.member_number != null && m.member_number !== "" ? <span className="text-muted-foreground"> · #{m.member_number}</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CounterBookingsDialog({ token, operator, state, onClose }: { token: string; operator: string; state: State; onClose: () => void }) {
  const qc = useQueryClient();
  const dates = counterBookingDates(state.today || "", state.daysAhead ?? 7);
  const [member, setMember] = useState<Member | null>(null);
  const [opponent, setOpponent] = useState<Member | null>(null);
  const [date, setDate] = useState(dates[0] || "");
  const [busy, setBusy] = useState(false);

  const upcoming = useQuery({
    queryKey: ["counter-member-bookings", token, member?.id],
    queryFn: async () => {
      const { data, error } = await db.rpc("bar_counter_member_bookings", { _token: token, _member_id: member!.id });
      if (error) throw error;
      return (data ?? []) as Upcoming[];
    },
    enabled: !!member,
  });
  const day = useQuery({
    queryKey: ["counter-booking-day", token, member?.id, date],
    queryFn: async () => {
      const { data, error } = await db.rpc("bar_counter_booking_day", { _token: token, _member_id: member!.id, _date: date });
      if (error) throw error;
      return data as CounterDay;
    },
    enabled: !!member && !!date,
  });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["counter-member-bookings"] }),
    qc.invalidateQueries({ queryKey: ["counter-booking-day"] }),
    qc.invalidateQueries({ queryKey: ["bookings"] }),
  ]);

  async function book(courtId: number, courtName: string, time: string) {
    if (!member || busy) return;
    const who = opponent ? `${member.display_name} v ${opponent.display_name}` : member.display_name;
    if (!window.confirm(`Book ${courtName} on ${dayLabel(date)} at ${time} for ${who}?\n\nThe booking is in ${member.display_name}'s name and on their account.`)) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("bar_counter_book_for_member", {
        _token: token, _member_id: member.id, _court_id: courtId, _date: date, _start_time: time, _opponent_member_id: opponent?.id ?? null,
      });
      if (error) throw error;
      toast.success(`Booked ${courtName}, ${dayLabel(date)} ${time} for ${member.display_name}`);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message || "Could not make the booking");
    } finally { setBusy(false); }
  }

  async function cancel(b: Upcoming) {
    if (!member || busy) return;
    const fee = Number(b.late_fee || 0);
    const note = fee > 0 ? `\n\nThis is a late cancellation: a fee of ${fee} goes on the account of the member who made the booking.` : "";
    if (!window.confirm(`Cancel ${b.court} on ${dayLabel(b.date)} at ${b.start_time} for ${member.display_name}?${note}`)) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("bar_counter_cancel_member_booking", { _token: token, _member_id: member.id, _booking_id: b.id });
      if (error) throw error;
      toast.success("Booking cancelled");
      await refresh();
    } catch (e: any) {
      toast.error(e?.message || "Could not cancel the booking");
    } finally { setBusy(false); }
  }

  const open = openCourtSlots(day.data);
  const closedWhy = closedDayReason(day.data);

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Court bookings for a member</DialogTitle>
          <DialogDescription>Serving: {operator}. Bookings are made in the member's name; their own limits and account apply.</DialogDescription>
        </DialogHeader>

        {!member ? (
          <MemberSearch token={token} label="Find the member (name or number)" onPick={(m) => { setMember(m); setOpponent(null); }} />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="text-sm font-medium">{member.display_name}</span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setMember(null); setOpponent(null); }}>Change member</Button>
            </div>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Upcoming bookings</h3>
              {upcoming.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
              {upcoming.error && <p className="text-xs text-destructive">{(upcoming.error as any)?.message}</p>}
              {upcoming.data && !upcoming.data.length && <p className="text-xs text-muted-foreground">No upcoming court bookings.</p>}
              {(upcoming.data ?? []).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 border-b py-1.5">
                  <span className="text-sm min-w-0">
                    {dayLabel(b.date)} · {b.start_time}–{b.end_time} · {b.court}
                    {b.with ? <span className="text-muted-foreground"> · with {b.with}</span> : null}
                  </span>
                  {b.locked
                    ? <span className="text-[11px] text-muted-foreground shrink-0">Too late to cancel</span>
                    : <Button size="sm" variant="destructive" className="shrink-0" disabled={busy} onClick={() => cancel(b)}>Cancel</Button>}
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Book a court</h3>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Day">
                {dates.map((d) => (
                  <Button key={d} size="sm" variant={d === date ? "default" : "outline"} aria-pressed={d === date} onClick={() => setDate(d)}>{dayLabel(d)}</Button>
                ))}
              </div>
              {opponent ? (
                <div className="flex items-center justify-between gap-2 rounded-md border p-2">
                  <span className="text-sm">Opponent: <span className="font-medium">{opponent.display_name}</span></span>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remove opponent" onClick={() => setOpponent(null)}><X className="h-4 w-4" /></Button>
                </div>
              ) : (
                <MemberSearch token={token} label="Opponent (optional): name or number" excludeId={member.id} onPick={setOpponent} />
              )}
              {day.isLoading && <p className="text-xs text-muted-foreground">Loading open slots…</p>}
              {day.error && <p className="text-xs text-destructive">{(day.error as any)?.message}</p>}
              {day.data && !open.length && <p className="text-xs text-muted-foreground">{closedWhy ? `Nothing to book on this day: ${closedWhy}.` : "No open slots on this day."}</p>}
              {open.map((c) => (
                <div key={c.courtId} className="space-y-1">
                  <p className="text-xs font-medium">{c.name}</p>
                  <div className="flex flex-wrap gap-1">
                    {c.times.map((t) => (
                      <Button key={t} size="sm" variant="outline" className="h-7 px-2 text-xs tabular-nums" disabled={busy} onClick={() => book(c.courtId, c.name, t)}>{t}</Button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
        {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Working…</p>}
      </DialogContent>
    </Dialog>
  );
}

/** Counter shortcut: shown only when the club switched court bookings at the counter on. */
export function CounterBookingsButton({ token, operator }: { token: string; operator: string }) {
  const [open, setOpen] = useState(false);
  const { data: state } = useQuery({
    queryKey: ["counter-bookings-state", token],
    queryFn: async () => {
      const { data, error } = await db.rpc("bar_counter_bookings_state", { _token: token });
      if (error) return { enabled: false } as State;
      return (data ?? { enabled: false }) as State;
    },
    enabled: !!token,
    staleTime: 60_000,
  });
  if (!state?.enabled) return null;
  return (
    <>
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen(true)}><CalendarDays className="h-4 w-4" />Court bookings</Button>
      {open && <CounterBookingsDialog key={token} token={token} operator={operator} state={state} onClose={() => setOpen(false)} />}
    </>
  );
}
