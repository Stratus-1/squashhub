import { useEffect, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronDown, ChevronLeft, Copy, Pause, Play, RotateCw, Share, SquarePlus, X } from "lucide-react";
import "./install-guide.css";

type Step = { say: ReactNode; more?: ReactNode; at: [number, number]; zoom: number; tap?: [number, number] };

// at: what the camera looks at, on a drawn phone of 320 by 640. tap: where the finger goes. zoom: 1 is life size.
const stepsFor = (club: string): Step[] => [
  { say: <>Five taps, and {club} opens like an app</>, at: [160, 320], zoom: .66 },
  { say: "Tap the lines next to the address", more: <>No lines? Look for three dots, or for <Share aria-label="Share" /></>, at: [150, 525], zoom: 1.22, tap: [89, 601] },
  { say: <>Tap <b>Share</b></>, at: [165, 410], zoom: 1.22, tap: [212, 344] },
  { say: <>Tap <b>View More</b></>, more: "Not there? Go on to the next step.", at: [170, 440], zoom: 1.22, tap: [268, 378] },
  { say: <>Tap <b>Add to Home Screen</b></>, more: "Not there? Scroll down a little.", at: [160, 475], zoom: 1.22, tap: [262, 563] },
  { say: <>Tap <b>Add</b></>, at: [160, 200], zoom: 1.22, tap: [278, 92] },
  { say: <>Done. Open {club} from here from now on</>, more: "The first time, it asks you to sign in once.", at: [160, 250], zoom: 1 },
];

function Drawn({ step, club, logo, address }: { step: Step & { number: number }; club: string; logo?: string | null; address: string }) {
  const { at, zoom, tap, number } = step;
  const icon = <span className="install-icon">{logo ? <img src={logo} alt="" /> : club.charAt(0)}</span>;
  return (
    <div className="install-stage" aria-hidden>
      <div className="install-camera" style={{ transform: `scale(${zoom}) translate(${-at[0]}px, ${-at[1]}px)` }}>
        <div className="install-phone" data-step={number}>
          <div className="install-page">
            <header>{logo && <img src={logo} alt="" />}<b>{club}</b></header><strong>18:30</strong>
            <div>{[1, 2, 3, 4].map((court) => <i key={court}>{court}</i>)}</div><em />
          </div>
          <div className="install-safari">
            <span><ChevronLeft /></span>
            <span className="is-address"><svg viewBox="0 0 24 24" className="install-lines"><path d="M3 6h18M3 12h18M3 18h12" /></svg><em>{address}</em><RotateCw /></span>
            <span><Copy /></span>
          </div>
          <div className="install-menu"><u /><u /><hr /><p><Share /> Share</p><u /><u /><hr /><u /><u /><u /></div>
          <div className="install-sheet">
            <header>{icon}<span><b>{club}</b>{address}</span></header>
            <ul><li><i /><u /></li><li><i /><u /></li><li><i /><u /></li><li className="is-more"><i><ChevronDown /></i>View More</li></ul>
            <div><u /><u /><u /><u /><p><SquarePlus /> Add to Home Screen</p></div>
          </div>
          <div className="install-add">
            <header><i><X /></i><b>Add to Home Screen</b><span>Add</span></header>
            <section>{icon}<p><b>{club}</b>https://{address}</p></section>
            <section className="is-app">Open as Web App<i /></section>
          </div>
          <div className="install-screen">{Array.from({ length: 11 }, (_, i) => <i key={i} />)}<div>{icon}{club}</div></div>
          {tap && <span key={number} className="install-finger" style={{ left: tap[0], top: tap[1] }} />}
        </div>
      </div>
    </div>
  );
}

/** Plays the steps on an iPhone, which has no install button of its own. Everything can also be read and stepped through. */
export function InstallGuide({ club, logo, subdomain, onClose }: { club: string; logo?: string | null; subdomain: string; onClose: () => void }) {
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const steps = stepsFor(club), last = steps.length - 1;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(!calm);
  useEffect(() => {
    if (!playing) return;
    if (step === last) { setPlaying(false); return; }
    const timer = setTimeout(() => setStep(step + 1), step ? 3600 : 2400);
    return () => clearTimeout(timer);
  }, [playing, step, last]);
  const go = (to: number) => { setPlaying(false); setStep(to); };

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className="member-pilot install-guide" aria-describedby={undefined}>
          <header>
            <DialogPrimitive.Title>Put {club} on your phone</DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label="Close"><X aria-hidden /></DialogPrimitive.Close>
          </header>
          <ol className="install-steps" aria-hidden>
            {steps.slice(1, last).map((_, i) => <li key={i} className={step > i + 1 ? "is-done" : step === i + 1 ? "is-now" : ""} />)}
          </ol>
          <Drawn step={{ ...steps[step], number: step }} club={club} logo={logo} address={`${subdomain}.squashhub.co.za`} />
          <div className="install-words" aria-live="polite">
            <p>{step > 0 && step < last && <i>{step}</i>}<span>{steps[step].say}</span></p>
            {steps[step].more && <small>{steps[step].more}</small>}
          </div>
          <footer>
            {step === last ? <>
              <button type="button" onClick={() => { setStep(0); setPlaying(!calm); }}>Play again</button>
              <button type="button" className="is-main" onClick={onClose}>Done</button>
            </> : <>
              <button type="button" disabled={!step} onClick={() => go(step - 1)}>Back</button>
              <button type="button" className="is-play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</button>
              <button type="button" className="is-main" onClick={() => go(step + 1)}>Next</button>
            </>}
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
