import { useState, useEffect } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAppPushNotifications } from "@/hooks/use-app-push-notifications";
import { useAuth } from "@/contexts/AuthContext";
import { useClubContext } from "@/contexts/ClubContext";
import { useMyClub } from "@/hooks/use-club";
import { HomeNotice } from "@/components/MemberHomeNotices";
import { isRiversideMemberPilot, southernAfricaToday } from "@/lib/member-pilot";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { getDecision, setDecision, shouldAsk } from "@/lib/permission-cache";

/** Asked and not answered yet. Kept while the app is open, because Home comes and goes. */
let asking = false;

/** The question in the member design: one row on Home. */
export function PushNotice({ busy, onEnable, onHide }: { busy?: boolean; onEnable: () => void; onHide: () => void }) {
  return (
    <HomeNotice id={`push:${southernAfricaToday()}`} priority={5} title="Turn on notifications?" detail="Challenges, results and free courts" onHide={onHide}>
      <button type="button" className="is-yes" disabled={busy} onClick={onEnable}>Turn on</button>
    </HomeNotice>
  );
}

/** App.tsx shows it as a card on every page; the member design only as a row on Home, with `notice`. */
export function PushNotificationPrompt({ notice = false }: { notice?: boolean }) {
  const { club, isLoading } = useClubContext();
  const { data: mine, isLoading: mineLoading } = useMyClub();
  if (isLoading || mineLoading || isRiversideMemberPilot(club || mine?.club) !== notice) return null;
  return <Prompt notice={notice} />;
}

function Prompt({ notice }: { notice: boolean }) {
  const { user } = useAuth();
  const { permission, isSubscribed, loading, subscribe, kind } = useAppPushNotifications();
  const [dismissed, setDismissed] = useState(false);
  const [show, setShowing] = useState(notice && asking);
  const setShow = (next: boolean) => { asking = next; setShowing(next); };

  // Reflect actual browser/native permission back into our device cache so
  // we never re-prompt across reloads / installs / app updates.
  useEffect(() => {
    if (permission === "granted") setDecision("notifications", "granted");
    else if (permission === "denied") setDecision("notifications", "denied");
  }, [permission]);

  // The phone app forgets that it was blocked when Home opens again, so stop asking here.
  useEffect(() => {
    if (permission === "denied") asking = false;
  }, [permission, show]);

  // Auto-subscribe on first visit if permission hasn't been asked yet
  useEffect(() => {
    if (!user || isSubscribed || loading || permission === "denied" || permission === "unsupported") return;
    if (!shouldAsk("notifications")) return;

    const autoSubscribed = getDecision("notifications") !== null;
    if (autoSubscribed) {
      const timer = setTimeout(() => setShow(true), 3000);
      return () => clearTimeout(timer);
    }

    // Auto-subscribe after a short delay
    const timer = setTimeout(async () => {
      const success = await subscribe();
      setDecision("notifications", success ? "granted" : "dismissed");
      if (!success) {
        setShow(true);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [user, isSubscribed, permission, loading]);

  const handleDismiss = () => {
    setDismissed(true);
    setShow(false);
    setDecision("notifications", "dismissed");
  };

  const handleEnable = async () => {
    const success = await subscribe();
    setDecision("notifications", success ? "granted" : "denied");
    if (success) {
      setShow(false);
    } else if (notice) {
      setShow(false);
      toast("Notifications are still off", { description: "You can turn them on in Settings." });
    }
  };

  if (!show || dismissed) return null;
  // Once blocked, only the phone's or browser's own settings can turn them on: asking again is no use.
  if (notice && (isSubscribed || permission === "denied")) return null;
  if (notice) return <PushNotice busy={loading} onEnable={handleEnable} onHide={handleDismiss} />;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 50 }}
        className="fixed bottom-20 left-4 right-4 z-50 max-w-lg mx-auto"
      >
        <Card className="border-primary/20 shadow-lg">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">Stay in the game!</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Get notified about new challenges, match results, and court availability.
                  {kind === "native" ? " (Android/iOS)" : " (PWA)"}
                </p>
                <div className="flex gap-2 mt-3">
                  <Button
                    size="sm"
                    onClick={handleEnable}
                    disabled={loading}
                    className="text-xs h-8"
                  >
                    {loading ? "Enabling..." : "Enable Notifications"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleDismiss}
                    className="text-xs h-8 text-muted-foreground"
                  >
                    Not now
                  </Button>
                </div>
              </div>
              <button onClick={handleDismiss} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </AnimatePresence>
  );
}
