import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * PHONE FIRST. Read this before adding anything to the top of the member Home.
 *
 * Nearly everyone who opens this page is a member, not an administrator, and more than nine in ten use a phone.
 * The first screen is the most valuable space in the app, and it belongs to the courts.
 *
 *  - Never show more than MAX_HOME_NOTICES above the courts. The rest wait in one closed line below them.
 *  - Every notice can be hidden with one tap, without a question, and the space stays free for that visit.
 *  - A notice is one title and one line of detail. Longer text opens when it is tapped.
 *  - Add a new prompt as a <HomeNotice>, never as a card or banner of its own.
 *  - Ask first whether a member needs it now. If not, it belongs below the courts or on another screen.
 *  - Tools for administrators do not belong here.
 *  - An invitation does not belong here either: MemberInvitePopup asks for the answer, and At the club keeps it.
 *  - Nor does what Coming up for you already says, such as the next game.
 */
export const MAX_HOME_NOTICES = 2;

type Entry = { id: string; priority: number };
type Notices = {
  register: (entry: Entry) => () => void;
  isOnTop: (id: string) => boolean;
  hide: (id: string) => void;
  takeRoom: () => void;
  waiting: number;
  drawer: HTMLElement | null;
  setDrawer: (element: HTMLElement | null) => void;
};
const NoticesContext = createContext<Notices | null>(null);

const storageKey = (memberId: string | null) => `member-home-hidden:${memberId || "me"}`;
const readHidden = (memberId: string | null): string[] => {
  try { return JSON.parse(localStorage.getItem(storageKey(memberId)) || "[]"); } catch { return []; }
};

/** A notice that was put away may stand on top again, for everybody on this device. */
export const showNoticeAgain = (id: string) => {
  for (const key of Object.keys(localStorage).filter((name) => name.startsWith("member-home-hidden:"))) {
    try { localStorage.setItem(key, JSON.stringify((JSON.parse(localStorage.getItem(key) || "[]") as string[]).filter((other) => other !== id))); } catch { /* it stays in the line below the courts */ }
  }
};

/** Chooses which notices show. Give it `key={memberId}`, so a family's members each keep their own. */
export function MemberHomeNotices({ memberId, children }: { memberId: string | null; children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [hidden, setHidden] = useState(() => readHidden(memberId));
  const [hiddenNow, setHiddenNow] = useState(0);
  const [taken, setTaken] = useState(false);
  const [drawer, setDrawer] = useState<HTMLElement | null>(null);

  const value = useMemo<Notices>(() => {
    // Hiding one must make room, so the next in line does not take its place until the next visit.
    const top = entries.filter((entry) => !hidden.includes(entry.id)).sort((a, b) => a.priority - b.priority)
      .slice(0, Math.max(0, MAX_HOME_NOTICES - hiddenNow - (taken ? 1 : 0))).map((entry) => entry.id);
    return {
      register: (entry) => {
        setEntries((all) => [...all, entry]);
        return () => setEntries((all) => all.filter((other) => other !== entry));
      },
      isOnTop: (id) => top.includes(id),
      takeRoom: () => setTaken(true),
      hide: (id) => {
        const next = [...hidden.filter((other) => other !== id), id].slice(-50);
        setHidden(next);
        setHiddenNow((count) => count + 1);
        try { localStorage.setItem(storageKey(memberId), JSON.stringify(next)); } catch { /* hidden for this visit only */ }
      },
      waiting: entries.filter((entry) => !top.includes(entry.id)).length,
      drawer,
      setDrawer,
    };
  }, [entries, hidden, hiddenNow, taken, drawer, memberId]);

  return <NoticesContext.Provider value={value}>{children}</NoticesContext.Provider>;
}

/** The card of a game that is on counts as one notice. Its room stays free after it goes, so nothing jumps into its place. */
export function useNoticeRoom(taken: boolean) {
  const takeRoom = useContext(NoticesContext)?.takeRoom;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it only sets state, so any version of it does.
  useEffect(() => { if (taken) takeRoom?.(); }, [taken]);
}

/** The closed line below the courts, with the notices that were hidden or did not fit. Nothing is lost. */
export function MoreHomeNotices() {
  const notices = useContext(NoticesContext);
  if (!notices) return null;
  return (
    <details className="member-pilot-more-notices" hidden={notices.waiting === 0}>
      <summary>{notices.waiting} more {notices.waiting === 1 ? "notice" : "notices"}</summary>
      <div ref={notices.setDrawer} />
    </details>
  );
}

/**
 * One notice. `id` says what it is about: a hidden notice stays hidden until its id changes, so put in it
 * whatever should bring the notice back (a new date, a new note). Lower `priority` comes first.
 * `children` are its buttons, two at most. `onHide` is for a question that hiding answers: stop rendering it there.
 * Such a question can also be closed while it waits below the courts.
 * `fixed` can't be hidden: only for what the member must know to use the page it is on.
 */
export function HomeNotice({ id, priority, title, detail, to, problem = false, fixed = false, onHide, children }: {
  id: string; priority: number; title: string; detail?: string; to?: string; problem?: boolean; fixed?: boolean; onHide?: () => void; children?: ReactNode;
}) {
  const notices = useContext(NoticesContext);
  const register = notices?.register;
  const [open, setOpen] = useState(false);
  // `register` only sets state, so any version of it does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => register?.({ id, priority }), [id, priority]);

  const onTop = fixed || !notices || notices.isOnTop(id);
  const words = <><strong>{title}</strong>{detail && <span>{detail}</span>}</>;
  const row = (
    <div className={cn("member-pilot-nudge", problem && "is-problem", open && "is-open")} data-testid="home-notice">
      {to ? <Link to={to}>{words}</Link> : <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{words}</button>}
      {children}
      {notices && !fixed && (onTop || onHide) && <button type="button" className="is-hide" aria-label={`Hide: ${title}`} onClick={() => { if (onTop) notices.hide(id); onHide?.(); }}><X aria-hidden /></button>}
    </div>
  );
  if (onTop) return row;
  return notices.drawer ? createPortal(row, notices.drawer) : null;
}
