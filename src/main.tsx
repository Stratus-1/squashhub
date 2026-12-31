import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "./index.css";
import { initDeepLinks } from "@/lib/deep-links";
import { consumeSessionHandoff } from "@/lib/session-handoff";
import { migrateToFollowDevice, shouldUseDarkTheme } from "@/lib/theme-preference";

void consumeSessionHandoff();
import { installBlankScreenRecovery } from "@/lib/pwa-recovery";
import { restoreRouteAfterUpdate } from "@/lib/pwa-update";

import { isStandalone, markClubIcon, markInstalled, wasInstalled } from "@/lib/pwa-detect";
import { applyDynamicManifest } from "@/lib/dynamic-manifest";
import { initializeInstallPromptCapture } from "@/lib/pwa-install-event";
import { registerPushServiceWorker } from "@/lib/push-service-worker";

// Chrome emits `beforeinstallprompt` only once per page visit. Capture it
// before auth/club state resolves so the signed-in install UI cannot miss it.
initializeInstallPromptCapture();

// Browser notifications use a dedicated worker with no offline/app-shell cache.
// Register it early so existing subscriptions can receive alerts after launch.
void registerPushServiceWorker().catch(() => {});

// If the app launched in standalone mode, remember that this device has
// it installed. We use this later to detect uninstall + browser reopen.
if (isStandalone()) {
  if (!wasInstalled()) markClubIcon(); // opened for the first time, so just added: it has the club's own icon
  markInstalled();
}


// Initialize theme from localStorage before render.
// The person's own switch wins; otherwise the app follows the light or dark
// setting saved on their phone or computer. Marketing/landing routes force
// dark via AppRoutes below.
// One-time migration: the previous build pinned everyone to dark, so clear
// that saved value and let people start following their device again.
migrateToFollowDevice(localStorage);
document.documentElement.classList.toggle("dark", shouldUseDarkTheme(localStorage));

// Self-heal white screens caused by a stale cached index.html referencing
// chunks that no longer exist after a deploy (installed desktop PWAs).
installBlankScreenRecovery();

void initDeepLinks();

// If a PWA update reload relaunched us at start_url, go back to the page the
// user was on (auth/session is untouched — it lives in localStorage).
restoreRouteAfterUpdate();


// Swap the manifest to a per-tenant version so the home-screen label shows
// the club name (e.g. "Highveld Squash Club") instead of "SquashHub".
void applyDynamicManifest();

createRoot(document.getElementById("root")!).render(
  <HelmetProvider>
    <App />
  </HelmetProvider>
);
