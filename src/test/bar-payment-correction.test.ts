import { describe, expect, it } from 'vitest';
import { canReviewPaymentCorrection, paymentCorrectionSchema } from '@/lib/bar/payment-correction';

describe('bar payment correction', () => {
  it('allows review of a closed terminal payment belonging to a member', () => {
    expect(canReviewPaymentCorrection('settled', 'terminal', 'member')).toBe(true);
  });
  it('does not offer correction of online payments', () => {
    expect(canReviewPaymentCorrection('settled', 'online', 'member')).toBe(false);
  });
  it('does not offer correction while a payment is in progress', () => {
    expect(canReviewPaymentCorrection('closing', 'terminal', 'member')).toBe(false);
  });
  it('does not charge an unlinked guest', () => {
    expect(canReviewPaymentCorrection('settled', 'terminal', null)).toBe(false);
  });
  it('requires a correction reason', () => {
    expect(paymentCorrectionSchema.safeParse({ clubId: '11111111-1111-4111-8111-111111111111', tabId: '22222222-2222-4222-8222-222222222222', reason: ' ', expected: 'a'.repeat(32) }).success).toBe(false);
  });
});