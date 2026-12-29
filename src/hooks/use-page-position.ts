import { useEffect, useLayoutEffect, useRef } from "react";
import { useNavigationType, type Location } from "react-router-dom";

// The window scrolls in a browser; #root does in the installed phone app (see index.css).
const root = () => document.getElementById("root");
const position = () => Math.max(window.scrollY, root()?.scrollTop ?? 0);
const moveTo = (top: number) => {
  window.scrollTo({ top, behavior: "instant" });
  root()?.scrollTo?.({ top, behavior: "instant" });
};

/** A new page opens at the top; Back and Forward return to where the person was on it. */
export function usePagePosition({ key, pathname }: Pick<Location, "key" | "pathname">) {
  const action = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const shown = useRef({ key, pathname });

  useEffect(() => {
    const remember = () => { positions.current.set(shown.current.key, position()); };
    window.addEventListener("scroll", remember, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", remember, { capture: true });
  }, []);

  useLayoutEffect(() => {
    const samePage = shown.current.pathname === pathname;
    shown.current = { key, pathname };
    // Another tab or filter on the same page: stay there.
    if (samePage) { positions.current.set(key, position()); return; }
    // Remembered here too: a page that nobody moves never reports a scroll.
    if (action !== "POP") { moveTo(0); positions.current.set(key, 0); return; }
    const before = positions.current.get(key);
    // Unknown after a reload. The browser restores the window itself, but not #root.
    if (before === undefined) { root()?.scrollTo?.({ top: 0, behavior: "instant" }); return; }

    // Loading images can move an already restored page too. Keep its place briefly,
    // stopping immediately when the person interacts.
    const giveUp = Date.now() + 3000, stop = new AbortController();
    let timer = 0;
    const back = () => {
      moveTo(before);
      if (Date.now() < giveUp) timer = window.setTimeout(back, 100);
    };
    for (const moved of ["wheel", "touchstart", "pointerdown", "keydown"]) window.addEventListener(moved, () => window.clearTimeout(timer), { capture: true, passive: true, signal: stop.signal });
    back();
    return () => { window.clearTimeout(timer); stop.abort(); };
  }, [action, key, pathname]);
}