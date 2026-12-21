import { jsPDF } from 'jspdf';

export const ANDROID_PLAYER_URL = 'https://play.google.com/store/apps/details?id=com.stratus.squashhub.player';
export const BLUETOOTH_NOTICE = "NO INTERNET AT THE CLUB? Use the Android app for Bluetooth fallback with supported club devices. Turn Bluetooth on, allow the app's Bluetooth/Nearby devices permissions, and stay near the device. Your phone still needs internet to confirm a new booking.";
export const POSTER_PAPER = { a4: { width: 210, height: 297 }, a3: { width: 297, height: 420 } } as const;
export interface BookingPosterData {
  clubName: string; subdomain: string; contact: string; sameDay: boolean; mobile: boolean;
  sameDayText: string; bookingText: string; mobileText: string;
}
export function posterClubUrl(subdomain: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subdomain)) throw new Error('Save a valid club address before making a poster.');
  return `https://${subdomain}.squashhub.co.za`;
}
export function posterDestinations(subdomain: string) {
  const base = posterClubUrl(subdomain);
  return [
    { label: 'MEMBERS / SIGN IN', url: base },
    { label: 'NEW APPLICATIONS', url: `${base}/auth?intent=apply` },
    { label: 'CLUB FEES', url: `${base}?preview=1#club-fees` },
  ];
}
export function defaultBookingPoster(clubName: string, subdomain: string, contact: string, sameDay = false): BookingPosterData {
  return { clubName, subdomain, contact, sameDay, mobile: true,
    sameDayText: "For same-day pitch-up-and-play bookings, use the club's booking computer or court QR link where available. For other bookings, use the app.",
    bookingText: 'Scan the QR code or open the address below. Sign in, open Courts, choose a date and an available slot, then follow the booking steps. Choose your playing partner and confirm your booking.',
    mobileText: "The mobile apps are in development. Android is available as Squash Hub Go on Google Play. Ask the committee about iOS availability.",
  };
}
export function bookingPosterSections(data: BookingPosterData) {
  return [
    ...(data.sameDay ? [{ title: 'At the club today', text: data.sameDayText }] : []),
    { title: 'Book through your club web app', text: data.bookingText },
    { title: 'Keep it on your phone', text: 'Android: open the browser menu and choose Install app or Add to Home screen. iPhone: open in Safari, tap Share, then Add to Home Screen.' },
    ...(data.mobile ? [{ title: 'Mobile apps - in development', text: data.mobileText }] : []),
    ...(data.mobile ? [{ title: 'No internet at the club?', text: BLUETOOTH_NOTICE, bold: true }] : []),
  ];
}
export function buildBookingPoster(data: BookingPosterData, paper: keyof typeof POSTER_PAPER, colour: boolean, media: { qr: string; applicationQr: string; feesQr: string; androidQr?: string; logo?: string; screenshot?: string }) {
  const doc = new jsPDF({ unit: 'mm', format: paper, orientation: 'portrait' });
  const scale = POSTER_PAPER[paper].width / 210;
  // Layout uses A4 coordinates; A3 scales every measurement and font together.
  const navy = colour ? '#1E3A5F' : '#111111', amber = colour ? '#D4A03A' : '#555555';
  const text = (value: string, x: number, y: number, size: number, width: number, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size * scale);
    const lines = doc.splitTextToSize(value, width * scale); doc.text(lines, x * scale, y * scale);
    return lines.length * size * .3528 * 1.15;
  };
  doc.setFillColor('#ffffff'); doc.rect(0, 0, 210 * scale, 297 * scale, 'F');
  doc.setTextColor(navy);
  if (media.logo && colour) doc.addImage(media.logo, 'PNG', 16 * scale, 12 * scale, 18 * scale, 18 * scale, undefined, 'FAST');
  text(data.clubName, media.logo && colour ? 39 : 16, 21, 16, media.logo && colour ? 155 : 178, true);
  text('BOOK YOUR COURT', 16, 40, 24, 178, true);
  text('WITH SQUASHHUB', 16, 51, 18, 178, true);
  doc.setDrawColor(amber); doc.setLineWidth(1.4 * scale); doc.line(16 * scale, 58 * scale, 194 * scale, 58 * scale);
  let y = 70;
  bookingPosterSections(data).forEach((section, i) => {
    doc.setTextColor(navy);
    y += text(`${i + 1}  ${section.title}`, 16, y, 12, 109, true) + 3;
    doc.setTextColor('#222222'); y += text(section.text, 16, y, 9.5, 109, 'bold' in section) + 7;
  });
  const codes = [media.qr, media.applicationQr, media.feesQr];
  posterDestinations(data.subdomain).forEach((destination, i) => {
    const top = 67 + i * 49;
    doc.addImage(codes[i], 'PNG', 147 * scale, top * scale, 34 * scale, 34 * scale);
    doc.setTextColor(navy); text(destination.label, 137, top + 39, 8, 57, true);
    doc.link(137 * scale, top * scale, 57 * scale, 44 * scale, { url: destination.url });
  });
  if (data.mobile && media.androidQr) {
    doc.addImage(media.androidQr, 'PNG', 147 * scale, 214 * scale, 34 * scale, 34 * scale);
    text('ANDROID / GOOGLE PLAY', 137, 253, 8, 57, true);
    doc.link(137 * scale, 214 * scale, 57 * scale, 44 * scale, { url: ANDROID_PLAYER_URL });
  }
  if (media.screenshot) doc.addImage(media.screenshot, 'PNG', 16 * scale, 232 * scale, 44 * scale, 25 * scale, undefined, 'FAST');
  if (y > (media.screenshot ? 228 : 260)) throw new Error('The wording is too long for one page. Shorten the instructions and try again.');
  doc.setDrawColor(amber); doc.setLineWidth(.4 * scale); doc.line(16 * scale, 267 * scale, 194 * scale, 267 * scale);
  doc.setTextColor(navy); text('QUESTIONS? CONTACT YOUR CLUB COMMITTEE', 16, 276, 10, 178, true);
  const contactHeight = text(data.contact.trim() || 'Please ask your club committee for help.', 16, 283, 9, 178);
  if (contactHeight > 7.5) throw new Error('The committee contact is too long. Shorten it to two lines.');
  text(`Powered by SquashHub | ${posterClubUrl(data.subdomain)}`, 16, 292, 7, 178);
  return doc;
}
