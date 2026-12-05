import { z } from 'zod';

export const paymentCorrectionSchema = z.object({
  clubId: z.string().uuid(),
  tabId: z.string().uuid(),
  reason: z.string().trim().min(1, 'Enter a reason').max(500),
  expected: z.string().regex(/^[a-f0-9]{32}$/),
});

export function canReviewPaymentCorrection(status: string | null, method: string | null, memberId: string | null) {
  return status === 'settled' && method === 'terminal' && Boolean(memberId);
}

export type PaymentCorrectionPreview = {
  member_name: string; amount: number; tip_amount: number; tip_staff_name: string | null; card_fee_reversed: number;
  current_owing: number; projected_owing: number; cash_up_count: number; expected: string;
};