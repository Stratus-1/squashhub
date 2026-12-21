import { describe, expect, it } from 'vitest';
import { publicFeeTermsSummary } from '@/lib/public-fee-terms';
const fees = [{ id: 'annual', name: 'Premium' }, { id: 'scholar', name: 'Scholar' }, { id: 'registration', name: 'Joining Registration Fee' }];
describe('published membership fee terms', () => {
  it('shows the saved renewal date and excludes registration from the annual pro-rata note', () => {
    const summary = publicFeeTermsSummary(fees, ['annual', 'scholar'].map(id => ({ id, renewal_month: 1, renewal_day: 31, pro_rate: true })));
    expect(summary.renewal).toBe('Membership renewal date: 31 January.');
    expect(summary.proRata).toBe('Annual membership fees are calculated pro rata when joining the club; the once-off joining registration fee is not reduced.');
  });
  it('does not claim pro rata when it is off', () => {
    expect(publicFeeTermsSummary(fees, [{ id: 'annual', renewal_month: 3, renewal_day: 1, pro_rate: false }]).proRata).toBe('');
  });
  it('names only applicable categories and preserves differing renewal dates', () => {
    const summary = publicFeeTermsSummary(fees, [{ id: 'annual', renewal_month: 1, renewal_day: 1, pro_rate: true }, { id: 'scholar', renewal_month: 3, renewal_day: 1, pro_rate: false }, { id: 'hidden', renewal_month: 6, renewal_day: 1, pro_rate: true }]);
    expect(summary.renewal).toBe('Premium: 1 January; Scholar: 1 March');
    expect(summary.proRata).toBe('Pro-rata fees when joining: Premium. The once-off joining registration fee is not reduced.');
  });
  it('shows nothing without public annual terms', () => {
    expect(publicFeeTermsSummary(fees, [])).toEqual({ renewal: '', proRata: '' });
  });
});