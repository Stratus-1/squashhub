import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ReceiptText, ScrollText } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ClubRulesContent } from "@/components/ClubRulesContent";
import { usePublicClubRules } from "@/hooks/use-club-rules";
import { hasRulesContent } from "@/lib/club-rules";
import {
  applicationFeeRows,
  formatApplicationFee,
  type PublicApplicationFee,
} from "@/lib/membership-application-info";
import type { TemporaryOption } from "@/hooks/use-visitor-pass";

export function MembershipApplicationInfo({
  clubId,
  clubName,
  temporaryOptions,
}: {
  clubId?: string;
  clubName: string;
  temporaryOptions: TemporaryOption[];
}) {
  const [open, setOpen] = useState<"fees" | "rules" | null>(null);
  const { data: publicFees = [], isLoading: feesLoading } = useQuery({
    queryKey: ["club-public-fees", clubId],
    enabled: !!clubId,
    queryFn: async (): Promise<PublicApplicationFee[]> => {
      const { data, error } = await (supabase.rpc as any)("get_club_public_fees", { _club_id: clubId });
      if (error) throw error;
      return (data || []) as PublicApplicationFee[];
    },
  });
  const { data: publicRules, isLoading: rulesLoading } = usePublicClubRules(clubId);
  const rows = applicationFeeRows(publicFees, temporaryOptions);

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <p className="mb-2 text-center text-[11px] text-muted-foreground">
        Check {clubName}'s details before you apply.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-auto min-h-9 gap-1.5 px-2 text-xs" onClick={() => setOpen("fees")}>
          <ReceiptText className="h-3.5 w-3.5 shrink-0" />
          View fees &amp; structures
        </Button>
        <Button type="button" variant="outline" className="h-auto min-h-9 gap-1.5 px-2 text-xs" onClick={() => setOpen("rules")}>
          <ScrollText className="h-3.5 w-3.5 shrink-0" />
          View club rules
        </Button>
      </div>

      <Dialog open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <DialogContent className="member-pilot member-pilot-window club-entry-window max-w-lg">
          {open === "fees" ? (
            <>
              <DialogHeader>
                <DialogTitle>Membership fees &amp; structures</DialogTitle>
                <DialogDescription>{clubName}'s current published fees.</DialogDescription>
              </DialogHeader>
              {feesLoading ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Loading fees…</p>
              ) : rows.length ? (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {rows.map((row) => (
                    <div key={row.key} className="flex items-start justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium">{row.name}</p>
                        {row.description && <p className="mt-0.5 text-xs text-muted-foreground">{row.description}</p>}
                        {row.temporary && <p className="mt-0.5 text-[11px] text-muted-foreground">Club approval, then payment, before booking.</p>}
                      </div>
                      <p className="shrink-0 text-right text-[13px] font-semibold tabular-nums">
                        {row.temporary ? formatApplicationFee(row.amount, "temporary") : formatApplicationFee(row.amount, row.period)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {clubName} has not published its membership fees yet. Please contact the club for its current fees and structures.
                </p>
              )}
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Club rules</DialogTitle>
                <DialogDescription>{clubName}'s published membership rules and documents.</DialogDescription>
              </DialogHeader>
              {rulesLoading ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Loading club rules…</p>
              ) : hasRulesContent(publicRules) ? (
                <ClubRulesContent rulesText={publicRules?.rules_text} documents={publicRules?.documents} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {clubName} has not published its club rules here yet. Please contact the club if you need them before applying.
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
