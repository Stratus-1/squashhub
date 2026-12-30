import { Bell, Home, CalendarDays } from "lucide-react";
import { clubLogoColour, themePreview, type ClubThemeName, type LogoBack } from "@/lib/club-theme";

/** The club's logo where people see it: the app's real top bars, and paper. Never the live bars: these can't be pressed. */
export function ClubLogoPreview({ src, back, theme, name, noIcon }: { src: string; back: LogoBack; theme: ClubThemeName; name: string; noIcon: boolean }) {
  const club = { theme };
  const style = { "--member-pilot-logo-back": clubLogoColour(club, back), padding: "10px 16px" } as React.CSSProperties;
  const colours = themePreview(theme) as React.CSSProperties;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <figure className="min-w-0 max-w-[400px]">
        <figcaption className="mb-1 text-xs text-muted-foreground">On a phone</figcaption>
        <div className="member-pilot overflow-hidden rounded-lg shadow" style={colours} aria-hidden="true">
          <div className="member-pilot-bar !z-0" style={style}>
            <div><img src={src} alt="" /><h1>{name}</h1><Bell className="h-5 w-5 shrink-0" /></div>
          </div>
          <div className="px-4 py-3"><span className="inline-block rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Book a court</span></div>
        </div>
      </figure>
      <figure className="min-w-0">
        <figcaption className="mb-1 text-xs text-muted-foreground">On a computer</figcaption>
        <div className="member-pilot overflow-hidden rounded-lg shadow" style={colours} aria-hidden="true">
          <div className="member-pilot-top-nav !static !z-0" style={style}>
            <div className="flex w-max items-center gap-6">
              <span className="member-pilot-brand [&_b]:!text-xl [&_img]:!h-[52px] [&_img]:!max-w-[78px]"><img src={src} alt="" /><span><b>{name}</b></span></span>
              <span className="flex items-center gap-1.5"><Home className="h-4 w-4" />Home</span>
              <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />Courts</span>
            </div>
          </div>
        </div>
      </figure>
      <figure className="min-w-0">
        <figcaption className="mb-1 text-xs text-muted-foreground">On invoices and emails, always on white</figcaption>
        <div className="flex items-center gap-3 rounded-lg border bg-white p-3 text-sm text-slate-900" aria-hidden="true">
          <img src={src} alt="" className="h-14 w-[72px] object-contain" /><span><b className="block">{name}</b>Invoice</span>
        </div>
      </figure>
      <figure className="min-w-0">
        <figcaption className="mb-1 text-xs text-muted-foreground">As an icon, on a phone and in a browser tab</figcaption>
        <div className="flex h-[82px] items-center gap-6 rounded-lg border bg-slate-200 px-4" aria-hidden="true">
          {["h-[60px] w-[60px] rounded-[14px]", "h-5 w-5 rounded-[3px]"].map((shape) => (
            <span key={shape} className={`grid shrink-0 place-items-center overflow-hidden shadow ${shape}`} style={{ background: `hsl(${clubLogoColour(club, back)})` }}>
              <img src={noIcon ? "/apple-touch-icon.png" : src} alt="" className={noIcon ? "h-full w-full" : "h-[85%] w-[85%] object-contain"} />
            </span>
          ))}
        </div>
      </figure>
    </div>
  );
}
