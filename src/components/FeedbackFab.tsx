import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { HelpCircle, Sparkles } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useMyClub } from "@/hooks/use-club";
import { isRiversideMemberPilot } from "@/lib/member-pilot";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HelpAssistantPanel } from "@/components/help/HelpAssistantPanel";
import { AiAssistantPanel } from "@/components/ai/AiAssistantPanel";
import { AiHelpBetaPanel } from "@/components/ai/AiHelpBetaPanel";
import { useAiAssistant } from "@/hooks/use-ai-assistant";
import { useAiHelpBeta } from "@/hooks/use-ai-help";
import { HELP_FAB_POSITION_KEY, clampFabPosition, isFabDrag, parseFabPosition, type FabPoint } from "@/lib/help-fab-position";

/**
 * Floating help entry point.
 *
 * Beta clubs (club_beta_features 'ai_actions') get the AI Help Assistant beta:
 * voice, screenshots and confirmed, audited actions. Otherwise the existing
 * club AI assistant (if released) or the searchable help panel shows.
 */
export function FeedbackFab() {
  const { user } = useAuth();
  const { data: clubData } = useMyClub();
  const menuHelp = isRiversideMemberPilot(clubData?.club?.id);
  const ai = useAiAssistant();
  const beta = useAiHelpBeta();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    const openHelp = () => setOpen(true);
    window.addEventListener("squashhub:open-help", openHelp);
    return () => window.removeEventListener("squashhub:open-help", openHelp);
  }, []);

  // The user may drag the bubble out of the way; the spot is remembered on this device.
  const wrapRef = useRef<HTMLDivElement>(null);
  const justDragged = useRef(false);
  const [pos, setPos] = useState<FabPoint | null>(() => {
    try { return parseFabPosition(window.localStorage.getItem(HELP_FAB_POSITION_KEY)); } catch { return null; }
  });
  const fit = useCallback((p: FabPoint): FabPoint => {
    const el = wrapRef.current;
    const box = { width: el?.offsetWidth || 130, height: el?.offsetHeight || 40 };
    // Phones keep the bottom menu free; wide screens have no bottom menu.
    const reserve = window.innerWidth < 768 ? 76 : 8;
    return clampFabPosition(p, box, { width: window.innerWidth, height: window.innerHeight }, reserve);
  }, []);
  useEffect(() => {
    const refit = () => setPos((p) => (p ? fit(p) : p));
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [fit]);

  // Follow the finger from the window, so a quick move that leaves the bubble still drags it.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const offset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const id = e.pointerId;
    let moved = false;
    const at = (ev: PointerEvent) => fit({ x: ev.clientX - offset.x, y: ev.clientY - offset.y });
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!moved && !isFabDrag(start, { x: ev.clientX, y: ev.clientY })) return;
      moved = true;
      setPos(at(ev));
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!moved) return;
      // The click that follows a drag must not open help.
      justDragged.current = true;
      window.setTimeout(() => { justDragged.current = false; }, 0);
      const next = at(ev);
      setPos(next);
      try { window.localStorage.setItem(HELP_FAB_POSITION_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  if (!user?.id) return null;
  // Hide on the scan-to-pay page: its full-width cart bar owns the bottom-right corner.
  if (/(^|\/)s\/[^/]+$/.test(pathname)) return null;
  // Hide on the public court display and its booking page: they show the club's own urgent-queries contact instead.
  if (/(^|\/)courts-display\//.test(pathname)) return null;

  const betaOn = beta.enabled && !!beta.clubId;
  const aiOn = betaOn || ai.allowed;

  return (
    <>
      {!menuHelp && <div
        ref={wrapRef}
        data-testid="help-fab"
        className={cn(
          "fixed z-[55] touch-none select-none",
          !pos && "right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+84px)]",
          open && "hidden",
        )}
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        onPointerDown={onPointerDown}
        onClickCapture={(e) => { if (justDragged.current) { e.preventDefault(); e.stopPropagation(); } }}
      >
        <Button
          className="rounded-full shadow-lg h-10 px-3 gap-1.5 text-xs cursor-grab active:cursor-grabbing"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="Help & support"
          title="Help & support — drag to move"
        >
          {aiOn ? <Sparkles className="w-4 h-4" /> : <HelpCircle className="w-4 h-4" />}
          <span>Help &amp; support</span>
        </Button>
      </div>}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[92vh] overflow-y-auto rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] sm:max-w-lg sm:mx-auto"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="font-heading text-base">
              Help &amp; support
            </SheetTitle>
            <SheetDescription className="text-[12px]">
              {aiOn
                ? "Ask anything or say what you want to do — speak it or type it."
                : "Ask a question about this club's app — type it or use the microphone."}
            </SheetDescription>
          </SheetHeader>

          <div className="mt-2">
            {aiOn ? (
              <Tabs defaultValue="assistant">
                <TabsList className="grid grid-cols-2 h-8">
                  <TabsTrigger value="assistant" className="text-[12px]">Assistant</TabsTrigger>
                  <TabsTrigger value="help" className="text-[12px]">Help & support</TabsTrigger>
                </TabsList>
                <TabsContent value="assistant" className="mt-3">
                  {betaOn ? <AiHelpBetaPanel clubId={beta.clubId!} /> : <AiAssistantPanel onClose={() => setOpen(false)} />}
                </TabsContent>
                <TabsContent value="help" className="mt-3">
                  <HelpAssistantPanel onClose={() => setOpen(false)} />
                </TabsContent>
              </Tabs>
            ) : (
              <HelpAssistantPanel onClose={() => setOpen(false)} />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export { FeedbackFab as HelpFab };
