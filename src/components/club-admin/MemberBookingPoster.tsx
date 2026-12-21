import { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { ANDROID_PLAYER_URL, POSTER_PAPER, bookingPosterSections, buildBookingPoster, defaultBookingPoster, posterClubUrl, posterDestinations } from '@/lib/member-booking-poster';
import { deliverFile } from '@/lib/deliver-file';
import { loadImageAsDataUrlWithSize } from '@/lib/club-qr-poster';
import squashHubLogo from '@/assets/shub-logo-full.png';
import { fromExt } from '@/lib/supabase-ext';

async function qrPng(svg: SVGSVGElement) {
  const printSvg = svg.cloneNode(true) as SVGSVGElement;
  printSvg.setAttribute('width', '1024'); printSvg.setAttribute('height', '1024');
  const blob = new Blob([new XMLSerializer().serializeToString(printSvg)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  try { return (await loadImageAsDataUrlWithSize(url)).dataUrl; } finally { URL.revokeObjectURL(url); }
}
export function MemberBookingPoster({ clubId, clubName, subdomain, logoUrl, contact = '', sameDay = false }: {
  clubId: string; clubName: string; subdomain: string; logoUrl?: string | null; contact?: string; sameDay?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(() => defaultBookingPoster(clubName, subdomain, contact, sameDay));
  const [paper, setPaper] = useState<keyof typeof POSTER_PAPER>('a3');
  const [colour, setColour] = useState(true);
  const [screenshot, setScreenshot] = useState<string>();
  const [prepared, setPrepared] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const qrRef = useRef<SVGSVGElement>(null), androidRef = useRef<SVGSVGElement>(null);
  const applicationRef = useRef<SVGSVGElement>(null), feesRef = useRef<SVGSVGElement>(null);
  const courtRef = useRef<SVGSVGElement>(null);
  const url = useMemo(() => { try { return posterClubUrl(subdomain); } catch { return ''; } }, [subdomain]);
  const { data: courtToken, isFetching: loadingCourtLink, error: courtLinkError } = useQuery({
    queryKey: ['court-display-token', clubId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await fromExt('court_display_tokens').select('id, token')
        .eq('club_id', clubId).is('revoked_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as { id: string; token: string } | null;
    },
  });
  const courtDisplayUrl = courtToken ? `${url}/courts-display/${courtToken.token}` : undefined;
  const destinations = posterDestinations(subdomain, courtDisplayUrl);
  const change = (key: keyof typeof data, value: string | boolean) => { setData(d => ({ ...d, [key]: value })); setPrepared(undefined); };
  const prepare = async () => {
    setBusy(true);
    try {
      if (!qrRef.current || !applicationRef.current || !feesRef.current) throw new Error('QR code not ready.');
      let logo: string | undefined;
      if (logoUrl && colour) { try { logo = (await loadImageAsDataUrlWithSize(logoUrl)).dataUrl; } catch { toast.info('The club logo could not load. The poster will use the club name.'); } }
      const brandImage = new Image(); brandImage.src = squashHubLogo; await brandImage.decode();
      const canvas = document.createElement('canvas'); canvas.width = brandImage.naturalWidth; canvas.height = brandImage.naturalHeight;
      const ctx = canvas.getContext('2d')!; if (!colour) ctx.filter = 'grayscale(1)'; ctx.drawImage(brandImage, 0, 0);
      const doc = buildBookingPoster({ ...data, courtDisplayUrl }, paper, colour, { qr: await qrPng(qrRef.current), applicationQr: await qrPng(applicationRef.current), feesQr: await qrPng(feesRef.current), courtQr: courtDisplayUrl && courtRef.current ? await qrPng(courtRef.current) : undefined, androidQr: data.mobile && androidRef.current ? await qrPng(androidRef.current) : undefined, logo, brandLogo: canvas.toDataURL('image/png'), screenshot: colour ? screenshot : undefined });
      setPrepared(doc.output('blob'));
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not prepare the poster.'); } finally { setBusy(false); }
  };
  return <>
    <Button variant="outline" size="sm" disabled={!url} onClick={() => { setData(defaultBookingPoster(clubName, subdomain, contact, sameDay)); setPrepared(undefined); setScreenshot(undefined); setOpen(true); }}>Member booking poster</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-5xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Member booking poster</DialogTitle><DialogDescription>Review your club’s instructions, then prepare and download one printable page. Changes here do not change club settings.</DialogDescription></DialogHeader>
        <div className="grid gap-5 md:grid-cols-[300px_1fr]">
          <div className="space-y-3">
            <fieldset><legend className="text-sm font-medium mb-1">Paper size</legend><div className="flex gap-2">{(['a4', 'a3'] as const).map(p => <Button key={p} size="sm" variant={paper === p ? 'default' : 'outline'} aria-pressed={paper === p} onClick={() => { setPaper(p); setPrepared(undefined); }}>{p.toUpperCase()}</Button>)}</div></fieldset>
            <fieldset><legend className="text-sm font-medium mb-1">Printing</legend><div className="flex gap-2">{[true, false].map(c => <Button key={String(c)} size="sm" variant={colour === c ? 'default' : 'outline'} aria-pressed={colour === c} onClick={() => { setColour(c); setPrepared(undefined); }}>{c ? 'Colour' : 'Black-and-white'}</Button>)}</div></fieldset>
            <div className="flex items-center gap-2"><Switch id="poster-same-day" checked={data.sameDay} onCheckedChange={v => change('sameDay', v)} /><Label htmlFor="poster-same-day">Include at-club same-day bookings</Label></div>
            {data.sameDay && <div><Label htmlFor="poster-today">At the club today</Label><Textarea id="poster-today" maxLength={350} value={data.sameDayText} onChange={e => change('sameDayText', e.target.value)} /></div>}
            <div><Label htmlFor="poster-booking">Web-app booking instructions</Label><Textarea id="poster-booking" maxLength={450} value={data.bookingText} onChange={e => change('bookingText', e.target.value)} /></div>
            <div className="flex items-center gap-2"><Switch id="poster-mobile" checked={data.mobile} onCheckedChange={v => change('mobile', v)} /><Label htmlFor="poster-mobile">Include mobile apps</Label></div>
            {data.mobile && <div><Label htmlFor="poster-mobile-text">Mobile-app instructions</Label><Textarea id="poster-mobile-text" maxLength={550} value={data.mobileText} onChange={e => change('mobileText', e.target.value)} /><p className="text-xs text-muted-foreground mt-1">Official Android link included. No iOS download link has been verified.</p></div>}
            <div><Label htmlFor="poster-contact">Committee contact for this poster</Label><Textarea id="poster-contact" maxLength={160} value={data.contact} onChange={e => change('contact', e.target.value)} /><p className="text-xs text-muted-foreground">Check these details before printing.</p></div>
            <div><Label htmlFor="poster-screenshot">PitchUp and Play screen picture</Label><Input id="poster-screenshot" type="file" accept="image/png,image/jpeg" disabled={!data.sameDay} onChange={async e => {
              setPrepared(undefined); const file = e.target.files?.[0]; if (!file) { setScreenshot(undefined); return; }
              if (file.size > 4 * 1024 * 1024) { toast.error('Choose an image smaller than 4 MB.'); return; }
              const imageUrl = URL.createObjectURL(file); try { setScreenshot((await loadImageAsDataUrlWithSize(imageUrl)).dataUrl); } catch { toast.error('Could not read this image.'); } finally { URL.revokeObjectURL(imageUrl); }
            }} /><p className="text-xs text-muted-foreground">Appears in the box beside “At the club today”. Enable that section above to add a picture. Use an example with no member details. Images stay in this editor and are omitted for black-and-white printing.</p>{screenshot && <Button size="sm" variant="outline" className="mt-1" onClick={() => { setScreenshot(undefined); setPrepared(undefined); }}>Remove picture</Button>}</div>
            <p className="text-xs text-muted-foreground">{loadingCourtLink ? 'Checking the club’s court-screen link…' : courtLinkError ? 'Could not load the court-screen link. Try reopening this poster.' : courtDisplayUrl ? 'PitchUp and Play QR included: the same court-screen link used at the club. Scan it any time; bookings follow the club’s existing settings and rules.' : 'No court-screen link saved. Create it under Courts → Court display screen to include the PitchUp and Play QR.'}</p>
            <Button onClick={prepare} disabled={busy || loadingCourtLink || !!courtLinkError} className="w-full">{busy ? 'Preparing…' : 'Prepare PDF'}</Button>
            {prepared && <Button className="w-full" onClick={() => deliverFile(prepared, `${subdomain}-member-booking-${paper}-${colour ? 'colour' : 'black-and-white'}.pdf`)}>Download PDF</Button>}
          </div>
          <article data-testid="booking-poster-preview" className="bg-white text-[#222222] border shadow-sm p-5 sm:p-7 self-start" style={{ aspectRatio: '210 / 297', color: colour ? '#1E3A5F' : '#111111' }}>
            <div className="flex gap-3 items-center justify-between mb-5"><div className="flex gap-3 items-center min-w-0">{logoUrl && colour && <img src={logoUrl} alt="Club logo" className="h-10 w-10 object-contain" />}<h2 className="font-bold text-lg">{clubName}</h2></div><img src={squashHubLogo} alt="SquashHub logo" className="w-[30%] object-contain" style={{ filter: colour ? undefined : 'grayscale(1)' }} /></div>
            <h3 className="text-2xl sm:text-3xl font-black tracking-tight">BOOK YOUR COURT<br /><span className="text-xl">WITH SQUASHHUB</span></h3>
            <div className="my-4 border-t-4" style={{ borderColor: colour ? '#D4A03A' : '#555555' }} />
            <div className="space-y-4">{bookingPosterSections(data).map((section, i) => <section key={section.title} className={section.title === 'At the club today' && colour ? 'grid grid-cols-[minmax(0,1fr)_34%] gap-3 items-start' : undefined}><div><h4 className="font-bold text-sm mb-1">{i + 1} {section.title}</h4><p className={`text-xs leading-relaxed text-justify text-[#222222] whitespace-pre-wrap ${'bold' in section ? 'font-bold' : ''}`}>{section.text}</p></div>{section.title === 'At the club today' && colour && <div data-testid="poster-screen-picture" className="border rounded-sm min-h-20 p-1 flex items-center justify-center">{screenshot ? <img src={screenshot} alt="PitchUp and Play court screen" className="w-full h-24 object-contain" /> : <span className="text-[10px] text-center text-[#666666]">Your PitchUp and Play<br />screen picture here</span>}</div>}</section>)}</div>
            <aside data-testid="poster-qr-row" className="grid gap-2 mt-5 text-center" style={{ gridTemplateColumns: `repeat(${destinations.length + (data.mobile ? 1 : 0)}, minmax(0, 1fr))` }}>{destinations.map((destination, i) => <div key={destination.label} className="min-w-0 flex flex-col items-center"><QRCodeSVG value={destination.url} size={96} style={{ width: '100%', maxWidth: 96, height: 'auto' }} marginSize={4} level="M" fgColor="#000000" ref={[qrRef, applicationRef, feesRef, courtRef][i]} /><p className="font-bold text-[10px] mt-1">{destination.label}</p></div>)}{data.mobile && <div className="min-w-0 flex flex-col items-center"><QRCodeSVG value={ANDROID_PLAYER_URL} size={96} style={{ width: '100%', maxWidth: 96, height: 'auto' }} marginSize={4} level="M" fgColor="#000000" ref={androidRef} /><p className="text-[10px] font-bold mt-1">ANDROID / GOOGLE PLAY</p><p className="text-[10px]">Squash Hub Go</p></div>}</aside>
            <footer className="mt-5 border-t pt-3"><h4 className="text-xs font-bold">QUESTIONS? CONTACT YOUR CLUB COMMITTEE</h4><p className="text-xs text-justify mt-1 whitespace-pre-wrap">{data.contact.trim() || 'Please ask your club committee for help.'}</p><p className="text-[10px] mt-3 break-all">Powered by SquashHub | {url}</p></footer>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
