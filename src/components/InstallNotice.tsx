import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { InstallGuide } from "@/components/InstallGuide";
import { NewIconNotice } from "@/components/NewIconNotice";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { isStandalone, markClubIcon } from "@/lib/pwa-detect";
import { clearInstallCompleted, detectPlatform, INSTALL_HIDDEN_KEY, isIosSafariUa, isPreviewContext, markInstallCompleted, readInstallCompleted, readSnoozedUntil, writeSnooze } from "@/lib/pwa-install";
import { consumeInstallPromptEvent, getInstallPromptEvent, subscribeToInstallPrompt } from "@/lib/pwa-install-event";

const wasHidden = () => { try { return localStorage.getItem(INSTALL_HIDDEN_KEY) === "1"; } catch { return false; } };

/** The offer to put the app on the phone, as one row on Home. Hiding it is for good on this device, for the whole family; Settings keeps the steps. */
export function InstallNotice() {
  const { club } = useClubContext();
  const { data: mine } = useMyClub();
  const [offer, setOffer] = useState(() => getInstallPromptEvent());
  const [installed, setInstalled] = useState(() => isStandalone());
  const [guide, setGuide] = useState(false);
  const [hidden, setHidden] = useState(wasHidden);
  useEffect(() => {
    const done = () => { markInstallCompleted(); markClubIcon(); setInstalled(true); };
    window.addEventListener("appinstalled", done);
    // A browser only offers this when the app isn't on the device, so an older "installed" is out of date.
    const stop = subscribeToInstallPrompt((next) => { if (next && !isStandalone()) clearInstallCompleted(); setOffer(next); });
    return () => { window.removeEventListener("appinstalled", done); stop(); };
  }, []);

  const agent = navigator.userAgent;
  const iphone = detectPlatform(agent, "ontouchend" in document) === "ios" && isIosSafariUa(agent);
  const shown = club || mine?.club;
  if (shown && installed && !Capacitor.isNativePlatform() && !isPreviewContext()) return <NewIconNotice club={shown} />;
  if (!shown || hidden || installed || Capacitor.isNativePlatform() || isPreviewContext()) return null;
  if (!iphone && (!offer || readInstallCompleted() || readSnoozedUntil() > Date.now())) return null;

  const install = async () => {
    if (iphone || !offer) return setGuide(true);
    try {
      await offer.prompt();
      if ((await offer.userChoice).outcome === "accepted") { markInstallCompleted(); setInstalled(true); } else writeSnooze();
    } catch { writeSnooze(); }
    consumeInstallPromptEvent(); // a browser lets an offer be used once
  };
  const hide = () => { setHidden(true); try { localStorage.setItem(INSTALL_HIDDEN_KEY, "1"); } catch { /* hidden for this visit only */ } };
  const phone = iphone || detectPlatform(agent) === "android";
  return <>
    <HomeNotice id="install" priority={5.5} onHide={hide} title={`Put ${shown.name} on your ${phone ? "phone" : "computer"}`} detail="Opens like an app, with the club’s icon">
      <button type="button" className="is-yes" onClick={() => void install()}>{iphone ? "Show me" : "Install"}</button>
    </HomeNotice>
    {guide && <InstallGuide club={shown.name} logo={shown.logo_url} subdomain={shown.subdomain} onClose={() => setGuide(false)} />}
  </>;
}
