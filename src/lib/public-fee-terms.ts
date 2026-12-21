export interface PublicFeeTerm { id: string; renewal_month: number; renewal_day: number; pro_rate: boolean }
export function publicFeeTermsSummary(fees: Array<{ id: string; name: string }>, terms: PublicFeeTerm[]) {
  const visible = fees.flatMap(fee => {
    const term = terms.find(t => t.id === fee.id);
    return term ? [{ ...term, name: fee.name }] : [];
  });
  const dateLabel = (term: PublicFeeTerm) => `${term.renewal_day} ${new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, term.renewal_month - 1, 1)))}`;
  const dates = [...new Set(visible.map(dateLabel))];
  const renewal = dates.length === 1 ? `Membership renewal date: ${dates[0]}.` : visible.map(term => `${term.name}: ${dateLabel(term)}`).join('; ');
  const prorated = visible.filter(term => term.pro_rate);
  const proRata = prorated.length === 0 ? '' : prorated.length === visible.length
    ? 'Annual membership fees are calculated pro rata when joining the club; the once-off joining registration fee is not reduced.'
    : `Pro-rata fees when joining: ${prorated.map(term => term.name).join(', ')}. The once-off joining registration fee is not reduced.`;
  return { renewal, proRata };
}