import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ArrowLeft, CalendarDays, CheckCircle2, Info, Loader2, LogOut, Users, X } from "lucide-react";
import { toast } from "sonner";
import { rpcExt } from "@/lib/supabase-ext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { BookingMessageChoices } from "@/components/BookingMessageChoices";
import { courtSlotMinutes, isQuickBooking, quickBookingChoices, type MessageChoices, type MessageOptions } from "@/lib/bookings/message-choices";
import { closedDayReason, counterBookingDates, openCourtSlots, type CounterDay } from "@/lib/bookings/counter-bookings";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import CourtsDisplay from "./CourtsDisplay";
import { MemberCourtsGrid } from "@/components/MemberCourtsDay";
import { courtDay, type DayBooking } from "@/lib/bookings/court-day";
import { toMin, toHHMM } from "@/lib/peak-hours";
import { isSlotInProgress } from "@/lib/bookings/light-fee-display";

type Session = { token: string; name: string; hasLogin: boolean; daysAhead: number; today: string };
type Partner = { id: string; display_name: string };
type Upcoming = { id: string; date: string; start_time: string; end_time: string; court: string; with: string | null; late_fee: number; locked: boolean };

const errorMessage = (error: unknown) => error && typeof error === "object" && "message" in error ? String(error.message ?? "") : "";
const CREDIT_BLOCK_MESSAGE = "Your available credit is too low to book. Please go to My Account in the SquashHub app and top up.";
const CREDIT_GRACE_MESSAGE = "Your credit is too low to make a booking. We will allow it this time, but please top up your account for future bookings. This is your first and last grace booking.";
const CREDIT_GRACE_USED_MESSAGE = "Your one-time grace booking has been used. Please top up your account before making another booking.";
const dayLabel = (iso: string) => format(parseISO(iso), "EEE d MMM");

function PartnerSearch({ token, onPick }: { token: string; onPick: (m: Partner) => void }) {
  const [q, setQ] = useState("");
  const term = q.trim();
  const { data: found = [], isFetching } = useQuery({
    queryKey: ["court-qr-partner-search", token, term],
    queryFn: async () => {
      const { data, error } = await rpcExt("court_qr_booking_search", { _token: token, _query: term });
      if (error) throw error;
      return (data ?? []) as Partner[];
    },
    enabled: term.length >= 2,
    staleTime: 30_000,
  });
  return (
    <div className="space-y-1">
      <Input id="court-qr-partner" aria-describedby="court-qr-partner-help" placeholder="Search for your partner" className="h-11 border-accent/60 bg-background text-base" value={q} onChange={(e) => setQ(e.target.value)} />
      {term.length >= 2 && (
        <div className="max-h-40 overflow-y-auto rounded-md border">
          {isFetching && !found.length && <p className="p-2 text-xs text-muted-foreground">Searching…</p>}
          {!isFetching && !found.length && <p className="p-2 text-xs text-muted-foreground">No member found.</p>}
          {found.map((m) => (
            <button key={m.id} type="button" className="block w-full px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => { onPick(m); setQ(""); }}>{m.display_name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function SignIn({ displayToken, onDone }: { displayToken: string; onDone: (s: Session) => void }) {
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [showKeypad, setShowKeypad] = useState(true);
  const [keypadField, setKeypadField] = useState<"number" | "code">("number");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const { data, error: err } = await rpcExt("court_qr_booking_sign_in", { _display_token: displayToken, _member_number: number.trim(), _code: code });
      if (err) throw err;
      if (!data?.ok) { setError(data?.error || "Member number or password is not correct"); setCode(""); return; }
      onDone({ token: data.token, name: data.name, hasLogin: !!data.hasLogin, daysAhead: Number(data.daysAhead ?? 7), today: String(data.today) });
    } catch (e2: unknown) {
      setError(errorMessage(e2) || "Could not sign in");
    } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="court-qr-sign-in space-y-3 lg:mx-auto lg:max-w-xl">
      <div role="group" aria-label="Sign-in details" className="space-y-4 rounded-xl border border-border bg-card p-4 lg:space-y-2 lg:p-3">
        <div className="grid grid-cols-[80px_1fr] items-center gap-2 lg:grid-cols-[112px_80px_1fr]">
          <Label htmlFor="court-qr-number" className="col-span-2 lg:col-span-1 lg:whitespace-nowrap">Member number</Label>
          <Input id="court-qr-number" aria-describedby="court-qr-number-help" className="h-9 w-20 px-2 lg:h-8" autoComplete="off" inputMode="text" value={number} onFocus={() => setKeypadField("number")} onChange={(e) => setNumber(e.target.value)} />
          <p id="court-qr-number-help" className="text-sm font-semibold text-accent">Your old Court Manager number, or find it in your SquashHub app.</p>
        </div>
        <div className="grid grid-cols-[80px_1fr] items-center gap-2 lg:grid-cols-[112px_80px_1fr]">
          <Label htmlFor="court-qr-code" className="col-span-2 lg:col-span-1">Password</Label>
          <Input id="court-qr-code" aria-describedby="court-qr-code-help" className="h-9 w-20 px-2 lg:h-8" type="password" autoComplete="off" inputMode="numeric" maxLength={4} value={code} onFocus={() => setKeypadField("code")}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <p id="court-qr-code-help" className="text-sm font-semibold text-accent">Last four digits of your cell number.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full lg:h-8" disabled={busy || !number.trim() || code.length !== 4}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Log in"}
        </Button>
        <p className="text-xs text-muted-foreground">This login is for court bookings only. Your account and payments are in the SquashHub app.</p>
      </div>
      <div className="hidden rounded-xl border border-border bg-card p-2 lg:block [@media(pointer:coarse)]:hidden">
        <Button type="button" variant="outline" className="h-7 w-full text-xs" aria-expanded={showKeypad} aria-controls="court-qr-keypad" onClick={() => setShowKeypad((shown) => !shown)}>
          {showKeypad ? "Hide number keypad" : "Show number keypad"}
        </Button>
        {showKeypad && (
          <div id="court-qr-keypad" role="group" aria-label="Number keypad" className="mt-2 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <Button type="button" variant={keypadField === "number" ? "default" : "outline"} className="h-8 px-2 text-xs" aria-pressed={keypadField === "number"} onClick={() => setKeypadField("number")}>Enter member number</Button>
              <Button type="button" variant={keypadField === "code" ? "default" : "outline"} className="h-8 px-2 text-xs" aria-pressed={keypadField === "code"} onClick={() => setKeypadField("code")}>Enter password</Button>
            </div>
            <p className="text-xs text-muted-foreground">Entering {keypadField === "number" ? "member number" : "password"}. Click the numbers below.</p>
            <div className="grid grid-cols-3 gap-1.5">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "delete"].map((key) => (
                <Button key={key} type="button" variant="outline" className="h-9 bg-background text-base" disabled={busy} aria-label={key === "clear" ? "Clear entry" : key === "delete" ? "Delete last digit" : key}
                  onClick={() => {
                    const update = (value: string) => key === "clear" ? "" : key === "delete" ? value.slice(0, -1) : value + key;
                    if (keypadField === "number") setNumber(update);
                    else setCode((value) => update(value).slice(0, 4));
                  }}>
                  {key === "clear" ? "Clear" : key === "delete" ? "⌫" : key}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

type Picked = { courtId: number; time: string };
type QrDay = CounterDay & { rules?: { soloAllowed: boolean }; account?: { balance: number; availableToSpend: number; bookingAllowed: boolean; currency: string; creditRequired?: boolean; freeLights?: boolean; graceAvailable?: boolean; graceUsed?: boolean } };

type Ask = { title: string; body: string; confirm: string; run: () => Promise<void> };
const RETURN_SECONDS = 5;

function BookingPanel({ displayToken, session, picked, manageTime, targetDate, onSignOut, onBooked }: { displayToken: string; session: Session; picked: Picked | null; manageTime: string | null; targetDate: string | null; onSignOut: () => void; onBooked: () => void }) {
  const qc = useQueryClient();
  const token = session.token;
  const dates = counterBookingDates(session.today, session.daysAhead);
  // The day chosen on the court schedule; today when none was chosen. A day beyond this member's booking window is never offered.
  const pickedDay = targetDate ?? session.today;
  const tooFar = !dates.includes(pickedDay);
  const [date, setDate] = useState(tooFar ? dates[0] || "" : pickedDay);
  const [partner, setPartner] = useState<Partner | null>(null);
  const [shareLightFees, setShareLightFees] = useState(true);
  const [messageChoices, setMessageChoices] = useState<MessageChoices | null>(null);
  const [displayNow, setDisplayNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setDisplayNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const messageOptions = useQuery({ queryKey: ["court-qr-message-options", token], queryFn: async () => { const { data, error } = await rpcExt("booking_message_options", { _club: null, _qr_token: token }); if (error) throw error; return data as MessageOptions; }, retry: false });
  const pickPartner = (member: Partner) => { setPartner(member); setShareLightFees(true); };
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const notify = (text: string, error = false) => setFeedback({ text, error });
  // On-page confirmation: a browser pop-up can be blocked silently, leaving the member thinking he booked.
  const [ask, setAsk] = useState<Ask | null>(null);
  const [changing, setChanging] = useState<Upcoming | null>(null);
  const changes = useQuery({
    queryKey: ["court-qr-change-options", token, changing?.id],
    enabled: !!changing,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpcExt("court_qr_booking_change_options", { _token: token, _booking_id: changing!.id });
      if (error) throw error;
      return data as { courtId: number; courts: Array<{ id: number; name: string }> };
    },
  });
  const courtChange = useMutation({
    mutationFn: async (args: { bookingId: string; courtId: number; fromCourt: number }) => {
      const { error } = await rpcExt("court_qr_booking_change_court", { _token: token, _booking_id: args.bookingId, _court_id: args.courtId, _from_court_id: args.fromCourt });
      if (error) throw error;
    },
  });
  // After a booking: confirm it, then log out and return to the schedule by itself.
  const [done, setDone] = useState<string | null>(null);
  const [doneGrace, setDoneGrace] = useState(false);
  const [left, setLeft] = useState(RETURN_SECONDS);
  useEffect(() => {
    if (!done) return;
    if (left <= 0) { onBooked(); return; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [done, left, onBooked]);
  const expired = (e: unknown) => { if (/sign in again/i.test(errorMessage(e) || "")) { toast.error("Please log in again"); onSignOut(); return true; } return false; };

  const upcoming = useQuery({
    queryKey: ["court-qr-mine", token],
    queryFn: async () => { const { data, error } = await rpcExt("court_qr_booking_mine", { _token: token }); if (error) throw error; return (data ?? []) as Upcoming[]; },
  });
  const day = useQuery({
    queryKey: ["court-qr-day", token, date],
    queryFn: async () => { const { data, error } = await rpcExt("court_qr_booking_day", { _token: token, _date: date }); if (error) throw error; return data as QrDay; },
    enabled: !!date,
  });
  // Labels come only from the same public board already visible behind this window.
  const board = useQuery({
    queryKey: ["courts-display", displayToken, date],
    queryFn: async () => {
      const { data, error } = await rpcExt("court_display_board", { _token: displayToken, _date: date });
      if (error) throw error;
      return data as { club: object; bookings: Array<{ court_id: number; start: string; end: string; label: string }> } | null;
    },
    enabled: !!date,
  });
  const slotMinutes = courtSlotMinutes((day.data?.courts ?? []).flatMap(c => (c.slots ?? []).map(s => s.startTime)));
  const startedSlotExplanation = "This slot has already started. Light fees are pro rata for the minutes used, based on the normal per-slot rate.";
  const pickedSlotStarted = !!picked && isSlotInProgress(date, picked.time, slotMinutes, displayNow);
  const quickBooking = !!picked && date === pickedDay && isQuickBooking(date, picked.time, slotMinutes);
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["court-qr-mine"] }),
    qc.invalidateQueries({ queryKey: ["court-qr-day"] }),
    qc.invalidateQueries({ queryKey: ["courts-display"] }),
    qc.invalidateQueries({ queryKey: ["court-qr-change-options"] }),
  ]);

  function changeCourt(b: Upcoming, court: { id: number; name: string }) {
    if (busy || !changes.data) return;
    const fromCourt = changes.data.courtId;
    setAsk({
      title: `Change ${b.court} to ${court.name}?`,
      body: `${dayLabel(b.date)} · ${b.start_time}–${b.end_time}. Players and time stay unchanged. If the lights are on, the automatic controller will switch off the old court and switch on the new court. This can take about a minute and requires a working light connection.`,
      confirm: "Confirm court change",
      run: async () => {
        setBusy(true);
        try {
          await courtChange.mutateAsync({ bookingId: b.id, courtId: court.id, fromCourt });
          setChanging(null);
          notify(`Booking changed to ${court.name}. Time unchanged.`);
          await refresh();
        } catch (e: unknown) {
          if (!expired(e)) notify(errorMessage(e) || "Court change failed. Your original booking is unchanged.", true);
          await refresh();
        } finally { setBusy(false); }
      },
    });
  }

  function book(courtId: number, courtName: string, time: string) {
    if (busy) return;
    // The shared server writer refuses this too; never let a stale screen open the confirmation.
    if (day.data?.account?.bookingAllowed === false && day.data.account.graceAvailable !== true) {
      notify(CREDIT_BLOCK_MESSAGE, true);
      return;
    }
    if (!partner && day.data?.rules?.soloAllowed === false) {
      notify("Select a partner. Your club does not allow solo bookings for your membership type.", true);
      return;
    }
    const who = partner ? ` with ${partner.display_name}` : "";
    const bookDate = date, opponentId = partner?.id ?? null;
    const sharing = !!partner && shareLightFees;
    setAsk({
      title: `Book ${courtName} on ${dayLabel(bookDate)} at ${time}${who}?`,
      body: [
        isSlotInProgress(bookDate, time, slotMinutes) ? startedSlotExplanation : "",
        sharing ? "The booking is in your name. You pay the full light fee until your partner agrees to share it; then each player pays half at their own membership rate." : isSlotInProgress(bookDate, time, slotMinutes) ? "The booking is in your name. You pay the pro-rata light fee at your membership rate." : "The booking is in your name. You pay the full light fee at your membership rate.",
        day.data?.account?.freeLights ? "Your free court-light allowance still applies." : "",
        day.data?.account?.graceAvailable ? CREDIT_GRACE_MESSAGE : "",
      ].filter(Boolean).join(" "),
      confirm: "Confirm booking",
      run: async () => {
        setBusy(true);
        try {
          const { data, error } = await rpcExt("court_qr_booking_book", { _token: token, _court_id: courtId, _date: bookDate, _start_time: time, _opponent_member_id: opponentId, _share_light_fees: sharing, ...(isQuickBooking(bookDate, time, slotMinutes) ? { _message_choices: quickBookingChoices() } : messageOptions.data && messageChoices ? { _message_choices: messageChoices } : {}) });
          if (error) throw error;
          if (!data?.bookingId) throw new Error("The booking was not saved. Please try again.");
          await refresh();
          setLeft(RETURN_SECONDS);
          setDoneGrace(data?.graceUsed === true);
          setDone(`${courtName}, ${dayLabel(bookDate)} at ${time}${who}`);
        } catch (e: unknown) { if (!expired(e)) notify(errorMessage(e) || "Could not make the booking", true); }
        finally { setBusy(false); }
      },
    });
  }

  function cancel(b: Upcoming) {
    if (busy) return;
    const fee = Number(b.late_fee || 0);
    setAsk({
      title: `Cancel ${b.court} on ${dayLabel(b.date)} at ${b.start_time}?`,
      body: fee > 0 ? `This is a late cancellation: a fee of ${fee} goes on the account of the member who made the booking.` : "The slot opens up for other members.",
      confirm: "Cancel booking",
      run: async () => {
        setBusy(true);
        try {
          const { error } = await rpcExt("court_qr_booking_cancel", { _token: token, _booking_id: b.id });
          if (error) throw error;
          notify("Booking cancelled");
          await refresh();
        } catch (e: unknown) { if (!expired(e)) notify(errorMessage(e) || "Could not cancel the booking", true); }
        finally { setBusy(false); }
      },
    });
  }

  const open = openCourtSlots(day.data);
  const closedWhy = closedDayReason(day.data);
  const creditBlocked = day.data?.account?.bookingAllowed === false && day.data.account.graceAvailable !== true;
  // The slot tapped on the court schedule (today only), offered first when the member may book it.
  const pickedCourt = picked && date === pickedDay ? open.find((c) => c.courtId === picked.courtId) : undefined;
  const pickedOpen = !!pickedCourt && pickedCourt.times.includes(picked!.time);
  // The booking tapped on the court schedule: only the member's own booking at that time today can be changed.
  const isTapped = (b: Upcoming) => !!manageTime && b.date === pickedDay && b.start_time === manageTime;
  const tappedNotMine = !!manageTime && !!upcoming.data && !upcoming.data.some(isTapped);
  const sessionGone = [upcoming.error, day.error, changes.error].some((e) => /sign in again/i.test(errorMessage(e) || ""));
  useEffect(() => { if (sessionGone) onSignOut(); }, [sessionGone, onSignOut]);

  const scheduleCourts = (day.data?.courts ?? []).map(c => ({ id: Number(c.courtId), name: day.data?.courtNames?.[String(c.courtId)] || `Court ${c.courtId}` }));
  const scheduleRows = [...new Set((day.data?.courts ?? []).flatMap(c => (c.slots ?? []).map(slot => slot.startTime)))].sort();
  const scheduleBookings: DayBooking[] = (day.data?.courts ?? []).flatMap(c => (c.slots ?? []).filter(slot => !slot.available).map(slot => {
    const publicBooking = board.data?.bookings?.find(b => b.court_id === Number(c.courtId) && toMin(b.start) < toMin(slot.startTime) + slotMinutes && toMin(b.end) > toMin(slot.startTime));
    return { id: `unavailable-${c.courtId}-${slot.startTime}`, court_id: Number(c.courtId), start_time: slot.startTime,
      end_time: toHHMM(toMin(slot.startTime) + slotMinutes), player_name: publicBooking?.label,
      is_blocked: !publicBooking, block_reason: publicBooking ? undefined : slot.reason || "Not available" };
  }));
  const schedule = courtDay({ rows: scheduleRows, cell: (courtId, time) => day.data?.courts?.some(c => Number(c.courtId) === courtId && c.slots?.some(slot => slot.startTime === time)) ? slotMinutes : null }, scheduleCourts.map(c => c.id), scheduleBookings);

  // Confirmation replaces the long form, so its buttons can never be above the scroll position.
  if (ask) return (
    <section aria-label="Confirm booking action" className="space-y-3 rounded-lg border border-accent/60 bg-accent/10 p-3">
      <h2 className="font-bold">{ask.title}</h2><p className="text-sm">{ask.body}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setAsk(null)}>Not now</Button>
        <Button disabled={busy} onClick={() => { const a = ask; setFeedback(null); void a.run().finally(() => setAsk(null)); }}>{busy ? "Working…" : ask.confirm}</Button>
      </div>
    </section>
  );

  if (done) return (
    <div role="status" className="space-y-3 rounded-xl border-2 border-success/60 bg-success/10 p-4 text-center">
      <CheckCircle2 aria-hidden className="mx-auto h-10 w-10 text-success" />
      <p className="text-lg font-extrabold">Booking made</p>
      <p className="text-sm font-semibold">{done}</p>
      {doneGrace && <p className="text-sm font-semibold text-accent">{CREDIT_GRACE_USED_MESSAGE}</p>}
      <p className="text-sm text-muted-foreground">Logging you out and returning to the court schedule in {left} {left === 1 ? "second" : "seconds"}…</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onBooked}>Back to court schedule now</Button>
        <Button variant="outline" onClick={() => { setDone(null); setDoneGrace(false); }}>Make another booking</Button>
      </div>
    </div>
  );

  return (
    <div className="member-pilot-book-body space-y-5 !overflow-visible !p-0">
      {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "is-warning" : "rounded-lg border border-accent/50 bg-accent/10 p-3 text-sm"}>{feedback.text}</p>}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
        <span className="min-w-0 truncate text-sm font-semibold">{session.name}</span>
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5" disabled={busy} onClick={onSignOut}><LogOut className="h-4 w-4" /> Log out</Button>
      </div>

      {day.data?.account && (
        <div className="space-y-1 rounded-md border border-border bg-card p-3 text-sm">
          <p>Member account balance: <span className={Number(day.data.account.balance) >= 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
            {new Intl.NumberFormat("en-ZA", { style: "currency", currency: day.data.account.currency }).format(Number(day.data.account.balance))}
            {Number(day.data.account.balance) >= 0 ? " credit" : " owing"}
          </span></p>
          {day.data.account.bookingAllowed && day.data.account.creditRequired === false && (
            <p className="font-semibold text-success">{day.data.account.freeLights ? "Your court lights are free, so you can book without credit." : "You can book without credit."}</p>
          )}
          {day.data.account.graceAvailable && <p role="alert" className="font-semibold text-accent">{CREDIT_GRACE_MESSAGE}</p>}
          {creditBlocked && <p role="alert" className="text-destructive">{day.data.account.graceUsed ? `${CREDIT_GRACE_USED_MESSAGE} ` : ""}{CREDIT_BLOCK_MESSAGE}</p>}
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Your upcoming bookings</h2>
        {upcoming.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
        {upcoming.error && !sessionGone && <p className="text-xs text-destructive">{errorMessage(upcoming.error)}</p>}
        {tappedNotMine && <p role="alert" className="rounded-md border border-accent/60 bg-accent/10 p-2 text-sm">The booking at {manageTime} is not in your name, so it cannot be changed or cancelled here.</p>}
        {upcoming.data && !upcoming.data.length && <p className="text-xs text-muted-foreground">No upcoming court bookings.</p>}
        {(upcoming.data ?? []).map((b) => (
          <div key={b.id} className={`flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 ${isTapped(b) ? "rounded-md border-2 border-accent bg-accent/10 px-2" : ""}`}>
            <span className="min-w-0 text-sm">
              {dayLabel(b.date)} · {b.start_time}–{b.end_time} · {b.court}
              {b.with ? <span className="text-muted-foreground"> · with {b.with}</span> : null}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setChanging(b)}>Change court</Button>
            {b.locked
              ? <span className="shrink-0 text-[11px] text-muted-foreground">Too late to cancel</span>
              : <Button size="sm" variant="destructive" className="shrink-0" disabled={busy} onClick={() => cancel(b)}>Cancel</Button>}
            </div>
          </div>
        ))}
        {changing && (
          <div className="space-y-2 rounded-lg border border-accent/60 bg-accent/10 p-3" role="region" aria-label="Change court">
            <p className="text-sm font-semibold">Change {changing.court} · {dayLabel(changing.date)} · {changing.start_time}–{changing.end_time}</p>
            <p className="text-xs text-muted-foreground">Choose another available court. Your time and players stay unchanged.</p>
            {changes.isFetching && <p className="text-sm">Checking available courts…</p>}
            {changes.error && <p role="alert" className="text-sm text-destructive">{errorMessage(changes.error)}</p>}
            {!changes.isFetching && changes.data?.courts.length === 0 && <p className="text-sm">No other court is available for this booking under the club’s rules.</p>}
            <div className="flex flex-wrap gap-2">
              {(changes.data?.courts ?? []).map((c) => <Button key={c.id} size="sm" disabled={busy || changes.isFetching} onClick={() => changeCourt(changing, c)}>Move to {c.name}</Button>)}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setChanging(null)}>Keep current court</Button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Book a court</h2>
        <div className="space-y-2 rounded-xl border-2 border-accent/60 bg-accent/10 p-3">
          <Label htmlFor={partner ? undefined : "court-qr-partner"} className="flex items-center gap-2 text-base font-bold">
            <Users aria-hidden className="h-5 w-5 text-accent" /> Who are you playing with?
          </Label>
          <p id="court-qr-partner-help" className="text-sm text-foreground">
            {day.data?.rules ? (day.data.rules.soloAllowed ? "Solo bookings are allowed by your club for your membership type." : "Select a partner. Your club does not allow solo bookings for your membership type.") : "Select your partner before booking a slot. Checking your club’s solo-booking rules…"}
            {day.data?.rules && <TooltipProvider delayDuration={0}><Tooltip><TooltipTrigger asChild>
              <button type="button" aria-label="Solo booking information" className="ml-2 inline-flex align-middle text-accent"><Info className="h-4 w-4" /></button>
            </TooltipTrigger><TooltipContent className="max-w-xs">{day.data.rules.soloAllowed ? "Solo bookings are allowed by your club for your membership type. You pay the full light fee when booking alone." : "Your club requires a partner for your membership type. Select an active club member before booking."}</TooltipContent></Tooltip></TooltipProvider>}
          </p>
          <p className="text-sm font-medium text-accent">Select your partner (opponent) to share the light fees. Sharing is ticked automatically; untick it if you want to pay the full fee.</p>
          {partner ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background p-2">
              <span className="text-sm">Selected partner: <span className="font-semibold">{partner.display_name}</span></span>
              <Button size="sm" variant="outline" className="shrink-0 gap-1" aria-label="Remove partner" onClick={() => setPartner(null)}><X className="h-4 w-4" /> Change</Button>
            </div>
          ) : <PartnerSearch token={token} onPick={pickPartner} />}
          <div className="space-y-1 border-t border-accent/30 pt-3">
            <div className="flex items-center gap-2">
              <Checkbox id="court-qr-share-fees" checked={!!partner && shareLightFees} disabled={!partner || busy} onCheckedChange={(checked) => setShareLightFees(checked === true)} />
              <Label htmlFor="court-qr-share-fees">Share light fees</Label>
            </div>
            <p className="text-xs text-muted-foreground">{partner && shareLightFees ? "We ask your partner. Once they say yes, each player pays half at their own membership rate. Until then you pay the full light fee." : partner ? "I’ll pay the full light fee (not sharing)." : "I’ll pay. Select a member partner to share light fees."}</p>
          </div>
        </div>
        {!quickBooking && messageOptions.data && <BookingMessageChoices options={messageOptions.data} value={messageChoices} onChange={setMessageChoices} players={partner ? 2 : 1} disabled={busy} />}
        {!quickBooking && messageOptions.isError && <p className="text-xs text-destructive">Message options could not load. Your club’s usual booking messages will apply.</p>}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Day">
          {dates.map((d) => (
            <Button key={d} size="sm" variant={d === date ? "default" : "outline"} aria-pressed={d === date} onClick={() => setDate(d)}>{dayLabel(d)}</Button>
          ))}
        </div>
        {picked && tooFar && <p role="status" className="rounded-md border border-border p-3 text-sm">You cannot book as far ahead as {dayLabel(pickedDay)} yet. Choose one of the days above.</p>}
        {picked && date === pickedDay && day.data && (
          pickedOpen ? (
            <div className="space-y-2 rounded-md border border-accent/60 bg-accent/10 p-3">
              <p className="text-sm">You chose <span className="font-semibold">{pickedCourt!.name} at {picked.time}</span> {pickedDay === session.today ? "today" : `on ${dayLabel(pickedDay)}`}. <span className="font-semibold">It is not booked yet</span> — press the button below to book it.</p>
              {pickedSlotStarted && <p className="text-sm font-semibold text-accent">{startedSlotExplanation}{day.data.account?.freeLights ? " Your free court-light allowance still applies." : ""}</p>}
              <Button className="w-full" disabled={busy || creditBlocked} onClick={() => book(pickedCourt!.courtId, pickedCourt!.name, picked.time)}>Book {pickedCourt!.name} at {picked.time}</Button>
            </div>
          ) : (
            <p role="status" className="rounded-md border border-border p-3 text-sm">The slot you chose ({picked.time}) cannot be booked{closedWhy ? `: ${closedWhy}` : ""}. Choose another slot below.</p>
          )
        )}
        {day.isLoading && <p className="text-xs text-muted-foreground">Loading open slots…</p>}
        {day.error && !sessionGone && <p className="text-xs text-destructive">{errorMessage(day.error)}</p>}
        {day.data && !open.length && <p className="text-xs text-muted-foreground">{closedWhy ? `Nothing to book on this day: ${closedWhy}.` : "No open slots on this day."}</p>}
        {day.data && <section aria-label="Choose from the court schedule">
          <MemberCourtsGrid day={parseISO(date)} club={board.data?.club ?? {}} courts={scheduleCourts} courtDays={schedule}
            rows={scheduleRows} slotMinutes={slotMinutes} watches={[]} nowMinutes={-1} freeDisabled={creditBlocked}
            hint="Tap a free court time to book. Taken times show the court schedule."
            describe={booking => booking.player_name || booking.block_reason || "Not available"}
            onFree={(courtId, time) => { if (!busy) book(courtId, scheduleCourts.find(c => c.id === courtId)!.name, time); }}
            onBooking={booking => {
              if (busy) return;
              const own = upcoming.data?.find(b => b.date === date && b.start_time === booking.start_time && b.court === scheduleCourts.find(c => c.id === booking.court_id)?.name);
              if (own) setChanging(own);
              else notify(booking.player_name ? "This booking is not in your name. Choose a free court time." : String(booking.block_reason));
            }} />
        </section>}
        {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Working…</p>}
      </section>
    </div>
  );
}

/** Court display QR page → "Make a booking": member number + last four cell digits, court bookings only. */
export default function CourtQrBooking() {
  const { token = "" } = useParams();
  const [session, setSession] = useState<Session | null>(null);
  const [params] = useSearchParams();
  const courtId = Number(params.get("court"));
  const time = params.get("time") || "";
  const validTime = /^\d{2}:\d{2}$/.test(time);
  // "manage" = the member tapped an existing booking on the schedule; he logs in again before changing it.
  const manageTime = params.get("manage") === "1" && validTime ? time : null;
  const dateParam = params.get("date");
  const targetDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;
  const onDay = targetDate ? ` on ${dayLabel(targetDate)}` : "";
  const picked: Picked | null = !manageTime && Number.isInteger(courtId) && courtId > 0 && validTime ? { courtId, time } : null;
  const { data: state, isLoading } = useQuery({
    queryKey: ["court-qr-booking-state", token],
    queryFn: async () => { const { data, error } = await rpcExt("court_qr_booking_state", { _display_token: token }); if (error) throw error; return data as { enabled: boolean }; },
    enabled: !!token,
  });
  const navigate = useNavigate();
  const signOut = () => {
    // A request is only sent once it is awaited, so the log-out is awaited here to really end the session.
    if (session) void Promise.resolve(rpcExt("court_qr_booking_sign_out", { _token: session.token })).catch(() => undefined);
    setSession(null);
  };
  const backToSchedule = () => { signOut(); navigate(`/courts-display/${token}`); };

  return (
    <>
      <CourtsDisplay embedded />
      <Dialog open onOpenChange={open => { if (!open) backToSchedule(); }}>
      <DialogContent className="member-pilot member-pilot-window z-[80] w-[calc(100%-1rem)] sm:!w-[min(760px,calc(100%-2rem))] sm:!max-w-[760px] max-h-[92dvh] overflow-y-auto" onInteractOutside={e => e.preventDefault()}>
      <DialogTitle className="sr-only">Make a booking</DialogTitle>
      <DialogDescription className="sr-only">Court-only member sign-in, booking and booking changes.</DialogDescription>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-extrabold"><CalendarDays className="h-5 w-5 text-accent" /> Make a booking</h1>
          <div className="flex items-center gap-1">
            <Button asChild size="sm" variant="ghost" className="gap-1.5 mr-6"><Link to={`/courts-display/${token}`}><ArrowLeft className="h-4 w-4" /> Court schedule</Link></Button>
          </div>
        </div>
        {isLoading ? null : !state?.enabled ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm">Bookings from this page are not available. Please book in the SquashHub app.</p>
        ) : session ? (
          <BookingPanel key={session.token} displayToken={token} session={session} picked={picked} manageTime={manageTime} targetDate={targetDate} onSignOut={signOut} onBooked={backToSchedule} />
        ) : (
          <>
            {picked && <p className="text-sm text-muted-foreground">Log in to book the slot you chose at <span className="font-semibold text-foreground">{picked.time}{onDay}</span>.</p>}
            {manageTime && <p className="text-sm text-muted-foreground">Log in to move or cancel your booking at <span className="font-semibold text-foreground">{manageTime}{onDay}</span>.</p>}
            <SignIn displayToken={token} onDone={setSession} />
          </>
        )}
      </div>
      </DialogContent>
      </Dialog>
    </>
  );
}
