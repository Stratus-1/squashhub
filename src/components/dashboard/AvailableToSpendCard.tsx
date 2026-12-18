import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Wallet, AlertTriangle, Lightbulb } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useSpendSummary } from "@/hooks/use-spend-summary";
import { clubChargesLightFees, useFreeLightsMember } from "@/hooks/use-free-lights";
import { useClubCurrency } from "@/hooks/use-currency";
import { useGoBookMemberBalance } from "@/components/GoBookBalance";
import { memberGoBookBalance } from "@/lib/gobook-member-balance";

const R = (n: number) => `R${Math.abs(n).toFixed(2)}`;

type SpendingClub = { lights_integration_enabled?: boolean | null; light_fee_per_hour?: number | null; uses_gobook?: boolean | null; external_booking_provider?: string | null };

export function spendIncludesCourtLights(club?: SpendingClub | null) {
  return clubChargesLightFees(club) && !club?.uses_gobook && !club?.external_booking_provider;
}

export function AvailableToSpendCard({ clubId, memberId, club }: { clubId?: string | null; memberId?: string | null; club?: SpendingClub | null }) {
  const { data, isLoading, error } = useSpendSummary(clubId, memberId);
  const freeLights = <FreeLightsAvailable memberId={memberId} />;
  const [open, setOpen] = useState(false);
  const { format } = useClubCurrency();
  // Same cached read as the GoBook balance panel: only clubs that book through GoBook get the note.
  const { enabled: usesGoBook, query: goBook } = useGoBookMemberBalance(clubId, memberId);
  const goBookCredit = goBook.data?.state === "available"
    ? (goBook.data.accounts ?? []).reduce((sum, account) => sum + memberGoBookBalance(account.balance), 0)
    : null;
  const nav = useNavigate();
  if (isLoading || error || !data) return freeLights;
  const ok = data.available > 0;
  const includesCourtLights = spendIncludesCourtLights(club);
  return (
    <div className="space-y-2">
    <Card className={`p-3 text-[13px] border ${ok ? "border-primary/40" : "border-destructive/40 bg-destructive/5"}`} data-testid="available-to-spend">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          {ok ? <Wallet className="h-4 w-4 text-primary" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}
          <div>
            {ok ? "Available to spend" : "Nothing available to spend"}
            {includesCourtLights && <div className="text-xs font-normal text-muted-foreground">including court lights</div>}
          </div>
        </div>
        <div className={`text-lg font-bold ${ok ? "text-primary" : "text-destructive"}`}>{ok ? R(data.available) : "R0.00"}</div>
      </div>
      <div className="mt-1 text-muted-foreground">
        Balance: {data.owing > 0 ? `${R(data.owing)} owing` : data.owing < 0 ? `${R(data.owing)} in credit` : "R0.00"}
        {data.allowance > 0 && <> · Allowed to owe: {R(data.allowance)}</>}
      </div>
      {includesCourtLights && (
        <p className="mt-1 text-muted-foreground">Your court-light fees are paid from this member account.</p>
      )}
      {data.bookingMin != null && (
        <div className={data.bookingShortfall > 0 ? "mt-1 text-destructive" : "mt-1 text-muted-foreground"}>
          {data.bookingShortfall > 0
            ? `Top up at least ${R(data.bookingShortfall)} to book a court (minimum ${R(data.bookingMin)}).`
            : `Court bookings OK (minimum ${R(data.bookingMin)}).`}
        </div>
      )}
      {usesGoBook && (
        <div className="mt-1 text-muted-foreground" data-testid="gobook-excluded-note">
          This is your SquashHub member account. It excludes your GoBook Lights credit{goBookCredit != null ? <>, which amounts to <span className="font-semibold text-foreground tabular-nums">{format(goBookCredit, 2)}</span>.</> : "."}{" "}Top up Lights under Courts or My Account.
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
