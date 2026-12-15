import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Club } from "@/hooks/use-club";
import { isPeakSlot } from "@/lib/peak-hours";
import { needsAttendanceReview } from "@/lib/booking-attendance-review";

/** The court's own name ("Court 3"), never its record number. */
export function courtLabel(courtId: number | null | undefined, names: Record<string, string>): string {
  const name = courtId == null ? "" : (names[String(courtId)] || "").trim();
  return name || "Court";
}

/** Who was booked on the court: the member, plus the opponent or named guest. */
export function bookingPlayers(
  b: { club_member_id?: string | null; opponent_member_id?: string | null; guest_name?: string | null },
  names: Record<string, string>,
): string {
  const list = [
    b.club_member_id ? names[b.club_member_id] : "",
    b.opponent_member_id ? names[b.opponent_member_id] : "",
    !b.opponent_member_id ? (b.guest_name || "").trim() : "",
  ].filter(Boolean);
  return list.join(" & ");
}

/** How a saved record reads in the recent list; an ignored no-show never shows an amount. */
export function penaltyText(p: { kind?: string | null; amount?: number | string | null; status?: string | null }): string {
  if (p.status === "ignored") return "Not a no-show · ignored · nothing charged";
  const kind = p.kind === "no_show" ? "No-show" : p.kind === "late_cancel" ? "Late cancel" : "Admin late cancel";
  return `${kind} · ${p.amount} · ${p.status}`;
}

/**
 * Possible no-shows: started peak bookings from the last 2 days (made after penalties
 * were switched on) with no penalty yet. Nothing is charged until an admin confirms.
 */
export function PeakNoShowPanel({ club }: { club: Club }) {
  const c = club as any;
  const active = !!c.peak_penalties_enabled && !!c.lights_integration_enabled && !!c.peak_penalties_enabled_at;
  const observation = !!c.attendance_observation_started_at;
  const qc = useQueryClient();
  const { data, error } = useQuery({
    queryKey: ["peak-no-shows", club.id, c.attendance_observation_started_at],
    refetchInterval: 60_000,
    enabled: active,
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const today = new Date().toISOString().slice(0, 10);
      const [bookingResult, penaltyResult, arrivalResult] = await Promise.all([
        supabase.from("bookings").select("id, date, start_time, court_id, club_member_id, opponent_member_id, guest_name, status, created_at, source, booking_type, event_id")
          .eq("club_id", club.id).gte("date", since).lte("date", today).neq("status", "cancelled")
          .gte("created_at", c.peak_penalties_enabled_at).not("club_member_id", "is", null).limit(500),
        (supabase.from as any)("booking_penalties").select("id, booking_id, kind, amount, status, booking_date, booking_start, court_id, club_member_id")
          .eq("club_id", club.id).order("created_at", { ascending: false }).limit(50),
        supabase.from("booking_arrivals").select("booking_id").eq("club_id", club.id).gte("created_at", `${since}T00:00:00+02:00`),
      ]);
      for (const result of [bookingResult, penaltyResult, arrivalResult]) if (result.error) throw result.error;
      const bookings = bookingResult.data;
      const pens = penaltyResult.data;
      const arrived = new Set((arrivalResult.data || []).map((a: any) => a.booking_id));
      const done = new Set((pens || []).map((p: any) => p.booking_id));
      const now = Date.now();
      const candidates = (bookings || []).filter((b: any) => {
        const d = new Date(`${b.date}T00:00:00`);
        return !done.has(b.id) && isPeakSlot(d, b.start_time, c) && needsAttendanceReview(
          b, arrived.has(b.id), now, c.attendance_observation_started_at, c.attendance_observation_until,
        );
      });
      const memberIds = Array.from(new Set(
        [...candidates.flatMap((b: any) => [b.club_member_id, b.opponent_member_id]), ...(pens || []).map((p: any) => p.club_member_id)]
          .filter(Boolean),
      )) as string[];
      const [{ data: courts }, { data: members }] = await Promise.all([
        supabase.from("courts").select("id, name").eq("club_id", club.id),
        memberIds.length
          ? supabase.from("club_members").select("id, name").eq("club_id", club.id).in("id", memberIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const courtNames: Record<string, string> = Object.fromEntries((courts || []).map((x: any) => [String(x.id), x.name || ""]));
      const memberNames: Record<string, string> = Object.fromEntries((members || []).map((x: any) => [x.id, x.name || ""]));
      candidates.sort((a: any, b: any) => `${b.date} ${b.start_time}`.localeCompare(`${a.date} ${a.start_time}`)
        || courtLabel(a.court_id, courtNames).localeCompare(courtLabel(b.court_id, courtNames)));
      return { candidates, penalties: pens || [], courtNames, memberNames };
    },
  });
  if (!active) return null;

  const confirm = async (id: string) => {
    const b = (data?.candidates || []).find((x: any) => x.id === id);
    const who = b ? bookingPlayers(b, data!.memberNames) : "";
    const booker = b?.club_member_id ? data!.memberNames[b.club_member_id] : "";
    if (!window.confirm(`Confirm ${who || "this member"} did not show? The no-show penalty will be charged to ${booker || "the original booker"}.`)) return;
    const { error } = await (supabase.rpc as any)("admin_confirm_booking_no_show", { _booking_id: id, _note: null });
    if (error) return toast.error(error.message);
    toast.success("No-show recorded");
    qc.invalidateQueries({ queryKey: ["peak-no-shows", club.id] });
  };
  const ignore = async (id: string) => {
    const b = (data?.candidates || []).find((x: any) => x.id === id);
    const who = b ? bookingPlayers(b, data!.memberNames) : "";
    if (!window.confirm(`Ignore this booking${who ? ` (${who})` : ""}? It leaves the list and nothing is charged.`)) return;
    const { error } = await (supabase.rpc as any)("admin_ignore_booking_no_show", { _booking_id: id, _note: null });
    if (error) return toast.error(error.message);
    toast.success("Ignored — nothing charged");
    qc.invalidateQueries({ queryKey: ["peak-no-shows", club.id] });
  };
  const putBack = async (id: string) => {
    const { error } = await (supabase.rpc as any)("admin_restore_ignored_no_show", { _penalty_id: id });
    if (error) return toast.error(error.message);
    toast.success("Back on the list of possible no-shows");
    qc.invalidateQueries({ queryKey: ["peak-no-shows", club.id] });
  };
  const waive = async (id: string) => {
    const reason = window.prompt("Reason for waiving this penalty (logged):");
    if (!reason?.trim()) return;
    const { error } = await (supabase.rpc as any)("admin_waive_booking_penalty", { _penalty_id: id, _reason: reason.trim() });
    if (error) return toast.error(error.message);
    toast.success("Penalty waived and reversed");
    qc.invalidateQueries({ queryKey: ["peak-no-shows", club.id] });
  };

  return (
    <Card className="p-4 space-y-3 lg:col-span-2">
      <div>
        <h3 className="font-semibold text-sm">{observation ? "Peak booking attendance review" : "Possible peak no-shows"}</h3>
        <p className="text-[11px] text-muted-foreground">{observation ? "Attendance-only trial: either player arriving removes the game from this list. No location means attendance unknown, not a no-show. Lights and bookings are unchanged." : "Started peak bookings from the last two days. Check attendance before confirming — nothing is charged until you do. Ignore a booking that was played."}</p>
      </div>
      {error && <p className="text-xs text-destructive">Could not load attendance. Please try again.</p>}
      {!error && (data?.candidates || []).length === 0 ? (
        <p className="text-[11px] text-muted-foreground">Nothing to review.</p>
      ) : (
        <div className="divide-y rounded-lg border">
          {(data?.candidates || []).map((b: any) => (
            <div key={b.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
              <span>
                {b.date} {String(b.start_time).slice(0, 5)} · {courtLabel(b.court_id, data!.courtNames)}
                {bookingPlayers(b, data!.memberNames) && <> · <span className="font-medium">{bookingPlayers(b, data!.memberNames)}</span></>}
                {observation && <span className="block text-muted-foreground">Attendance unknown — check with the players</span>}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => ignore(b.id)}>Ignore</Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => confirm(b.id)}>Confirm no-show</Button>
              </span>
            </div>
          ))}
        </div>
      )}
      {(data?.penalties || []).length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold">Recent penalties & admin late cancellations</p>
          <div className="divide-y rounded-lg border">
            {data!.penalties.map((p: any) => (
              <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span>
                  {p.booking_date} {String(p.booking_start || "").slice(0, 5)} · {courtLabel(p.court_id, data!.courtNames)} ·{" "}
                  {p.club_member_id && data!.memberNames[p.club_member_id] ? <><span className="font-medium">{data!.memberNames[p.club_member_id]}</span> · </> : null}
                  {penaltyText(p)}
                </span>
                {p.status === "charged" && (
                  <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => waive(p.id)}>Waive</Button>
                )}
                {p.status === "ignored" && (
                  <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => putBack(p.id)}>Put back</Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
