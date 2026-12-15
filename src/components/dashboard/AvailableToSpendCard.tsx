import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Wallet, AlertTriangle, Lightbulb } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useSpendSummary } from "@/hooks/use-spend-summary";
import { useFreeLightsMember } from "@/hooks/use-free-lights";
import { useClubCurrency } from "@/hooks/use-currency";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const R = (n: number) => `R${Math.abs(n).toFixed(2)}`;

export function AvailableToSpendCard({ clubId, memberId }: { clubId?: string | null; memberId?: string | null }) {
  const { data, isLoading, error } = useSpendSummary(clubId, memberId);
  const freeLights = <FreeLightsAvailable memberId={memberId} />;
  const [open, setOpen] = useState(false);
  // Same query (and cache) as the GoBook balance panel: only clubs that book through GoBook get the note.
  const gobook = useQuery({
    queryKey: ["gobook-balance-settings", clubId],
    enabled: !!clubId && !!memberId,
    staleTime: 60_000,
    queryFn: async () => {
      if (!clubId) return null;
      const { data, error } = await supabase.from("clubs").select("uses_gobook, gobook_api_enabled").eq("id", clubId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const usesGoBook = !!gobook.data?.uses_gobook && !!gobook.data?.gobook_api_enabled;
  const nav = useNavigate();
  if (isLoading || error || !data) return freeLights;
  const ok = data.available > 0;
  return (
    <div className="space-y-2">
    <Card className={`p-3 text-[13px] border ${ok ? "border-primary/40" : "border-destructive/40 bg-destructive/5"}`} data-testid="available-to-spend">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          {ok ? <Wallet className="h-4 w-4 text-primary" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}
          {ok ? "Available to spend" : "Nothing available to spend"}
        </div>
        <div className={`text-lg font-bold ${ok ? "text-primary" : "text-destructive"}`}>{ok ? R(data.available) : "R0.00"}</div>
      </div>
      <div className="mt-1 text-muted-foreground">
        Balance: {data.owing > 0 ? `${R(data.owing)} owing` : data.owing < 0 ? `${R(data.owing)} in credit` : "R0.00"}
        {data.allowance > 0 && <> · Allowed to owe: {R(data.allowance)}</>}
      </div>
      {data.bookingMin != null && (
        <div className={data.bookingShortfall > 0 ? "mt-1 text-destructive" : "mt-1 text-muted-foreground"}>
          {data.bookingShortfall > 0
            ? `Top up at least ${R(data.bookingShortfall)} to book a court (minimum ${R(data.bookingMin)}).`
            : `Court bookings OK (minimum ${R(data.bookingMin)}).`}
        </div>
      )}
      {usesGoBook && (
        <div className="mt-1 text-muted-foreground" data-testid="gobook-excluded-note">
          This is your SquashHub member account. It excludes your GoBook Lights credit, which stays with GoBook while court bookings run through GoBook — see it under Courts or My Account.
        </div>
      )}
      {data.barBlocked && <div className="mt-1 text-destructive">Top up {data.available < 0 ? `at least ${R(data.available)}` : "your account"} to charge bar or shop items to your account.</div>}
      {open && (
        <div className="mt-2 rounded-md bg-muted/50 p-2 text-[12px] text-muted-foreground">
          Available = what you're allowed to owe (unpaid fees on a recurring payment plus any credit the club has given you) minus what you currently owe. Money paid in advance adds to it.
        </div>
      )}
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={() => nav("/my-account")}>Top up / statement</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(v => !v)}>How is this worked out?</Button>
      </div>
    </Card>
    {freeLights}
    </div>
  );
}

/** Keep sponsored lights separate from cash/credit available for other spending. */
function FreeLightsAvailable({ memberId }: { memberId?: string | null }) {
  const { data, isLoading, error } = useFreeLightsMember(memberId);
  const { format } = useClubCurrency();
  if (isLoading || error || !data?.applies || !(data.override ?? data.by_category)) return null;
  return (
    <Card className="p-3 text-[13px] border-primary/40" aria-label="Free lights available to spend">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Lightbulb className="h-4 w-4 text-primary shrink-0" />
          Free lights available to spend
        </div>
        <div className="text-lg font-bold text-primary shrink-0">
          {data.yearly_limit == null ? "Unlimited" : format(Number(data.remaining ?? 0))}
        </div>
      </div>
      {data.yearly_limit != null && (
        <p className="mt-1 text-muted-foreground">
          Used this year: {format(Number(data.used ?? 0))} · Yearly limit: {format(Number(data.yearly_limit))} · Resets on 1 January.
        </p>
      )}
    </Card>
  );
}
