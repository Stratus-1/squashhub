import { useEffect } from "react";
import { PoweredBySquashHub } from "@/components/PoweredBySquashHub";
import { clubBarColour, clubThemeCss } from "@/lib/club-theme";

/** A club's colours for the page, and for the phone's own strip behind the clock. */
export function ClubTheme({ clubId, logoUrl }: { clubId?: string | null; logoUrl?: string | null }) {
  const bar = clubBarColour(clubId);
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.content;
    meta.content = bar;
    return () => { meta.content = before; };
  }, [bar]);
  const css = clubThemeCss(clubId, logoUrl);
  return css ? <style>{css}</style> : null;
}

/** The club's own colours before you sign in. A computer also gets the club beside the form; a phone has it above. */
export function ClubEntry({ club, address }: { club: { id: string; name: string; logo_url?: string | null }; address: string }) {
  return (
    <>
      <ClubTheme clubId={club.id} logoUrl={club.logo_url} />
      <aside className="club-entry-panel">
        {club.logo_url && <img src={club.logo_url} alt={`${club.name} logo`} />}
        <h1>{club.name}</h1>
        <p>{address}</p>
        <PoweredBySquashHub showLogo />
      </aside>
    </>
  );
}
