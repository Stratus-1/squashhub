import { describe, expect, it } from 'vitest';
import { bookingPosterSections, buildBookingPoster, defaultBookingPoster, posterDestinations } from '@/lib/member-booking-poster';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8//8/AwMDEwMDAwMDAwAkBgMB/DXemwAAAABJRU5ErkJggg==';
const data = defaultBookingPoster('CSIR Squash', 'csi', 'Club committee', true);
describe('member booking poster', () => {
  it.each(['a4', 'a3'] as const)('creates one %s page in both print styles', paper => {
    for (const colour of [true, false]) {
      const doc = buildBookingPoster(data, paper, colour, { qr: png, applicationQr: png, feesQr: png, androidQr: png });
      expect(doc.getNumberOfPages()).toBe(1);
      expect(doc.internal.pageSize.getWidth()).toBeCloseTo(paper === 'a4' ? 210 : 297, 0);
      expect(doc.internal.pageSize.getHeight()).toBeCloseTo(paper === 'a4' ? 297 : 420, 0);
      expect(doc.output('blob').size).toBeGreaterThan(1000);
    }
  });
  it('creates separate production links for each club and purpose', () => {
    expect(posterDestinations('csi').map(d => d.url)).toEqual(['https://csi.squashhub.co.za', 'https://csi.squashhub.co.za/auth?intent=apply', 'https://csi.squashhub.co.za?preview=1#club-fees']);
    expect(posterDestinations('riv').every(d => d.url.startsWith('https://riv.squashhub.co.za'))).toBe(true);
    expect(() => posterDestinations('localhost/evil')).toThrow();
  });
  it('omits optional club-computer and mobile instructions when excluded', () => {
    expect(bookingPosterSections({ ...data, sameDay: false, mobile: false }).map(s => s.title)).toEqual(['Book through your club web app', 'Keep it on your phone']);
  });
  it('includes the saved court-screen destination only when supplied', () => {
    const courtDisplayUrl = 'https://csi.squashhub.co.za/courts-display/saved-court-token';
    expect(posterDestinations('csi', courtDisplayUrl)).toContainEqual({ label: 'PITCHUP AND PLAY', url: courtDisplayUrl });
    expect(posterDestinations('riv')).toHaveLength(3);
    expect(() => buildBookingPoster({ ...data, courtDisplayUrl }, 'a4', true, { qr: png, applicationQr: png, feesQr: png })).toThrow('PitchUp and Play QR code is not ready');
    const doc = buildBookingPoster({ ...data, courtDisplayUrl }, 'a4', true, { qr: png, applicationQr: png, feesQr: png, courtQr: png, androidQr: png });
    expect(doc.getNumberOfPages()).toBe(1);
    expect(doc.output()).toContain(courtDisplayUrl);
  });
  it('keeps Bluetooth instructions qualified and bold', () => {
    const notice = bookingPosterSections(data).find(s => s.title === 'No internet at the club?');
    expect(notice).toMatchObject({ bold: true });
    expect(notice?.text).toContain('Your phone still needs internet to confirm a new booking');
  });
});
