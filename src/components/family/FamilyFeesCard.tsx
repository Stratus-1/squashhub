import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users } from "lucide-react";
import { shortDate } from "@/lib/account-due";

export interface FamilyFee { id: string; club_member_id: string; member_name: string; fee_label: string; amount: number | string; invoice_due_date?: string | null }

/**
 * Main member of a family where everybody is invoiced separately: what each family member still
 * owes, with a button that opens that member's account to pay it. The fees stay on each member's
 * own account and never count in the main member's balance.
 */
export function FamilyFeesCard({ familyFees, money, onPayFor }: {
  familyFees: FamilyFee[]; money: (n: number) => string; onPayFor: (memberId: string) => void;
}) {
  if (familyFees.length === 0) return null;
  const byMember = new Map<string, { name: string; fees: FamilyFee[] }>();
  for (const f of familyFees) {
    if (!byMember.has(f.club_member_id)) byMember.set(f.club_member_id, { name: f.member_name, fees: [] });
    byMember.get(f.club_member_id)!.fees.push(f);
  }
  const sum = (fees: FamilyFee[]) => fees.reduce((s, f) => s + Number(f.amount || 0), 0);
  return (
    <Card className="member-family-fees p-3 space-y-2" data-testid="family-fees-card">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-primary" />
        <h3 className="font-semibold text-sm">My family's fees</h3>
        <span className="ml-auto text-[13px]">Total: <strong>{money(sum(familyFees))}</strong></span>
      </div>
      <p className="text-xs text-muted-foreground">Everyone in your family has their own account and invoice. You can pay it for them, or they can pay it themselves.</p>
      {[...byMember.entries()].map(([id, m]) => (
        <div key={id} className="rounded-md border p-2 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">{m.name}</p>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onPayFor(id)}>Pay for {m.name.split(" ")[0]} — {money(sum(m.fees))}</Button>
          </div>
          {m.fees.map((f) => (
            <div key={f.id} className="flex justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate">{f.fee_label}{f.invoice_due_date ? ` · due by ${shortDate(f.invoice_due_date)}` : ""}</span>
              <span className="tabular-nums">{money(Number(f.amount || 0))}</span>
            </div>
          ))}
        </div>
      ))}
    </Card>
  );
}
