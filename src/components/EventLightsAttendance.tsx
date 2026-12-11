import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useClubCurrency } from "@/hooks/use-currency";
import { splitEventLightFees } from "@/lib/events/light-fee-split";

interface PendingDay { instance_id: string; event_id: string; title: string; date: string; total: number; lights_on: boolean }
interface AttendanceMember { member_id: string; name: string; status: string }
interface AttendanceGuest { guest_id: string; name: string; club_name: string; status?: string }
interface Attendance {
  instance_id: string; title: string; date: string; total: number; lights_on: boolean; settled: boolean;
  organiser_member_id: string | null; organiser_name: string | null; creator_shares?: boolean; members: AttendanceMember[]; guests?: AttendanceGuest[];
}

const dayLabel = (date: string) => format(new Date(`${date}T12:00:00`), "EEE d MMM yyyy");

/**
 * After an event whose light fees are shared among the players, the organiser
 * confirms who actually played. Nothing is charged until this is submitted.
 */
export function EventLightsAttendancePrompt({ clubId }: { clubId: string | null }) {
  const queryClient = useQueryClient();
  const { format: fmtMoney } = useClubCurrency();
  const money = (n: number) => fmtMoney(n, 2);
  const [openId, setOpenId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [tickedGuests, setTickedGuests] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: pending = [] } = useQuery({
    queryKey: ["event-lights-pending", clubId],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("event_lights_pending", { _club_id: clubId });
      if (error) throw error;
      return (data || []) as PendingDay[];
    },
    enabled: !!clubId,
  });

  const { data: attendance, isLoading } = useQuery({
    queryKey: ["event-lights-attendance", openId],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("event_lights_attendance", { _instance_id: openId });
      if (error) throw error;
      return data as Attendance;
    },
    enabled: !!openId,
  });

  // Start from the players who confirmed; the organiser corrects from there.
  useEffect(() => {
    if (!attendance) return;
    setTicked(new Set(attendance.members.filter((m) => String(m.status).toLowerCase() === "confirmed").map((m) => m.member_id)));
    setTickedGuests(new Set((attendance.guests || []).filter((g) => g.status === "confirmed").map((g) => g.guest_id)));
    setConfirming(false);
  }, [attendance]);

  const guests = attendance?.guests || [];
  // Off for an account that does not play (e.g. Misfits): the creator is never charged.
  const creatorShares = attendance?.creator_shares !== false;
  const organiserPays = creatorShares && ticked.size === 0 && tickedGuests.size === 0;
  const hasOrganiser = !!attendance?.organiser_member_id;
  // Nobody ticked: the organiser alone carries the full amount.
  const split = useMemo(
    () => splitEventLightFees(Math.round((attendance?.total || 0) * 100), organiserPays ? 1 : ticked.size, tickedGuests.size, creatorShares),
    [attendance?.total, organiserPays, ticked.size, tickedGuests.size, creatorShares],
  );
  const shares = creatorShares ? [...split.memberCents, ...split.guestCents] : split.memberCents;
  const noMemberTicked = !creatorShares && ticked.size === 0;
  const played = ticked.size + tickedGuests.size;
  const blocked = !attendance || attendance.lights_on || attendance.settled
    || noMemberTicked || (organiserPays && !hasOrganiser) || (creatorShares && tickedGuests.size > 0 && !hasOrganiser);

  const submit = async () => {
    if (!openId) return;
    setSaving(true);
    try {
      const { error } = await (supabase.rpc as any)("event_lights_settle", { _instance_id: openId, _attended: Array.from(ticked), _attended_guests: Array.from(tickedGuests) });
      if (error) throw error;
      toast.success(organiserPays ? "Light fees charged to the organiser." : !creatorShares ? `Light fees shared among ${ticked.size} member${ticked.size === 1 ? "" : "s"}.` : `Light fees shared among ${played} player${played === 1 ? "" : "s"}.`);
      setOpenId(null);
      queryClient.invalidateQueries({ queryKey: ["event-lights-pending"] });
      queryClient.invalidateQueries({ queryKey: ["event-guest-light-fees"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not submit the attendance");
    } finally {
      setSaving(false);
    }
  };

  if (pending.length === 0) return null;

  return (
    <>
      <div className="space-y-2" data-testid="event-lights-pending">
        {pending.map((p) => (
          <Card key={p.instance_id} className="p-3 border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Confirm who played — {p.title}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {dayLabel(p.date)} · Court lights {money(Number(p.total) || 0)} · not charged to anyone yet
              </p>
            </div>
            <Button size="sm" onClick={() => setOpenId(p.instance_id)}>Confirm attendance</Button>
          </Card>
        ))}
      </div>

      <Dialog open={!!openId} onOpenChange={(o) => { if (!o && !saving) setOpenId(null); }}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Who played?</DialogTitle>
            <DialogDescription>
              {attendance ? `${attendance.title} · ${dayLabel(attendance.date)}` : "Loading…"}
            </DialogDescription>
          </DialogHeader>

          {isLoading || !attendance ? (
            <p className="text-sm text-muted-foreground">Loading the player list…</p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Tick everyone who played, also those who never replied, and untick anyone who confirmed but did not come.
                The court lights for all the event's courts came to <strong className="text-foreground">{money(attendance.total)}</strong>,
                shared equally among the players you tick.
              </p>

              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setTicked(new Set(attendance.members.map((m) => m.member_id))); setTickedGuests(new Set(guests.map((g) => g.guest_id))); }}>Tick all</Button>
                <Button size="sm" variant="outline" onClick={() => { setTicked(new Set()); setTickedGuests(new Set()); }}>Untick all</Button>
              </div>

              <div className="rounded-xl border divide-y">
                {attendance.members.length === 0 && guests.length === 0 && (
                  <p className="p-3 text-xs text-muted-foreground">Nobody was invited to this event day.</p>
                )}
                {attendance.members.map((m) => {
                  const on = ticked.has(m.member_id);
                  const status = String(m.status).toLowerCase();
                  return (
                    <label key={m.member_id} className="flex items-center gap-3 p-2.5 cursor-pointer">
                      <Checkbox
                        checked={on}
                        aria-label={m.name}
                        onCheckedChange={(v) => setTicked((prev) => {
                          const next = new Set(prev);
                          if (v) next.add(m.member_id); else next.delete(m.member_id);
                          return next;
                        })}
                      />
                      <span className="text-sm flex-1 min-w-0 break-words">{m.name}</span>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {status === "confirmed" ? "Confirmed" : status === "declined" ? "Declined" : "No reply"}
                      </span>
                    </label>
                  );
                })}
                {guests.map((g) => (
                  <label key={g.guest_id} className="flex items-center gap-3 p-2.5 cursor-pointer">
                    <Checkbox
                      checked={tickedGuests.has(g.guest_id)}
                      aria-label={`${g.name} – ${g.club_name}`}
                      onCheckedChange={(v) => setTickedGuests((prev) => {
                        const next = new Set(prev);
                        if (v) next.add(g.guest_id); else next.delete(g.guest_id);
                        return next;
                      })}
                    />
                    <span className="text-sm flex-1 min-w-0 break-words">
                      {g.name} <span className="text-xs text-muted-foreground">– {g.club_name}</span>
                    </span>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 shrink-0">Visiting player{g.status === "confirmed" ? " · Confirmed" : g.status === "declined" ? " · Declined" : ""}</span>
                  </label>
                ))}
              </div>

              <div className="rounded-xl bg-muted/50 p-3 text-xs space-y-1" data-testid="event-lights-summary">
                {attendance.lights_on ? (
                  <p>The court lights for this event are still on. Come back once they are off.</p>
                ) : noMemberTicked ? (
                  <p data-testid="event-lights-creator-excluded">The event creator does not share in this event's light fees. Tick at least one member who played.</p>
                ) : !creatorShares ? (
                  <>
                    <p>
                      <strong>{ticked.size}</strong> member{ticked.size === 1 ? "" : "s"} · <strong>{money((shares[shares.length - 1] || 0) / 100)}</strong> each
                      {shares[0] !== shares[shares.length - 1] ? " (a cent more for some, so it adds up exactly)" : ""}
                    </p>
                    <p data-testid="event-lights-creator-excluded">
                      The event creator{attendance.organiser_name ? ` (${attendance.organiser_name})` : ""} does not share in the fees and is not charged.
                      {tickedGuests.size > 0 ? ` The ${tickedGuests.size} visiting player${tickedGuests.size === 1 ? "" : "s"} ticked ${tickedGuests.size === 1 ? "is" : "are"} not charged either; the members carry the full amount.` : ""}
                    </p>
                  </>
                ) : organiserPays ? (
                  attendance.organiser_member_id ? (
                    <p>Nobody is ticked, so the organiser{attendance.organiser_name ? ` (${attendance.organiser_name})` : ""} pays the full <strong>{money(attendance.total)}</strong>.</p>
                  ) : (
                    <p>Nobody is ticked and the organiser has no member account at this club. Tick at least one player.</p>
                  )
                ) : (
                  <>
                    <p>
                      <strong>{played}</strong> player{played === 1 ? "" : "s"} · <strong>{money((shares[shares.length - 1] || 0) / 100)}</strong> each
                      {shares[0] !== shares[shares.length - 1] ? " (a cent more for some, so it adds up exactly)" : ""}
                    </p>
                    {tickedGuests.size > 0 && (
                      hasOrganiser ? (
                        <p data-testid="event-lights-visiting-summary">
                          The organiser{attendance.organiser_name ? ` (${attendance.organiser_name})` : ""} will be charged{" "}
                          <strong>{money(split.organiserGuestCents / 100)}</strong> for {tickedGuests.size} visiting player{tickedGuests.size === 1 ? "" : "s"}
                          {" "}({money((split.guestCents[split.guestCents.length - 1] || 0) / 100)} each), shown per player on his account.
                        </p>
                      ) : (
                        <p>The organiser has no member account at this club to carry the visiting players' light fees. Untick the visiting players.</p>
                      )
                    )}
                  </>
                )}
                <p className="text-muted-foreground">Once submitted, the amounts go onto the players' member accounts and cannot be changed here.</p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            {confirming ? (
              <>
                <Button variant="outline" disabled={saving} onClick={() => setConfirming(false)}>Go back</Button>
                <Button disabled={saving || blocked} onClick={submit}>{saving ? "Submitting…" : "Yes, charge the light fees"}</Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpenId(null)}>Later</Button>
                <Button disabled={blocked} onClick={() => setConfirming(true)}>Submit attendance</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
