import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useClubCurrency } from '@/hooks/use-currency';
import { showBarChargeError } from '@/lib/bar-charge-toast';
import { paymentCorrectionSchema, type PaymentCorrectionPreview } from '@/lib/bar/payment-correction';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

export function PaymentCorrectionDialog({ clubId, tabId, onClose }: { clubId: string; tabId: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { format: money } = useClubCurrency();
  const qc = useQueryClient();
  const preview = useQuery({
    queryKey: ['bar-payment-correction-preview', clubId, tabId], staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('bar_payment_correction_preview', { _club_id: clubId, _tab_id: tabId });
      if (error) throw error;
      return data as unknown as PaymentCorrectionPreview;
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const input = paymentCorrectionSchema.parse({ clubId, tabId, reason, expected: preview.data?.expected });
      const { data, error } = await supabase.rpc('bar_correct_terminal_to_member', {
        _club_id: input.clubId, _tab_id: input.tabId, _reason: input.reason, _expected: input.expected,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success('Payment corrected to member account');
      for (const key of ['bar-sales-statistics', 'bar-cash-up-report', 'bar-cash-up-history', 'bar-period-tips', 'bar-open-tabs', 'bar-payment-correction-preview', 'my-bar-purchases', 'member-bar-purchases', 'member-statement', 'club-journal-entries']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
      onClose();
    },
    onError: (error: Error) => { showBarChargeError(error, 'Could not correct payment'); void preview.refetch(); },
  });
  const p = preview.data;
  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Correct payment to member account</DialogTitle><DialogDescription>Card was recorded, but no card payment was received.</DialogDescription></DialogHeader>
      {preview.isPending ? <p className="text-sm text-muted-foreground">Checking sale…</p> : preview.error ? <div role="alert" className="space-y-2 text-sm text-destructive"><p>{preview.error.message}</p><Button variant="outline" onClick={() => void preview.refetch()}>Retry</Button></div> : p && <>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3"><dt>Member</dt><dd className="text-right font-medium">{p.member_name}</dd></div>
          <div className="flex justify-between gap-3"><dt>Charge to account</dt><dd>{money(p.amount)}</dd></div>
          {p.tip_amount > 0 && <div className="flex justify-between gap-3"><dt>Tip also charged to account{p.tip_staff_name ? ` (${p.tip_staff_name})` : ''}</dt><dd>{money(p.tip_amount)}</dd></div>}
          <div className="flex justify-between gap-3"><dt>Card fee reversed</dt><dd>{money(p.card_fee_reversed)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Account balance after</dt><dd>{money(p.projected_owing)}{p.projected_owing < 0 ? ' credit' : ' owing'}</dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">Sale items, prices, stock and serving staff stay unchanged.{p.tip_amount > 0 ? ' The staff member keeps the tip.' : ''} The correction is recorded with your name and reason.</p>
        {p.cash_up_count > 0 && <p className="text-xs text-destructive">The saved cash-up’s expected card and member-account totals will change. Counted cash and card amounts stay as entered; review them in View / edit cash-up if needed.</p>}
        <div className="space-y-2"><Label htmlFor="payment-correction-reason">Reason for correction</Label><Textarea id="payment-correction-reason" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} disabled={save.isPending} /></div>
      </>}
      <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button disabled={!p || Boolean(preview.error) || preview.isFetching || !reason.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Confirm & correct payment'}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}