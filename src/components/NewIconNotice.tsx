import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { InstallGuide } from "@/components/InstallGuide";
import { HomeNotice, showNoticeAgain } from "@/components/MemberHomeNotices";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { markClubIcon, mayHaveOldIcon } from "@/lib/pwa-detect";
import { clearSnooze, detectPlatform, INSTALL_HIDDEN_KEY } from "@/lib/pwa-install";

/** The club's own icon and the name under it, as a phone gets them. Null while the club has no icon of its own. */
const clubIcon = async (subdomain: string) => {
  const { short_name, icons } = (await (await fetch(`/club-manifests/${subdomain.toLowerCase()}.webmanifest`)).json()) as { short_name: string; icons: { src: string; sizes: string }[] };
  const src = icons.find((icon) => icon.sizes === "192x192" && icon.src.startsWith("/club-icons/"))?.src;
  return src ? { src, name: short_name } : null;
};

/** Once, in an app that was on the phone before clubs had their own icon: how to get it. A page can't change the icon, or see which one it is. */
export function NewIconNotice({ club }: { club: { name: string; subdomain?: string; logo_url?: string | null } }) {
  const [due, setDue] = useState(mayHaveOldIcon);
  const [open, setOpen] = useState(false);
  const [film, setFilm] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const phone = detectPlatform(navigator.userAgent, "ontouchend" in document);
  const asks = due && !!club.subdomain && (phone === "ios" || phone === "android");
  const { data: icon } = useQuery({ queryKey: ["club-icon", club.subdomain], queryFn: () => clubIcon(club.subdomain!).catch(() => null), enabled: asks, staleTime: Infinity, retry: false });
  if (!asks || !icon) return null;

  const show = () => {
    setOpen(true);
    if (phone !== "android") return;
    // Chrome shares this with the app: its offer to install must be back on top of Home by step 3.
    try { localStorage.removeItem(INSTALL_HIDDEN_KEY); showNoticeAgain("install"); } catch { /* then Chrome's own menu still has it */ }
    clearSnooze();
  };
  const address = <b>{club.subdomain}.squashhub.co.za</b>;
  return <>
    {/* Before the notifications: an iPhone asks for those again in the new app. */}
    <HomeNotice id="new-icon" priority={4.9} onHide={() => { markClubIcon(); setDue(false); }} title={`${club.name} has its own icon`} detail="Add the app again to get it">
      <button ref={button} type="button" className="is-yes" onClick={show}>Show me</button>
    </HomeNotice>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); if (!film) button.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle>Get the new icon</DialogTitle>
          <DialogDescription>Your phone keeps the icon{phone === "ios" && ", and the white strip at the top,"} from the day you added the app. Does yours look like this already? Then you’re done.</DialogDescription>
        </DialogHeader>
        <p className="flex items-center gap-3 font-semibold"><img src={icon.src} alt="" className="h-14 w-14 rounded-xl border" />{icon.name}</p>
        <ol className="list-decimal space-y-2 pl-5">
          {phone === "ios" ? <>
            <li>Open {address} in <b>Safari</b>.</li>
            <li>Tap <b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>. Not there? Tap <b>View More</b> first.</li>
            <li>Open the new icon and sign in once.</li>
            <li>Hold the old icon, and delete it.</li>
          </> : <>
            <li>Hold the old icon, and tap <b>Uninstall</b>. Taking it off the home screen is not enough.</li>
            <li>Open {address} in <b>Chrome</b>.</li>
            <li>Tap <b>Install</b> at the top of Home.</li>
          </>}
        </ol>
        <DialogFooter>
          {phone === "ios" && <Button variant="outline" onClick={() => { setOpen(false); setFilm(true); }}>Watch how to add it</Button>}
          <Button onClick={() => setOpen(false)}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {/* After the film the steps come back: it does not show the sign-in or the old icon. */}
    {film && <InstallGuide club={icon.name} logo={club.logo_url} subdomain={club.subdomain!} onClose={() => { setFilm(false); setOpen(true); }} />}
  </>;
}
